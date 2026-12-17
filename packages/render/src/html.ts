/**
 * The chart model as HTML: a <barmark-chart> holding a declarative shadow
 * root, or the bare markup for pages that bring the stylesheet themselves.
 * Every string from the chart is escaped; every bar carries its spoken name.
 */
import {
	type ChordRecord,
	type Direction,
	type Directives,
	type Key,
	printDirection,
	printPasses,
	type Repeat,
	type SimpleSlot,
	type Slot,
	type TempoChange,
} from "barmark";
import {
	type ChordPieces,
	glyphs,
	NUMERALS,
	type Numerals,
	splitPitch,
	typesetChord,
	typesetNumeral,
} from "./chord.js";
import { creditsText } from "./credits.js";
import { diagramSvg } from "./diagram.js";
import { escapeHtml } from "./escape.js";
import { fontFaceCss } from "./font.js";
import { isTacet as isTacetCell, layoutChart, meloffChanged, most } from "./model.js";
import {
	type BarName,
	barLabel,
	LINE_SHOWN,
	MESSAGE_SHOWN,
	shorten,
	shortUnread,
	speakBar,
	speakChordNotes,
	speakDiagram,
	speakVerses,
	UNPLAYABLE,
	VOICING_REPLACED,
} from "./speech.js";
import { FIT_STEPS, MIN_BAR, PLAYED_CSS, playedGutterExtra, SIZES, stylesheet } from "./styles.js";
import type {
	BlockItem,
	CellModel,
	ChartModel,
	DiagramEntry,
	LayoutOptions,
	PlayedNumber,
	SectionBlock,
	TempoBeat,
	Verse,
} from "./types.js";
import {
	beatLinesHtml,
	pitchHtml,
	type SungBar,
	sungBar,
	sungSlotHtml,
	verseNumbersHtml,
	verseWidth,
} from "./verses-html.js";

export type RenderOptions = {
	theme?: "auto" | "light" | "dark";
	/**
	 * Bar numbers at the start of each row: `true` (the default), the bars
	 * counted down the page, each written bar once and a replayed section
	 * counted as written again; `false` or `"off"`, none; `"played"`, each row's place in play
	 * order, a number a pass (`1 · 5`), `~` after a vamp. Any other value is
	 * written, but for `0` or `""`, which hide them as `false` does; `null`,
	 * like none, is the default.
	 */
	barNumbers?: boolean | "played" | "off";
	/**
	 * Boxed letters A, B, C… on each section as played. None when any bar
	 * carries its own rehearsal mark (`@A`, barmark's grammar 2.5): the
	 * chart's marks then stand alone, so no place is marked twice.
	 */
	rehearsalLetters?: boolean;
	/** List the chart's errors and warnings below it. */
	diagnostics?: boolean;
	/** Where the page serves Edwin-Roman.otf: emits its @font-face rule before the chart. */
	fontUrl?: string;
	/** Show each chord as its degree in the bar's key, where the chart names one. Off by default. */
	numerals?: Numerals;
	/**
	 * Wrap a section's rows when it is wider than the chart's box (the default).
	 * With `false` rows keep their columns, and the page scrolls the chart instead.
	 */
	wrap?: boolean;
	/** Draw only the part with this label (barmark's grammar 7.4): one player's view. */
	part?: string;
	/**
	 * Draw a singer's melody line in the grid (the default). With `false`
	 * (the attribute `melody="off"`) it is left out beside a line that draws
	 * its bars, its words kept under the chords. A melody on its own stays, and
	 * so does a singing line with a problem or with chord names.
	 */
	melody?: boolean;
	/**
	 * How a section sizes its columns. `"shared"` (the default): its rows share
	 * column tracks, so bar lines line up down the section and the widest bar
	 * sets its column's width in every row. `"row"`: each row sizes its own
	 * cells, so one busy bar widens only its own row; bar lines no longer line
	 * up between rows. A system's parts still share theirs. Any other value is
	 * `"shared"`.
	 */
	columns?: Columns;
	/**
	 * A strip of guitar chord diagrams after the header: one for each distinct
	 * chord, in written order. Off when absent; any other value is off.
	 */
	chordDiagrams?: "guitar";
	/** The diagrams' hand: `"left"` mirrors the strings, low string on the right. Any other value is right. */
	diagramHand?: "right" | "left";
	/**
	 * Show a chord symbol's notes, as the parser spells them: over the chord
	 * while it is pointed at, and over its bar, for every chord there, while
	 * the bar has focus. Each bar holding a chord symbol becomes a tab stop
	 * described by its chords' notes. Off by default.
	 */
	chordNotes?: boolean;
};

export type Columns = "shared" | "row";

type Row = Extract<BlockItem, { kind: "row" }>;
/** `gutter`: rows keep the left column, for bar numbers or part labels. */
type Settings = {
	barNumbers: boolean;
	/** With played numbers (`barNumbers: "played"`), the widest gutter, in em of its text (`gutterWidth`); else null. */
	played: { widest: number } | null;
	/** The chord em a section needs beyond the written gutter: the played gutter's extra width, else 0. */
	extra: number;
	gutter: boolean;
	numerals: Numerals | null;
	rows: boolean;
	/** Whether sections wrap (`wrap`, on unless `false`): a wrapped line's markup is written only then. */
	wrap: boolean;
	/** With `chordNotes`: the ids its bars' descriptions take, a prefix from the chart and a count; else null. */
	notes: NoteIds | null;
	/** What is left of the budget once the sections and lines drawn so far are counted (`drawn`). */
	room: number;
};
/** Description ids: unique in a chart, and between charts of different text on one page. */
type NoteIds = { prefix: string; next: number };
/** A system's row: its label and name, whether it leads, its place, and the system's last bar's index when cells follow it (else -1). */
type PartRow = { label: string; name: string; first: boolean; index: number; tail: number };
/**
 * How a bar's slots draw: chords as numerals (the style, and the key of its
 * bar); on a singing line, note sets as pitch names over the syllables sung.
 */
type View = {
	numeral: { style: Numerals; key: Key } | null;
	pitches: boolean;
	sung: SungBar | null;
	/** The bar's unreadable slots' messages still to draw, taken in order (barmark's grammar 2.3). */
	unread?: string[];
	/** With `chordNotes`, in a bar with a chord symbol: on in `cellHtml`, then the slot being drawn and how many the bar has. */
	notes?: true | { at: number; of: number };
};

export function renderChart(text: string, options: RenderOptions = {}): string {
	return `${fontStyle(options)}<barmark-chart${elementAttributes(options)}><template shadowrootmode="open">${shadowContent(text, options)}</template></barmark-chart>`;
}

/** The options as the element's attributes, so it keeps them when it loads or takes new text. */
function elementAttributes(options: RenderOptions): string {
	const theme = themeOf(options);
	return [
		theme === "auto" ? "" : ` theme="${theme}"`,
		barNumbersAttribute(options),
		options.rehearsalLetters ? " rehearsal-letters" : "",
		numeralsOf(options) ? ` numerals="${numeralsOf(options)}"` : "",
		options.wrap === false ? ' wrap="off"' : "",
		options.melody === false ? ' melody="off"' : "",
		options.part ? ` show-part="${escapeHtml(options.part)}"` : "",
		byRow(options) ? ' columns="row"' : "",
		diagramAttributes(options),
		options.chordNotes ? " chord-notes" : "",
	].join("");
}

/** `barNumbers` as drawn: played, written (true) or none; `"off"` and any falsy value but null are none, as `false` is. */
const numbersOf = (options: RenderOptions): boolean | "played" => {
	const value = options.barNumbers ?? true;
	return value === "played" ? value : value !== "off" && Boolean(value);
};

/** `bar-numbers` as the element reads it: written numbers need none. */
const barNumbersAttribute = (options: RenderOptions) => {
	const numbers = numbersOf(options);
	return numbers === false
		? ' bar-numbers="off"'
		: numbers === "played"
			? ' bar-numbers="played"'
			: "";
};

/** The chord diagrams' attributes: only the values the element reads. */
function diagramAttributes(options: RenderOptions): string {
	const guitar = options.chordDiagrams === "guitar" ? ' chord-diagrams="guitar"' : "";
	return `${guitar}${options.diagramHand === "left" ? ' diagram-hand="left"' : ""}`;
}

export const THEMES = ["auto", "light", "dark"] as const;

/** Only a known theme reaches the markup: hosts may pass any string through. */
const themeOf = (options: RenderOptions) => THEMES.find((t) => t === options.theme) ?? "auto";
const numeralsOf = (options: RenderOptions) => NUMERALS.find((n) => n === options.numerals) ?? null;
/** Whether each row sizes its own columns: only for `"row"` exactly, so anything else a host passes is shared. */
const byRow = (options: RenderOptions) => options.columns === "row";

/** What goes in the shadow root: the styles and the chart. */
export const shadowContent = (text: string, options: RenderOptions = {}) =>
	`<style>${stylesheet}</style>${chartHtml(text, options)}`;

/** A chart that could not be loaded: the message, shown where the chart would be. */
export const loadErrorContent = (message: string, options: RenderOptions = {}) =>
	`<style>${stylesheet}</style>${messageHtml(message, options)}`;

/** A message in place of a chart, after its title if it has one: in the error line's box, shown, and said once. */
const messageHtml = (message: string, options: RenderOptions, head = "") =>
	`<div class="bm-chart" data-theme="${themeOf(options)}">${head}<div class="bm-error"><span class="bm-sr">Error: </span><code>${escapeHtml(message)}</code></div></div>`;

/**
 * The most characters a chart's markup may take: each section, line, bar,
 * slot and chord's notes is counted as it is drawn, and past it the chart is refused. Measured
 * 2026-12-12 (FINDINGS, "The renderer drew every replay in full").
 */
export const MAX_DRAWN = 60_000_000;

/** What a chart past either budget draws in place of its bars. */
const TOO_LARGE =
	"This chart is too large to draw: with every replay, repeat and % written out, it is too long to show.";

/** Thrown inside the drawing once it passes MAX_DRAWN, and caught in `chartHtml`. */
const PAST = {};

/** Room for `length` more characters, or the drawing stops. */
function room(settings: Settings, length: number): void {
	if (length > settings.room) throw PAST;
}

/** Markup drawn by `draw`, counted at its length: what it counted inside, to stop early, is replaced by the whole. */
function drawn(settings: Settings, draw: () => string): string {
	const left = settings.room;
	const html = draw();
	settings.room = left - html.length;
	if (settings.room < 0) throw PAST;
	return html;
}

const fontStyle = (options: RenderOptions) =>
	options.fontUrl ? `<style>${fontFaceCss(options.fontUrl)}</style>` : "";

export function renderChartUnwrapped(text: string, options: RenderOptions = {}): string {
	return `${fontStyle(options)}${chartHtml(text, options)}`;
}

/** What the model is laid out with: the options that change what is drawn. */
const layoutOptionsOf = (options: RenderOptions): LayoutOptions => ({
	rehearsalLetters: options.rehearsalLetters ?? false,
	...(options.part && { part: options.part }),
	...(options.melody === false && { melody: false }),
	...(options.chordDiagrams === "guitar" && { chordDiagrams: "guitar" as const }),
	...(options.barNumbers === "played" && { barNumbers: "played" as const }),
});

/** A chart past the budget: its title, shortened as an unreadable slot's text is, and the message. */
const tooLargeHtml = (model: ChartModel, options: RenderOptions) =>
	messageHtml(
		TOO_LARGE,
		options,
		model.title ? `<header class="bm-header">${titleHtml(shortUnread(model.title))}</header>` : "",
	);

function chartHtml(text: string, options: RenderOptions): string {
	const model = layoutChart(text, layoutOptionsOf(options));
	return (!model.tooLarge && drawnWithin(model, text, options)) || tooLargeHtml(model, options);
}

/** The chart's markup, or "" once it passes `limit`. */
export function drawnWithin(
	model: ChartModel,
	text: string,
	options: RenderOptions,
	limit = MAX_DRAWN,
): string {
	try {
		const html = modelHtml(model, text, options, limit);
		return html.length > limit ? "" : html;
	} catch (e) {
		if (e !== PAST) throw e;
		return "";
	}
}

function modelHtml(model: ChartModel, text: string, options: RenderOptions, limit: number): string {
	const barNumbers = numbersOf(options) !== false;
	const { parts, widest } = gutterOf(model, options);
	const played =
		options.barNumbers === "played"
			? { widest: playedWidest(model, options.wrap !== false) }
			: null;
	const settings: Settings = {
		barNumbers,
		played,
		extra: played ? playedGutterExtra(played.widest, parts ? widest : null) : 0,
		gutter: barNumbers || parts,
		numerals: numeralsOf(options),
		rows: byRow(options),
		wrap: options.wrap !== false,
		notes: options.chordNotes ? { prefix: notePrefix(text, options), next: 0 } : null,
		room: limit,
	};
	const blocks = model.blocks.map((b) => blockHtml(b, settings)).join("");
	// Played numbers bring their own rules, so a chart of written numbers is styled as before.
	const own = played ? `<style>${PLAYED_CSS}</style>` : "";
	return `${own}<div class="bm-chart" data-theme="${themeOf(options)}"${gutterAttributes(parts ? widest : null, played)}${layoutAttributes(options, settings)}>${headerHtml(model)}${diagramsHtml(model.diagrams, settings.numerals, handOf(options))}${blocks}${copyrightHtml(model)}${options.diagnostics ? diagnosticsHtml(model) : ""}</div>`;
}

/**
 * A description id's prefix: a hash of what decides the descriptions, so two
 * charts on one page share no id unless they say the same: the text, the part
 * drawn, whether the melody is left out (both change which bars there are),
 * and the numerals that speak degrees. Deterministic, so the server and the
 * element draw the same ids.
 */
function notePrefix(text: string, options: RenderOptions): string {
	let h = 5381;
	const key = [numeralsOf(options), options.part, options.melody === false, text];
	for (const c of JSON.stringify(key)) h = (h * 33) ^ (c.codePointAt(0) ?? 0);
	return `bm-n${(h >>> 0).toString(36)}`;
}

/**
 * The widest played numbers any gutter shows, in em of their text: each
 * row's, a system's first row's; and where rows wrap, each of their bars',
 * since a wrapped line shows its own first bar's (bar 10's `10 · 22` is
 * wider than its row's `1 · 13`).
 */
function playedWidest(model: ChartModel, wrap: boolean): number {
	let widest = 0;
	for (const b of model.blocks)
		for (const i of b.items) {
			const row = i.kind === "system" ? i.rows.find((p) => p.row.kind === "row")?.row : i;
			if (row?.kind === "row") widest = Math.max(widest, playedWidth(row, wrap));
		}
	return widest;
}

/** The em of a row's played numbers, or with `wrap` of the widest of its and its bars'. */
function playedWidth(row: Row, wrap: boolean): number {
	const bars = wrap ? row.cells.map((c) => (c.kind === "slots" ? c.playedNumbers : undefined)) : [];
	return [row.playedNumbers, ...bars].reduce((w, n) => Math.max(w, gutterWidth(playedText(n))), 0);
}

/** What sizes the gutter: the longest part label (null without labels), and the longest played numbers drawn. */
function gutterAttributes(labels: number | null, played: Settings["played"]): string {
	const label = labels === null ? "" : `--bm-label-chars:${labels}`;
	const sizes = played
		? [label, `--bm-played-width:${Number(played.widest.toFixed(2))}`].filter(Boolean).join(";")
		: label;
	return `${labels === null ? "" : " data-parts"}${sizes ? ` style="${sizes}"` : ""}`;
}

/**
 * A row's or a bar's played numbers as the gutter shows them: up to three
 * passes, `1 · 5 · 9`; four or more, the first and the last, `9 … 37`; `~`
 * before an approximate one. None for a pickup's first pass, as with written
 * numbers.
 */
function playedText(numbers: readonly PlayedNumber[] = []): string {
	// A pickup's first pass is 0, never shown; a later pass is.
	const passes = numbers.filter((p) => p.bar !== 0);
	const shown = passes.length > 3 ? [passes[0], passes.at(-1)] : passes;
	const text = (p: PlayedNumber | undefined) => (p ? `${p.approximate ? "~" : ""}${p.bar}` : "");
	return shown.map(text).join(passes.length > 3 ? " … " : " · ");
}

/** The chart's layout switches the stylesheet reads, each only when it is off its default. */
const layoutAttributes = (options: RenderOptions, settings: Settings) =>
	`${settings.played ? ' data-bar-numbers="played"' : settings.barNumbers ? "" : ' data-bar-numbers="off"'}${options.wrap === false ? ' data-wrap="off"' : ""}${settings.rows ? ' data-columns="row"' : ""}`;

/** Whether systems have labelled rows: several parts, or one part writing lines (barmark's grammar 7.6). */
const labelled = (model: ChartModel) =>
	model.parts.length > 1 || model.parts.some((p) => (p.lines?.length ?? 0) > 0);

/**
 * Whether rows are labelled, and how wide the longest label is: every
 * section's left column is as wide, so tutti rows line up with systems.
 * Where `melody: false` changed the drawing, only the labels the systems draw count.
 */
function gutterOf(model: ChartModel, options: RenderOptions) {
	const drawn = options.melody === false && meloffChanged(model);
	const labels = drawn ? drawnLabels(model) : model.parts.flatMap(rowLabelsOf);
	const parts = drawn ? labels.length > 0 : labelled(model);
	return {
		parts,
		widest: most(
			labels.map((l) => l.length),
			0,
		),
	};
}

/** The labels of the system rows the blocks draw. */
const drawnLabels = (model: ChartModel) =>
	model.blocks.flatMap((b) =>
		b.items.flatMap((i) => (i.kind === "system" ? i.rows.map((r) => r.label) : [])),
	);

/** A part's row labels: its own, and one per line it writes (barmark's grammar 7.6). */
const rowLabelsOf = (p: ChartModel["parts"][number]) => [
	p.label ?? "",
	...(p.lines ?? []).map((n) => `${p.label ?? ""}.${n}`),
];

const titleHtml = (title: string) => `<h2 class="bm-title" part="title">${escapeHtml(title)}</h2>`;

function headerHtml(model: ChartModel): string {
	const title = model.title ? titleHtml(model.title) : "";
	const names =
		model.parts.length > 1 ? model.parts.map((p) => p.name).join(", ") : model.part?.name;
	const meta = [names ? escapeHtml(names) : "", metaHtml(model.header, model.tempoBeat)]
		.filter(Boolean)
		.join(" · ");
	const credits = creditsText(model.credits)
		.map((c) => `<p class="bm-credits" part="credits">${escapeHtml(c)}</p>`)
		.join("");
	if (!title && !credits && !meta) return "";
	return `<header class="bm-header">${title}${credits}${meta ? `<p class="bm-meta" part="meta">${meta}</p>` : ""}</header>`;
}

type Hand = "right" | "left";
const handOf = (options: RenderOptions): Hand =>
	options.diagramHand === "left" ? "left" : "right";

/** The chart's chords as guitar diagrams, in one wrapping row after the header (design 5.1); nothing when it has none. */
function diagramsHtml(entries: DiagramEntry[], numerals: Numerals | null, hand: Hand): string {
	if (entries.length === 0) return "";
	return `<section class="bm-diagrams" part="diagrams" aria-label="Guitar chords"><ul role="list">${entries.map((e) => diagramHtml(e, numerals, hand)).join("")}</ul></section>`;
}

/** One diagram: the drawing (or, with no shape, a frame saying why), its name, its numeral and its note. */
function diagramHtml(entry: DiagramEntry, numerals: Numerals | null, hand: Hand): string {
	// With numerals on, the label says the degree, as the bar's speech does.
	const label = speakDiagram(entry, numerals && entry.key ? entry.key : undefined);
	const drawing = entry.shape
		? diagramSvg(entry.shape, hand, label)
		: `<span class="bm-diagram-none" role="img" aria-label="${escapeHtml(label)}">${escapeHtml(UNPLAYABLE)}</span>`;
	const note =
		entry.caveat === "voicing-replaced"
			? `<span class="bm-diagram-note" aria-hidden="true">${escapeHtml(VOICING_REPLACED)}</span>`
			: "";
	// A drawing with a fret number is wider at the left: its item makes room for it.
	const wide = entry.shape && entry.shape.base > 1 ? " bm-diagram-fr" : "";
	return `<li class="bm-diagram${wide}" part="diagram">${drawing}${diagramNameHtml(entry)}${diagramNumeralHtml(entry, numerals)}${note}</li>`;
}

/** A name as the grid marks it up, then its written voicing, smaller; a note set as written, free to wrap. */
function diagramNameHtml({ chord, voicing }: DiagramEntry): string {
	if (chord.kind === "notes" || !chord.parts)
		return `<span class="bm-diagram-name bm-diagram-set" aria-hidden="true">${escapeHtml(chord.canonical)}</span>`;
	const voiced = voicing
		? `<span class="bm-diagram-voicing">${escapeHtml(voicing.canonical)}</span>`
		: "";
	return `<span class="bm-diagram-name" aria-hidden="true">${piecesHtml(typesetChord(chord.parts), "")}${voiced}</span>`;
}

/** With `numerals`, a named chord's degree in the key where it first appears; the name above stays in letters. */
function diagramNumeralHtml({ chord, key }: DiagramEntry, numerals: Numerals | null): string {
	if (!numerals || !key || chord.kind === "notes" || !chord.parts) return "";
	const pieces = typesetNumeral(chord.parts, key, numerals);
	if (!pieces) return "";
	return `<span class="bm-diagram-numeral" aria-hidden="true">${piecesHtml(pieces, ` data-numeral="${numerals}"`)}</span>`;
}

/** The copyright lines, small, at the chart's foot. */
function copyrightHtml(model: ChartModel): string {
	const lines = model.credits.copyright;
	if (lines.length === 0) return "";
	return `<footer class="bm-copyright" part="copyright">${lines.map((c) => `<p>${escapeHtml(c)}</p>`).join("")}</footer>`;
}

/**
 * Each beat note a tempo can count (barmark's grammar 2.1), and its name. A
 * dotted beat adds a full stop, "♩.", as tempo marks are typed in text: the
 * combining augmentation dot (U+1D16D) is missing from most fonts and sits
 * apart from the note where it is drawn.
 */
const BEAT_NOTES: Record<TempoBeat["note"], readonly [string, string]> = {
	2: ["\u{1D15E}", "half"],
	4: ["♩", "quarter"],
	8: ["♪", "eighth"],
	16: ["\u{1D161}", "sixteenth"],
};

/** The beat note, spoken by its name: "♩." is "dotted quarter note". */
function beatHtml(beat: TempoBeat): string {
	const [glyph, name] = BEAT_NOTES[beat.note];
	const dotted = beat.dotted ? "dotted " : "";
	return `<span class="bm-beat" role="img" aria-label="${dotted}${name} note">${glyph}${beat.dotted ? "." : ""}</span>`;
}

const tempoHtml = (bpm: number, beat: TempoBeat) => `${beatHtml(beat)} = ${bpm}`;

/** "rit. to ♩ = 90" (♩. in 6/8), "accel.", "a tempo". */
function tempoChangeHtml(c: TempoChange, beat: TempoBeat): string {
	if (c.kind === "a tempo") return c.kind;
	return `${c.kind}.${c.to === null ? "" : ` to ${tempoHtml(c.to, beat)}`}`;
}

/**
 * "D major · 4/4 · ♩ = 145 · swing" (or "swing 58%"), as markup, a tempo
 * counting `beat`; labelled, "Key D major · Time 4/4 · …".
 */
function metaHtml(d: Directives, beat: TempoBeat, labelled = false): string {
	return [
		["Key", d.key ? escapeHtml(`${glyphs(d.key.tonic)} ${d.key.mode}`) : ""],
		["Time", d.time ? `${d.time.n}/${d.time.d}` : ""],
		["Tempo", d.tempo ? tempoHtml(d.tempo, beat) : ""],
		// "a tempo" names itself; "Tempo a tempo" would stutter.
		[
			d.tempoChange?.kind === "a tempo" ? "" : "Tempo",
			d.tempoChange ? tempoChangeHtml(d.tempoChange, beat) : "",
		],
		[
			"Feel",
			d.feel
				? escapeHtml(`${d.feel}${d.swingPercent === undefined ? "" : ` ${d.swingPercent}%`}`)
				: "",
		],
	]
		.filter(([, value]) => value)
		.map(([label, value]) => (labelled && label ? `${label} ${value}` : (value ?? "")))
		.join(" · ");
}

function blockHtml(block: SectionBlock, settings: Settings): string {
	const label = block.heading === null ? "" : ` aria-label="${escapeHtml(block.heading)}"`;
	const fit = sectionFit(block, settings);
	return drawn(
		settings,
		() =>
			`<section class="bm-section"${label}>${headingHtml(block)}<div class="bm-grid" style="--bm-cols:${Math.max(1, block.columns)}" data-fit="${fitWidth(block, settings)}">${block.items.map((i) => drawn(settings, () => itemHtml(i, block.columns, settings, fit))).join("")}</div></section>`,
	);
}

/**
 * The fit step of a section's systems with shared columns: every line of
 * the section, the systems' rows too, since a system that does not wrap
 * widens the columns it shares. The same for each system of the section, so
 * it is found once. With `rows` there is none: each system's own.
 */
function sectionFit(block: SectionBlock, settings: Settings): number | null {
	if (settings.rows || !block.items.some((i) => i.kind === "system")) return null;
	const lines = block.items.flatMap((i) =>
		i.kind === "system" ? i.rows.map((p) => rowWidths(p.row)) : [rowWidths(i)],
	);
	return fitOf(lines, settings);
}

/**
 * Roughly how many em a section needs, rounded up to a step the stylesheet
 * knows; narrower than that, its rows wrap. With shared columns that is the
 * widest cell of each column, added up; with `rows`, the widest row.
 */
function fitWidth(block: SectionBlock, settings: Settings): number {
	return fitOf(block.items.map(rowWidths), settings);
}

/** The fit step for lines of cell widths: the sum of each column's widest (with `rows`, the widest line), and the gutter's allowance. */
function fitOf(lines: number[][], { rows, extra }: Settings): number {
	const sum = (widths: number[]) => widths.reduce((a, b) => a + b, 0);
	const needed = rows ? most(lines.map(sum), 0) : sum(widest(lines));
	const total = allowance(extra) + needed;
	return FIT_STEPS.find((step) => step >= total) ?? FIT_STEPS.at(-1) ?? 0;
}

/** The em a section's fit allows beyond its cells: the gutter and the chart's padding, roughly, and a played gutter's extra. */
const allowance = (extra: number) => 5 + extra;

/** Em per cell of a row: its bar, or the words under it when they are wider. None for anything else. */
function rowWidths(item: BlockItem): number[] {
	if (item.kind !== "row") return [];
	const verses = [...(item.verses ?? []), ...(item.lyrics ?? [])];
	return widest([item.cells.map(cellWidth), ...verses.map((v) => v.cells.map(verseWidth))]);
}

/** The widest of each column across lines of widths. */
function widest(lines: number[][]): number[] {
	const widths: number[] = [];
	for (const line of lines)
		for (const [i, w] of line.entries()) widths[i] = Math.max(widths[i] ?? 0, w);
	return widths;
}

/** Em per bar: padding, plus each slot's text and the gap after it. */
function cellWidth(cell: CellModel): number {
	if (cell.kind === "direction") return 1 + 0.55 * printDirection(cell.direction).length;
	if (cell.kind === "rehearsal") return 1.4 + 0.6 * cell.label.length;
	if (cell.kind === "fermata") return MIN_BAR;
	return Math.max(
		MIN_BAR,
		1.5 + (cell.meter ? 0.8 : 0) + cell.slots.reduce((w, s) => w + slotWidth(s), 0),
	);
}

/** Roughly: 0.65em a baseline character, 0.4em a superscript one, 0.6em between slots, 0.45em a push mark. */
function slotWidth(slot: Slot): number {
	return ("push" in slot && slot.push ? 0.45 : 0) + unmarkedWidth(slot);
}

function unmarkedWidth(slot: Slot): number {
	if (slot.kind === "group") return slot.members.reduce((w, m) => w + slotWidth(m), 0.2);
	if (slot.kind !== "chord") return slot.kind === "nc" ? 1.8 : 1.4;
	const { chord } = slot;
	if (chord.kind === "notes" || !chord.parts) return 0.65 * chord.canonical.length + 0.6;
	const p = typesetChord(chord.parts);
	const base = p.root.length + p.quality.length + (p.bass ? p.bass.length + 1 : 0);
	return 0.65 * base + 0.4 * p.superscript.length + 0.6;
}

function headingHtml(block: SectionBlock): string {
	if (block.heading === null) return "";
	const letter = block.rehearsal
		? `<span class="bm-rehearsal" part="rehearsal">${block.rehearsal}</span><span class="bm-sr">,</span> `
		: "";
	return `<h3 class="bm-heading" part="heading">${letter}${escapeHtml(block.heading)}${repeatHtml(block.repeat)}</h3>`;
}

/** The visible count and its spoken form: ×2 is "play 2 times". */
function repeatHtml(repeat: Repeat): string {
	if (repeat === null) return "";
	return repeat === "open"
		? ` <span class="bm-times" aria-hidden="true">× as needed</span><span class="bm-sr">repeat until cued</span>`
		: ` <span class="bm-times" aria-hidden="true">×${repeat}</span><span class="bm-sr">play ${repeat} times</span>`;
}

function itemHtml(
	item: BlockItem,
	columns: number,
	settings: Settings,
	section: number | null,
): string {
	switch (item.kind) {
		case "row":
			return rowHtml(item, columns, settings);
		case "system":
			return systemHtml(item, columns, settings, section);
		case "text":
			return `<p class="bm-text${item.note ? " bm-note" : ""}" part="text">${escapeHtml(item.text)}</p>`;
		case "directive":
			// Mid-chart, a change names itself: "→ Time 3/4", never a lone "3/4".
			return `<p class="bm-directive" part="meta"><span class="bm-change" aria-hidden="true">→</span><span>${metaHtml(item.set, item.tempoBeat, true)}</span></p>`;
		case "error":
			return errorHtml(item.source, item.messages);
	}
}

/** A line drawn as written, with its messages: each past 1,024 characters shortened, and then all of them, so a replay draws a bounded copy. */
function errorHtml(source: string, messages: string[], attributes = ""): string {
	const short = (text: string) => shorten(text, LINE_SHOWN);
	const message = escapeHtml(short(messages.map(short).join("; ")));
	return `<div class="bm-error" title="${message}"${attributes}><code>${escapeHtml(short(source))}</code><span class="bm-sr">Error: ${message}</span></div>`;
}

/** A system: its parts' rows stacked, sharing the section's columns (barmark's grammar 7.4). */
function systemHtml(
	item: Extract<BlockItem, { kind: "system" }>,
	columns: number,
	settings: Settings,
	section: number | null,
): string {
	const names = escapeHtml(item.rows.map((p) => p.name).join(", "));
	// The first drawn row carries what the system shares: its number, ×N, the ending's number.
	const lead = item.rows.findIndex((p) => p.row.kind === "row");
	const { bars, cells } = systemCells(item);
	const tail = settings.wrap && bars < cells ? bars - 1 : -1;
	const rows = item.rows.map((p, i) =>
		p.row.kind === "error"
			? errorHtml(p.row.source, p.row.messages, partIndex(i))
			: rowHtml(p.row, columns, settings, {
					label: p.label,
					name: p.name,
					first: i === lead,
					index: i,
					tail,
				}),
	);
	return `<div class="bm-system" role="group" aria-label="${names}"${systemWrap(item, settings, section)}>${rows.join("")}</div>`;
}

/** A system row's place among the system's rows, which the stylesheet reads to wrap it (`--bm-p`). */
const partIndex = (i: number) => ` style="--bm-p:${i}"`;
/**
 * A row's place, in a system, and its label (`--bm-lb`), which a wrapped
 * line shows again; a row on its own its sizes.
 */
const partStyle = (row: Row, settings: Settings, part: PartRow | undefined) =>
	part
		? ` style="--bm-p:${part.index}${settings.wrap ? `;--bm-lb:${cssString(part.label)}` : ""}"`
		: rowWrap(row, settings, part);

/**
 * What the stylesheet needs to wrap a system: its fit step (`data-fit`,
 * estimated as a section's: its section's, found once, with shared
 * columns; from its own rows, whose parts share columns, with `rows`), and as
 * numbers what a plain row's style says: its cells up to its last bar in
 * any part, its rows, the em of its widest bar and of its repeat count,
 * and what follows its last bar.
 */
function systemWrap(
	item: Extract<BlockItem, { kind: "system" }>,
	settings: Settings,
	section: number | null,
): string {
	const lines = item.rows.map((p) => rowWidths(p.row));
	const { bars, cells } = systemCells(item);
	const widths = widest(lines);
	const lead = item.rows.find((p) => p.row.kind === "row")?.row;
	const count = countWidth(lead?.kind === "row" ? lead.repeat : null);
	// Its parts share columns even with `rows`: the sum of each column's widest.
	const fit = section ?? fitOf(lines, { ...settings, rows: false });
	// With wrap off, as before 0.27: every cell, the widest, the fit's allowance.
	// Wrapped, the widest counts the cells after the last bar too: a system's
	// columns never shrink, and where those cells flow they share them.
	const style = settings.wrap
		? `${sizes(bars, widths, count, item.rows.length)}${summed(widths.slice(0, bars))}${after(widths, bars, cells)}`
		: sizes(cells, lines.flat(), allowance(settings.extra), item.rows.length);
	return ` data-fit="${fit}" style="${style}"`;
}

/** A system's cells up to its last bar in any part (`bars`), and in all. */
function systemCells(item: Extract<BlockItem, { kind: "system" }>) {
	const drawn = item.rows.flatMap((p) => (p.row.kind === "row" ? [p.row.cells] : []));
	const cells = most(
		drawn.map((c) => c.length),
		1,
	);
	const last = most(
		drawn.map((c) => c.findLastIndex((cell) => cell.kind === "slots")),
		-1,
	);
	return { bars: last < 0 ? cells : last + 1, cells };
}

/** What follows a line's last bar: those cells' count and em, and the last bar's em; nothing when none do. */
const after = (widths: number[], bars: number, cells: number) =>
	cells > bars
		? `;--bm-e:${cells - bars};--bm-h:${em2(widths.slice(bars).reduce((a, b) => a + b, 0))};--bm-wl:${em2(Math.max(MIN_BAR, widths[bars - 1] ?? 0))}`
		: "";

/** A wrapping line's sizes: its cells, its rows (a system's), the em of its widest cell and what it needs beyond its cells. */
function sizes(cells: number, widths: number[], beyond: number, parts?: number): string {
	const widest = widths.reduce((a, b) => Math.max(a, b), MIN_BAR);
	const rows = parts === undefined ? "" : `;--bm-parts:${parts}`;
	return `--bm-c:${cells}${rows};--bm-w:${em2(widest)};--bm-g:${em2(beyond)}`;
}

/** The em its bars take on one line, each at its own width (`--bm-u`): whether they fit on one. */
const summed = (widths: number[]) =>
	`;--bm-u:${em2(widths.reduce((a, b) => a + Math.max(b, MIN_BAR), 0))}`;

const em2 = (n: number) => Number(n.toFixed(2));

/**
 * A plain row's sizes, which the stylesheet reads to wrap it as it wraps a
 * system; nothing with `wrap: false`, or on a system's row. Its cells up to
 * its last bar (`--bm-c`) are what it shares among its lines, and its repeat
 * count (`--bm-g`, only when it has one) is kept room for on every line. The
 * cells after its last bar (`--bm-e` of them, `--bm-h` em: a fermata or a
 * jump at the row's end) follow the last bar (`--bm-wl` em) on its line
 * where that line has room for them, else the last bar starts a line with
 * them.
 */
function rowWrap(row: Row, settings: Settings, part: PartRow | undefined): string {
	if (!settings.wrap || part) return "";
	const widths = rowWidths(row);
	const lastBar = row.cells.findLastIndex((c) => c.kind === "slots");
	const bars = lastBar < 0 ? row.cells.length : lastBar + 1;
	return ` style="${sizes(bars, widths.slice(0, bars), countWidth(row.repeat))}${summed(widths.slice(0, bars))}${after(widths, bars, row.cells.length)}"`;
}

/** The em a row's repeat count takes after its last bar (`×3`, `× as needed`), with its gap; none without one. */
function countWidth(repeat: Repeat): number {
	if (repeat === null) return 0;
	const text = repeat === "open" ? "× as needed" : `×${repeat}`;
	return 0.4 + SIZES.repeat * 0.6 * text.length;
}

/**
 * Text as a CSS string in a double-quoted attribute: a backslash before `"`
 * and `\\`, a control character as its hex escape and a space; then
 * HTML-escaped for the attribute.
 */
export const cssString = (text: string) => escapeHtml(`"${[...text].map(cssChar).join("")}"`);

const cssChar = (c: string) => {
	const code = c.codePointAt(0) ?? 0;
	if (c === '"' || c === "\\") return `\\${c}`;
	return code < 0x20 || code === 0x7f ? `\\${code.toString(16)} ` : c;
};

/** The left column: the bar number, and in a system the part's label. */
function gutterHtml(row: Row, settings: Settings, part?: PartRow): string {
	if (!settings.gutter) return "";
	const lead = settings.barNumbers && (!part || part.first);
	const page = row.barNumber !== 0 ? (row.barNumber ?? "") : "";
	const number = lead ? (settings.played ? playedText(row.playedNumbers) : page) : "";
	const label = part
		? `<span class="bm-part-label" part="part-label">${escapeHtml(part.label)}</span>`
		: "";
	return `<span class="bm-bar-number" part="bar-number" aria-hidden="true">${label}${number}</span>`;
}

/**
 * The em a gutter character takes in a wide system sans (DejaVu Sans
 * measured .64 a digit, .84 `~`, .32 a space or `·`, 1 `…`), a little over,
 * so the estimate is rarely short; when it is, the track still grows.
 */
const GLYPH_EM: Record<string, number> = { " ": 0.33, "·": 0.33, "…": 1.02, "~": 0.86 };
const gutterWidth = (text: string) => [...text].reduce((w, c) => w + (GLYPH_EM[c] ?? 0.66), 0);

/** Each bar's name, as it is spoken: its own number, or with `played` its own played numbers; none for a cell between bars. */
function barNames(row: Row, played: boolean): (BarName | undefined)[] {
	let n = row.barNumber;
	return row.cells.map((cell) => {
		if (cell.kind !== "slots") return undefined;
		const name = played ? (cell.playedNumbers ?? []) : n;
		if (n !== null) n++;
		return name;
	});
}

/**
 * The number a wrapped line starting at each cell shows: its bar's, as the
 * bar is spoken and the gutter writes it; a cell between bars shows the bar
 * after it. Null where no number is shown: numbers off, `wrap: false`, a
 * system's later rows.
 */
function lineNumbers(names: (BarName | undefined)[], settings: Settings, part?: PartRow) {
	if (!settings.wrap || !settings.barNumbers || !leads(part)) return null;
	const shown: string[] = [];
	let next = "";
	for (let i = names.length - 1; i >= 0; i--) {
		const name = names[i];
		if (name !== undefined) next = shownName(name);
		shown[i] = next;
	}
	return shown;
}

/** A bar's name as the gutter writes it: its played numbers, or its number; nothing for a pickup or a bar no pass plays. */
const shownName = (name: BarName) =>
	typeof name === "object" && name !== null ? playedText(name) : name ? String(name) : "";

/** A cell's index, which the stylesheet reads to wrap its row, and the number its line shows. */
function cellStyle(
	i: number,
	number: string | undefined,
	settings: Settings,
	part?: PartRow,
	place = "",
) {
	if (!part && !settings.wrap) return "";
	return ` style="--bm-i:${i}${number ? `;--bm-b:${cssString(number)}` : ""}${place}"`;
}

/**
 * The index of a line's last bar where cells follow it (a plain row's own,
 * or a system's for each of its part rows, `PartRow.tail`): that bar and each
 * of those cells say their place after it (`--bm-r`, 0 for the bar), which
 * the stylesheet places by; -1 where no cell says one.
 */
function tailOf(row: Row, settings: Settings, part?: PartRow): number {
	if (part) return part.tail;
	if (!settings.wrap) return -1;
	const last = row.cells.findLastIndex((c) => c.kind === "slots");
	return last >= 0 && last < row.cells.length - 1 ? last : -1;
}

/** A row's cells; a tacet row says "tacet" in its first bar. Each bar says its own number, or with `played` its own played numbers. */
function rowCells(row: Row, settings: Settings, ending: string, part?: PartRow): string[] {
	const names = barNames(row, settings.played !== null);
	const numbers = lineNumbers(names, settings, part);
	const tail = tailOf(row, settings, part);
	const place = (i: number) => (tail >= 0 && i >= tail ? `;--bm-r:${i - tail}` : "");
	const firstTacet = row.cells.findIndex(isTacetCell);
	const firstBar = row.cells.findIndex((c) => c.kind === "slots");
	return row.cells.map((cell, i) => {
		const marks =
			repeatMarks(row, i) +
			(i === 0 ? ending : "") +
			cellStyle(i, numbers?.[i], settings, part, place(i));
		const sung: Sung = {
			pitches: row.sings === true,
			words: [wordsOn(row.verses, i, "sung"), wordsOn(row.lyrics, i, "words")]
				.filter(Boolean)
				.join(", "),
			bar: sungBar(row.verses, i),
			first: i === firstBar,
			beats: beatLinesHtml(row.lyrics, i, i === firstBar),
		};
		const name = names[i] ?? null;
		// Each bar counted as it is made: a line of many bars stops at the first past the budget.
		return drawn(settings, () =>
			isTacetCell(cell)
				? tacetHtml(cell, name, marks, i === firstTacet)
				: cellHtml(cell, name, marks, settings, sung),
		);
	});
}

/** The words on a row's cell, as a screen reader hears them after the bar's notes. */
const wordsOn = (verses: Verse[] = [], i: number, label: "sung" | "words") =>
	speakVerses(
		verses.map((v) => ({ verse: v.verse, syllables: v.cells[i]?.flat() ?? [] })),
		verses.length > 1,
		label,
	);

const sr = (text: string) => (text ? `<span class="bm-sr">${text}</span>` : "");

/** The row's class list. */
function rowClasses(row: Row, part: PartRow | undefined): string {
	const classes = ["bm-row"];
	if (part) classes.push("bm-part-row");
	if (row.sings) classes.push("bm-sings");
	if (row.cells.some(isTacetCell)) classes.push("bm-tacet");
	if (row.ending || row.continues) classes.push("bm-ending");
	return classes.join(" ");
}

/** What a screen reader hears before a row's bars: its part, a repeat start, its ending. */
function rowOpening(row: Row, part: PartRow | undefined, ending: string): string {
	const opens =
		leads(part) && (row.opens || typeof row.repeat === "number" || row.repeat === "open");
	return sr(part ? escapeHtml(part.name) : "") + sr(opens ? "repeat start" : "") + sr(ending);
}

/** Whether a row says what its system shares: a row on its own, or a system's first drawn row. */
const leads = (part: PartRow | undefined) => !part || part.first;

const EMPTY = `<span class="bm-empty" aria-hidden="true"></span>`;

function rowHtml(row: Row, columns: number, settings: Settings, part?: PartRow): string {
	const label = row.ending && leads(part) ? endingLabel(row.ending) : null;
	const cells = rowCells(row, settings, label ? ` data-ending="${label.shown}"` : "", part);
	const goesOn =
		row.continues && leads(part) ? `${endingLabel(row.continues).spoken}, continued` : "";
	const gaps = Math.max(0, columns - row.cells.length);
	// The count is the chart's: a row beside a wide one. Checked before the copies are made.
	room(settings, gaps * EMPTY.length);
	const empty = EMPTY.repeat(gaps);
	const said = rowOpening(row, part, label?.spoken ?? goesOn);
	return `<div class="${rowClasses(row, part)}"${partStyle(row, settings, part)}>${said}${gutterHtml(row, settings, part)}${cells.join("")}${empty}<span class="bm-repeat">${leads(part) ? rowRepeatHtml(row) : ""}</span></div>`;
}

/** An ending's passes as printed, "1.", "1.–3.", "1., 3.", and spoken, "ending for passes 1 to 3". */
function endingLabel(passes: number[]): { shown: string; spoken: string } {
	const parts = printPasses(passes)
		.split(",")
		.map((part) => part.split("-"));
	const shown = parts.map((p) => p.map((n) => `${n}.`).join("–")).join(", ");
	const said = parts.map((p) => p.join(" to "));
	const list = said.length > 1 ? `${said.slice(0, -1).join(", ")} and ${said.at(-1)}` : said[0];
	return { shown, spoken: `ending for pass${passes.length > 1 ? "es" : ""} ${list}` };
}

/** Repeat bar lines: ‖: on a row's first bar, :‖ on its last. */
function repeatMarks(row: Row, i: number): string {
	const whole = row.repeat !== null && !row.closes;
	const start = i === 0 && (row.opens || whole);
	const end = i === row.cells.length - 1 && (row.closes || row.repeat !== null);
	return `${start ? " data-repeat-start" : ""}${end ? " data-repeat-end" : ""}`;
}

function rowRepeatHtml(row: Row): string {
	if (row.repeat === null)
		return row.closes ? `<span class="bm-sr">repeat end, play 2 times</span>` : "";
	return repeatHtml(row.repeat).trim();
}

/**
 * The words on a bar: on a singing line its note sets as pitch names, its
 * syllables under them and the verse numbers when it is the row's first
 * bar; a lyric row's lines on no melody (`beats`); and all of it as a
 * screen reader hears it.
 */
type Sung = {
	pitches: boolean;
	words: string;
	bar: SungBar | null;
	first: boolean;
	beats: string;
};

/** A bar's unreadable slots' errors, spoken after the bar (barmark's grammar 2.3). */
const spokenErrors = (cell: CellModel) =>
	cell.kind === "slots"
		? (cell.unread ?? []).map((m) => `error: ${shorten(m, MESSAGE_SHOWN)}`)
		: [];

function cellHtml(
	cell: CellModel,
	barNumber: BarName,
	marks: string,
	settings: Settings,
	sung: Sung,
): string {
	const { numerals, notes: ids } = settings;
	const numeral =
		numerals && cell.kind === "slots" && cell.key ? { style: numerals, key: cell.key } : null;
	const said = [speakBar(barNumber, cell, numeral !== null), ...spokenErrors(cell), sung.words];
	const text = escapeHtml(said.filter(Boolean).join(", "));
	if (cell.kind !== "slots")
		return betweenBarsHtml(cell, `<span class="bm-sr">${text}</span>`, marks);
	const change = cell.tempoChange ? ` data-tempo-change="${cell.tempoChange}"` : "";
	const notes = notesOf(cell, { numeral, pitches: sung.pitches, sung: sung.bar }, ids, settings);
	// A bar that takes focus is named by its own sentence.
	const spoken = `<span class="bm-sr"${notes.name}>${text}</span>`;
	const [body, end] = barBody(cell, notes.view, settings);
	const numbers = sung.first ? verseNumbersHtml(sung.bar) : "";
	const drawn = `<span class="bm-bar-body" aria-hidden="true">${body}</span>`;
	// A lyric row's lines go under the bar body, in a stack that wraps with the bar.
	const stack = sung.beats ? `<span class="bm-bar-stack">${drawn}${sung.beats}</span>` : drawn;
	return `<div class="bm-bar" part="bar"${cell.cut ? " data-cut" : ""}${change}${marks}${notes.stop}>${spoken}${numbers}${stack}${end}${notes.shown}</div>`;
}

/**
 * A bar's chord notes: the view its slots draw with, the keyboard stop's
 * attributes, the id its spoken sentence takes (the stop's name) and what
 * follows the body. Nothing changes without `chordNotes`, or in a bar with
 * no chord symbol.
 */
function notesOf(cell: CellModel, view: View, ids: NoteIds | null, settings: Settings) {
	const noted = ids ? notedChords(cell) : [];
	if (!ids || noted.length === 0) return { view, stop: "", name: "", shown: "" };
	const [stop, name, shown] = barNotes(noted, view, ids, settings);
	return { view: { ...view, notes: true as const }, stop, name, shown };
}

/** What a bar shows: its meter, its slots (or `%`), and "cut"; then the words after its last slot. */
function barBody(
	cell: Extract<CellModel, { kind: "slots" }>,
	given: View,
	settings: Settings,
): [string, string] {
	// Each unreadable slot takes its message in turn (barmark's grammar 2.3).
	const view = {
		...given,
		unread: [...(cell.unread ?? [])],
		...(given.notes && { notes: { at: 0, of: cell.slots.flatMap(membersOf).length } }),
	};
	const meter = cell.meter
		? `<span class="bm-meter"><span>${cell.meter.n}</span><span>${cell.meter.d}</span></span>`
		: "";
	const cut = cell.cut ? `<span class="bm-cut">cut</span>` : "";
	const [written, end] = slotsWithWords(cell, view, settings);
	const slots = cell.simile ? `<span class="bm-simile">%</span>` : written.join("");
	return [`${meter}${slots}${cut}`, end];
}

/** A bar where the part rests; the first of a row says so, in its body. */
function tacetHtml(cell: CellModel, n: BarName, marks: string, first: boolean): string {
	const cut = cell.kind === "slots" && cell.cut;
	const spoken = `<span class="bm-sr">${barLabel(n)}: tacet${cut ? ", cut on this pass" : ""}</span>`;
	return `<div class="bm-bar bm-tacet-bar" part="bar"${marks}${cut ? " data-cut" : ""}>${spoken}<span class="bm-bar-body" aria-hidden="true">${first ? "tacet" : ""}</span></div>`;
}

/** A bar's slots, each under any words before it, and the words after the last slot. */
function slotsWithWords(
	cell: Extract<CellModel, { kind: "slots" }>,
	view: View,
	settings: Settings,
): [string[], string] {
	const words = (at: number) =>
		(cell.words ?? [])
			.filter((w) => w.at === at)
			.map((w) => escapeHtml(w.text))
			.join(" ");
	// Each slot counted as it is made: a bar of many slots stops at the first past the budget.
	// (A `%` drawn as itself has no slots here.)
	const slots = cell.slots.map((s, i) =>
		drawn(settings, () => {
			const said = words(i);
			const html = slotHtml(s, view);
			return said
				? `<span class="bm-worded"><span class="bm-words" part="words">${said}</span>${html}</span>`
				: html;
		}),
	);
	const after = words(cell.slots.length);
	return [
		slots,
		after
			? `<span class="bm-words bm-words-end" part="words" aria-hidden="true">${after}</span>`
			: "",
	];
}

/** A fermata, a rehearsal mark or a direction: a place between bars, drawn as its sign. */
function betweenBarsHtml(
	cell: Exclude<CellModel, { kind: "slots" }>,
	spoken: string,
	marks: string,
) {
	if (cell.kind === "fermata")
		return `<div class="bm-bar bm-fermata" part="bar"${marks}>${spoken}<span aria-hidden="true">${FERMATA}</span></div>`;
	if (cell.kind === "rehearsal")
		return `<div class="bm-bar bm-mark" part="mark"${marks}>${spoken}<span class="bm-box" aria-hidden="true">${escapeHtml(cell.label)}</span></div>`;
	return `<div class="bm-bar bm-direction" part="direction" data-direction="${cell.direction.kind}"${marks}>${spoken}<span aria-hidden="true">${directionGlyph(cell.direction)}</span></div>`;
}

/** Segno and coda as the score's signs; To Coda and the jumps as their words. */
function directionGlyph(d: Direction): string {
	if (d.kind === "segno") return SEGNO;
	if (d.kind === "coda") return CODA;
	const words = `<span class="bm-direction-words">${escapeHtml(printDirection(d))}</span>`;
	return d.kind === "to coda" ? `${words} ${CODA}` : words;
}

const SEGNO = `<svg class="bm-sign" viewBox="0 0 20 28" width="0.9em" height="1.25em"><path d="M14.5 6.5c-1-3-6.5-3.5-7.5-.5s3 4.5 4.5 5.5 5 3.5 3 7-7.5 2-8-1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M4 24 16 3" stroke="currentColor" stroke-width="1.6"/><circle cx="4.5" cy="13" r="1.6" fill="currentColor"/><circle cx="15.5" cy="15" r="1.6" fill="currentColor"/></svg>`;
const CODA = `<svg class="bm-sign" viewBox="0 0 24 24" width="1em" height="1em"><circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 1v22M1 12h22" stroke="currentColor" stroke-width="1.6"/></svg>`;

const FERMATA = `<svg class="bm-fermata-glyph" viewBox="0 0 24 14" width="1.4em" height="0.8em"><path d="M2 13 A10 10 0 0 1 22 13" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="11" r="1.8" fill="currentColor"/></svg>`;

/** `‹` for an eighth push, `«` for a sixteenth. */
const PUSH_MARK = { eighth: "‹", sixteenth: "«" } as const;
const ARTICULATION_MARK = { accent: ">", hit: "^" } as const;
/** The piano score's marks: Ped. under a press, ✱ under a release (barmark's grammar 2.9). */
const PEDAL_MARK = { press: "Ped.", release: "✱" } as const;

const marksOf = (slot: Slot) => ({
	push: "push" in slot ? (slot.push ?? null) : null,
	articulation: slot.kind === "chord" ? (slot.articulation ?? null) : null,
	pedal: slot.kind === "chord" ? (slot.pedal ?? null) : null,
});

const dataOf = (marks: ReturnType<typeof marksOf>) =>
	Object.entries(marks)
		.map(([k, v]) => (v ? ` data-${k}="${v}"` : ""))
		.join("");

/** A slot with its push mark before it, its accent or hit above it and its pedal mark below. */
function slotHtml(slot: Slot, view: View): string {
	const html = markedSlotHtml(slot, view);
	// On a singing line each note, a group's members each, has its syllables under it.
	return view.sung && slot.kind !== "group" ? sungSlotHtml(html, view.sung) : html;
}

function markedSlotHtml(slot: Slot, view: View): string {
	const body = unmarkedSlotHtml(slot, view);
	const marks = marksOf(slot);
	const { push, articulation, pedal } = marks;
	if (!push && !articulation && !pedal) return body;
	const before = push ? `<span class="bm-push" aria-hidden="true">${PUSH_MARK[push]}</span>` : "";
	const above = articulation
		? `<span class="bm-artic">${ARTICULATION_MARK[articulation]}</span>`
		: "";
	const below = pedal
		? `<span class="bm-pedal" aria-hidden="true">${PEDAL_MARK[pedal]}</span>`
		: "";
	return `<span class="bm-marked"${dataOf(marks)}>${before}${above}${body}${below}</span>`;
}

/** A group: a tuplet number over equal members, or a dotted figure with its dot (barmark's grammar 2.2). */
function groupHtml(members: SimpleSlot[], view: View): string {
	const dotted = members.some((m) => m.dotted);
	const inner = members
		.map((m) =>
			m.dotted
				? `<span class="bm-dotted">${slotHtml(m, view)}<span class="bm-dot" aria-hidden="true">.</span></span>`
				: slotHtml(m, view),
		)
		.join("");
	if (dotted)
		return `<span class="bm-group" data-count="${members.length}" data-dotted>${inner}</span>`;
	return `<span class="bm-group" data-count="${members.length}"><span class="bm-tuplet">${members.length}</span>${inner}</span>`;
}

function unmarkedSlotHtml(slot: Slot, view: View): string {
	const html = slotBodyHtml(slot, view);
	if (typeof view.notes === "object" && slot.kind !== "group") view.notes.at++;
	return html;
}

function slotBodyHtml(slot: Slot, view: View): string {
	switch (slot.kind) {
		case "chord":
			return chordHtml(slot.chord, view);
		case "hold":
			return `<span class="bm-hold">/</span>`;
		case "nc":
			return `<span class="bm-nc">N.C.</span>`;
		case "silence":
			return `<span class="bm-silence"></span>`;
		case "unknown":
			return unknownHtml(slot.text, view);
		case "group":
			return groupHtml(slot.members, view);
	}
}

/**
 * `?`, or an unreadable slot as its author wrote it (barmark's grammar
 * 2.3); one written on its own line carries its error, a `%` copy doesn't.
 */
function unknownHtml(text: string | undefined, view: View): string {
	if (text === undefined) return `<span class="bm-unknown">?</span>`;
	const shown = escapeHtml(shortUnread(text));
	const message = view.unread?.shift();
	if (message === undefined) return `<span class="bm-unknown">${shown}</span>`;
	return `<span class="bm-unknown bm-unread" part="unread" title="${escapeHtml(shorten(message, MESSAGE_SHOWN))}">${shown}</span>`;
}

function chordHtml(record: ChordRecord, view: View): string {
	if (record.kind === "notes" && view.pitches) return pitchHtml(record);
	if (record.kind === "notes" || !record.parts) return notesHtml(record);
	const html = namedHtml(record.parts, view.numeral);
	return typeof view.notes === "object" ? notedHtml(record, html, view.notes) : html;
}

/** A chord symbol as drawn: its name, or its numeral in the bar's key. */
function namedHtml(parts: NonNullable<ChordRecord["parts"]>, numeral: View["numeral"]): string {
	const pieces = numeral ? typesetNumeral(parts, numeral.key, numeral.style) : null;
	if (!pieces) return piecesHtml(typesetChord(parts), "");
	return piecesHtml(pieces, ` data-numeral="${numeral?.style}"`);
}

/** A chord with its notes' label; one in the bar's later half shows them from its right edge, so they stay over the bar. */
const notedHtml = (record: ChordRecord, html: string, notes: { at: number; of: number }) =>
	`<span class="bm-noted"${notes.at * 2 >= notes.of ? " data-end" : ""}>${html}${notesLabel(record, ' part="chord-notes"')}</span>`;

/** A chord's notes as the parser spells them, with ♯ and ♭: `C E G B♭`. */
const notesLabel = (record: ChordRecord, attributes = "") =>
	`<span class="bm-cn"${attributes}>${escapeHtml(record.pitches.map(glyphs).join(" "))}</span>`;

/** The slots a bar draws one after another: a group's members each. */
const membersOf = (slot: Slot): SimpleSlot[] => (slot.kind === "group" ? slot.members : [slot]);

/** A bar's chord symbols, in slot order (a bar drawn as `%` has no slots): no note set, which shows its notes already. */
const notedChords = (cell: CellModel): ChordRecord[] =>
	cell.kind !== "slots"
		? []
		: cell.slots
				.flatMap(membersOf)
				.flatMap((s) =>
					s.kind === "chord" && s.chord.kind === "chord" && s.chord.parts ? [s.chord] : [],
				);

/**
 * A bar with chord symbols as a keyboard stop: its attributes, the id
 * attribute of its spoken sentence, and what it adds after its body. A group
 * (it takes focus, and a focusable element needs a role) named by that
 * sentence (`aria-labelledby`, id `…-<n>-name`) and described by an element
 * that is `hidden`, so it is read only as the description and never in the
 * reading order, and is outside the aria-hidden body. While the bar has
 * focus, the box over it shows each chord as drawn with its notes; it is
 * aria-hidden, said by the description instead. Every bar is a tab stop
 * here; the elements make them one (element.ts, `rove`).
 */
function barNotes(
	noted: ChordRecord[],
	view: View,
	ids: NoteIds,
	settings: Settings,
): [string, string, string] {
	const id = `${ids.prefix}-${ids.next++}`;
	// Each chord's notes counted as they are made, before what is said of them all.
	const items = noted
		.map((r) =>
			drawn(
				settings,
				() => `<span class="bm-bar-note">${chordHtml(r, view)} ${notesLabel(r)}</span>`,
			),
		)
		.join("");
	const said = speakChordNotes(noted, view.numeral?.key);
	return [
		` tabindex="0" role="group" aria-labelledby="${id}-name" aria-describedby="${id}"`,
		` id="${id}-name"`,
		`<span class="bm-bar-notes" part="chord-notes" aria-hidden="true">${items}</span><span id="${id}" hidden>${escapeHtml(said)}</span>`,
	];
}

function piecesHtml(p: ChordPieces, attributes: string): string {
	const quality = p.quality ? `<span class="bm-quality">${p.quality}</span>` : "";
	const sup = p.superscript ? `<sup>${escapeHtml(p.superscript)}</sup>` : "";
	const bass = p.bass ? `<span class="bm-bass">/${escapeHtml(p.bass)}</span>` : "";
	return `<span class="bm-chord" part="chord"${attributes}>${escapeHtml(p.root)}${quality}${sup}${bass}</span>`;
}

/** A single note is ringed; a set sits in faint braces with its root underlined. */
function notesHtml(record: ChordRecord): string {
	const labels = record.canonical
		.replace(/^\{|\}$/g, "")
		.split(/\s+/)
		.filter(Boolean);
	const notes = labels.map((label) => {
		const root = label.endsWith("!");
		const { name, octave } = splitPitch(root ? label.slice(0, -1) : label);
		const html = `${escapeHtml(name)}${octave === null ? "" : `<sub>${escapeHtml(octave)}</sub>`}`;
		return root ? `<u>${html}</u>` : html;
	});
	if (notes.length === 1)
		return `<span class="bm-chord" part="chord"><span class="bm-ring">${notes[0]}</span></span>`;
	return `<span class="bm-chord bm-notes" part="chord"><span class="bm-brace">{</span>${notes.map((n) => `<span class="bm-note-name">${n}</span>`).join(" ")}<span class="bm-brace">}</span></span>`;
}

function diagnosticsHtml(model: ChartModel): string {
	if (!model.diagnostics.length) return "";
	// Line 0: about the whole chart, not a line of it.
	const at = (line: number) => (line > 0 ? `line ${line}: ` : "");
	return `<ul class="bm-diagnostics">${model.diagnostics.map((d) => `<li class="bm-${d.severity}">${at(d.line)}${escapeHtml(d.message)}</li>`).join("")}</ul>`;
}
