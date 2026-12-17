/**
 * The score's structure bar by bar (the design's "What it reads" and
 * "Sections and repeats"): headings, rehearsal marks, text lines, words,
 * direction cells, directives, one-bar meters, repeats and endings. Marks
 * of the whole score are read once, from whichever parts carry them. When
 * barmark can't hold the repeats as written, the bars come in played order.
 */
import { beatsOf, type Meter, parseChord } from "barmark";
import { pushAll } from "../arrays.js";
import { beatLength, div, type Frac } from "../rhythm.js";
import { directiveLines, type Settings, statesOf } from "./directives.js";
import { type Losses, measuresText } from "./losses.js";
import { type MeasureMarks, readMarks } from "./marks.js";
import { playCounts, playedOrder, reachedBars } from "./order.js";
import type { ReadMeasure, ReadPart, ReadScore } from "./read.js";
import { type DirectionCell, placeStructure, type Repeats, repeatsOf } from "./repeats.js";

export type BarInfo = {
	/** The measure's index in each part's `measures`. */
	index: number;
	/** The file's measure `number`. */
	measure: string;
	/** A one-bar meter (grammar 2.4): a `<time>` that reverts on the next measure, or a pickup. */
	meter: Meter | null;
	heading: string | null;
	rehearsal: string | null;
	/** A directive line before the bar, such as `"key: G, tempo: 120"`. */
	directives: string | null;
	/** Text lines before the bar, after its heading. */
	textLines: string[];
	/** Text lines before the bar's heading (and its directives). */
	leadLines: string[];
	/** Text lines after the bar: at its section's foot, or the chart's end. */
	footLines: string[];
	/** Words on the bar; `at` is the beat they fall in, from 0, the bar's beat count for its end. */
	words: { text: string; at: number }[];
	/** The bar carries the export's `?` words alone: an unknown bar (Task 8 writes `?`). */
	question: boolean;
	/** Cells between bars before this one and after it: directions (5.2) and `...`. */
	before: string[];
	after: string[];
	/**
	 * A jump, To Coda or Fine taken on entering this bar, once the repeat the
	 * bar before closes has played (`lead.ts`): the first cells of the bar's
	 * own bar line. Only a bar in an ending keeps them; see `trail`.
	 */
	enter: string[];
	/**
	 * The cells the bar after this one would `enter` with, when that bar is
	 * in no ending: on a bar line of their own after this bar's, so they stay
	 * in this bar's section, ahead of the next heading (under it, the
	 * section would begin, play no bar and begin again after the jump). This
	 * bar closes a repeat, so its own bar line ends with it.
	 */
	trail: string[];
	opens: boolean;
	/** The bar closes a repeat played this many times, or open-ended (`x ...`); on an ending bar always 2, a plain `:|`, as the endings give the count (grammar 5.1). */
	closes: number | "open" | null;
	/** The ending (5.1) this bar is part of: on every bar from its start to its stop. */
	ending: number[] | null;
	/**
	 * The chart needn't play it (bars in written order only): the file's own
	 * play order never reaches it, or runs past barmark's own cap
	 * (`reachedBars`), when the self-check can't tell which bars it reaches.
	 */
	needNotPlay?: true;
};

export type Structure = {
	bars: BarInfo[];
	writtenOut: boolean;
	/**
	 * How many times play reaches each measure, by its index, when the chart
	 * keeps the file's repeats and jumps and play stays within barmark's cap
	 * (`playCounts`): what its rows are charged for each verse
	 * (`lyricCellsFor`). Unset, each bar once.
	 */
	plays?: Map<number, number> | undefined;
	/** The measures whose words look like chord symbols (another program's files only). */
	chordWords: string[];
};

const WRITTEN_OUT =
	"repeats, endings or jumps barmark can't hold as written; bars written out in played order";

/** Each item once, in order: marks two parts share are read once, marks that differ kept from each. */
function once<T>(items: T[], key: (t: T) => string = String): T[] {
	const seen = new Set<string>();
	return items.filter((t) => {
		const k = key(t);
		if (seen.has(k)) return false;
		seen.add(k);
		return true;
	});
}

/**
 * The parts' text lines as the score's: a file may write them in every
 * part (the export did before 2026-12-02), so each line once, but as many
 * times as one part writes it (a line written twice comes back twice).
 */
function shared(lists: string[][]): string[] {
	const out: string[] = [];
	for (const list of lists) {
		const have = new Map<string, number>();
		for (const t of out) have.set(t, (have.get(t) ?? 0) + 1);
		for (const t of list) {
			const n = have.get(t) ?? 0;
			if (n > 0) have.set(t, n - 1);
			else out.push(t);
		}
	}
	return out;
}

const first = <T>(items: (T | null)[]): T | null => items.find((t) => t !== null) ?? null;

/** The parts' marks at one measure as the score's. */
function settingsOf(measures: (ReadMeasure | undefined)[], marks: MeasureMarks[]): Settings {
	const tempos = marks.map((m) => m.tempo);
	return {
		key: first(measures.map((m) => m?.key ?? null)),
		time: first(measures.map((m) => m?.time ?? null)),
		tempo: {
			metronome: first(tempos.map((t) => t.metronome)),
			sound: first(tempos.map((t) => t.sound)),
			change: first(tempos.map((t) => t.change)),
			aTempo: tempos.some((t) => t.aTempo),
		},
		feel: first(marks.map((m) => m.feel)),
	};
}

/** Words at a beat of the bar's meter: the beat they fall in, the bar's end after its last. */
function beatOf(at: Frac, meter: Meter): number {
	const beats = beatsOf(meter);
	const beat = div(at, beatLength(meter));
	return Math.max(0, Math.min(beats, Math.floor(beat.n / beat.d)));
}

type Jumps = { toCoda: boolean; fine: boolean };

/** A jump only a `<sound>` names: `al Coda` when the score has a To Coda, `al Fine` when it has a Fine. */
function jumpText(jump: MeasureMarks["soundJump"], jumps: Jumps): string | null {
	if (jump === null) return null;
	return jump + (jumps.toCoda ? " al Coda" : jumps.fine ? " al Fine" : "");
}

function cellsOf(
	marks: MeasureMarks[],
	jumps: Jumps,
): Pick<BarInfo, "before" | "after" | "enter" | "trail"> {
	const cells = marks.flatMap((m) => m.cells);
	const named = cells.some((c) => c.kind === "jump");
	const sound = marks.find((m) => m.soundJump !== null);
	const jump = named ? null : jumpText(sound?.soundJump ?? null, jumps);
	const enters = sound?.soundJumpEnters === true;
	const text = (keep: (c: MeasureMarks["cells"][number]) => boolean) =>
		once(cells.filter(keep).map((c) => c.text));
	const with_ = (texts: string[], own: boolean) => [
		...texts,
		...(jump !== null && own ? [jump] : []),
	];
	// The <sound> is what plays: when it enters, the jump its words name enters with it,
	// wherever in the bar they were drawn.
	const entering = (c: MeasureMarks["cells"][number]) =>
		c.enter === true || (enters && c.kind === "jump");
	return {
		before: text((c) => c.before && !entering(c)),
		after: with_(
			text((c) => !c.before && !entering(c)),
			!enters,
		),
		enter: with_(text(entering), enters),
		trail: [],
	};
}

/**
 * The cells a bar is entered with, written where barmark plays them so: a
 * bar in an ending keeps them, leading its ending's bar line; any other
 * hands them to the bar before, for a bar line of their own after it.
 */
function placeEntering(bars: BarInfo[]): void {
	bars.forEach((bar, i) => {
		const prev = bars[i - 1];
		if (bar.enter.length === 0 || bar.ending !== null || !prev) return;
		prev.trail = bar.enter;
		bar.enter = [];
	});
}

type Context = { losses: Losses; jumps: Jumps };

/** The heading and rehearsal mark; a second heading is kept as a text line, a second mark is a loss. */
function namesOf(marks: MeasureMarks[], measure: string, c: Context) {
	const [heading = null, ...more] = once(marks.flatMap((m) => m.headings));
	const [rehearsal = null, ...others] = once(marks.flatMap((m) => m.rehearsals));
	if (others.length > 0)
		c.losses.add("rehearsals", "a second rehearsal mark on a bar left out", undefined, measure);
	return { heading, rehearsal, extra: more };
}

function barInfo(
	i: number,
	measures: (ReadMeasure | undefined)[],
	marks: MeasureMarks[],
	meter: Meter,
	c: Context,
): Omit<BarInfo, keyof Repeats | "directives"> {
	const read = measures.find((m) => m !== undefined) as ReadMeasure;
	const own = read.oneBar ?? meter;
	const { heading, rehearsal, extra } = namesOf(marks, read.number, c);
	// The export writes text lines and the heading in the top part alone (before 2026-12-02,
	// text lines in every part); other programs may write a line in each part.
	// Known limit: the same text before and after a heading collapses to the one before.
	const leadLines = shared(marks.map((m) => m.leadLines));
	const lead = new Set(leadLines);
	const words = marks.flatMap((m) => m.words.map((w) => ({ text: w.text, at: beatOf(w.at, own) })));
	return {
		index: i,
		measure: read.number,
		meter: read.oneBar,
		heading,
		rehearsal,
		textLines: shared([extra, ...marks.map((m) => m.textLines)]).filter((t) => !lead.has(t)),
		leadLines,
		footLines: shared(marks.map((m) => m.footLines)),
		words: once(words, (w) => `${w.at}|${w.text}`),
		question: marks.some((m) => m.question),
		...cellsOf(marks, c.jumps),
	};
}

/** A bar as played order writes it: no repeats, endings or jumps; a fermata stays. */
const flattened = (bar: BarInfo, directives: string | null): BarInfo => ({
	...bar,
	directives,
	opens: false,
	closes: null,
	ending: null,
	before: [],
	after: bar.after.filter((t) => t === "..."),
	enter: [],
	trail: [],
	textLines: [...bar.textLines],
	leadLines: [...bar.leadLines],
	footLines: [...bar.footLines],
	words: bar.words.map((w) => ({ ...w })),
});

/** The bars without the direction cells barmark can't place, each a loss. */
function withoutCells(bars: BarInfo[], dropped: DirectionCell[], losses: Losses): BarInfo[] {
	for (const c of dropped) {
		const bar = bars[c.bar] as BarInfo;
		const side = bar[c.side];
		side.splice(side.indexOf(c.text), 1);
		// A trailing cell is the next measure's mark, written after this bar's line.
		const from = c.side === "trail" ? (bars[c.bar + 1] ?? bar) : bar;
		losses.add(
			`direction ${c.text}`,
			`a ${c.text} barmark can't place left out`,
			undefined,
			from.measure,
		);
	}
	return bars;
}

/** A bare root ("A", "Bb"): a common section label, chord-like only beside fuller chord symbols. */
const BARE_ROOT = /^[A-G][#b♯♭]?$/;

/**
 * The measures whose words are chord symbols in all but name (older
 * Sibelius and Finale export them as `<words>`). A bare root counts only
 * when some word on another bar is a fuller chord symbol.
 */
function chordWordMeasures(bars: BarInfo[]): string[] {
	const chordy = (text: string) => parseChord(text).ok;
	const full = bars.some((b) => b.words.some((w) => chordy(w.text) && !BARE_ROOT.test(w.text)));
	return bars
		.filter((b) => b.words.some((w) => chordy(w.text) && (full || !BARE_ROOT.test(w.text))))
		.map((b) => b.measure);
}

/** One warning for chord-like words: they stay words, which is where the program put them. */
function chordWords(measures: string[], losses: Losses): void {
	const [first] = measures;
	if (first === undefined) return;
	losses.note({
		severity: "warning",
		message: `text that looks like chord symbols in ${measuresText(measures)}; the program exported them as text`,
		measure: first,
		measures,
	});
}

/**
 * A part's marks without its words and text lines: a part `--part` didn't
 * choose. barmark's own top part keeps its text lines, which are the
 * score's: the export writes the description in the top part alone.
 */
const wordless = (m: MeasureMarks, score: boolean): MeasureMarks => ({
	...m,
	words: [],
	...(score ? {} : { textLines: [], leadLines: [], footLines: [] }),
});

/**
 * The score's structure bar by bar, in written order, or in played order
 * when the repeats can't be held; words and text lines from the parts in
 * `words` alone, when given.
 */
export function readStructure(score: ReadScore, losses: Losses, words?: Set<ReadPart>): Structure {
	const parts = score.parts.map((p) => p.measures);
	const count = parts.reduce((n, p) => Math.max(n, p.length), 0);
	const at = (i: number) => parts.map((p) => p[i]);
	const own = score.software?.startsWith("@barmark/musicxml") ?? false;
	const marks = Array.from({ length: count }, (_, i) =>
		score.parts.flatMap((p, k) => {
			const m = p.measures[i];
			if (!m) return [];
			const read = readMarks(m, p.name, losses, own, k === 0);
			return [words && !words.has(p) ? wordless(read, own && k === 0) : read];
		}),
	);
	const all = marks.flat().flatMap((m) => m.cells);
	const c: Context = {
		losses,
		jumps: {
			toCoda: all.some((x) => x.kind === "to coda"),
			fine: all.some((x) => x.kind === "fine"),
		},
	};
	const states = statesOf(marks.map((m, i) => settingsOf(at(i), m)));
	const repeats = repeatsOf(parts, count);
	const written = Array.from({ length: count }, (_, i) => i);
	const lines = directiveLines(states, written);
	const bars = written.map(
		(i): BarInfo => ({
			...barInfo(i, at(i), marks[i] ?? [], states[i]?.time ?? { n: 4, d: 4 }, c),
			directives: lines[i] ?? null,
			...(repeats[i] as Repeats),
		}),
	);
	placeEntering(bars);
	const chordy = own ? [] : chordWordMeasures(bars);
	chordWords(chordy, losses);
	const placed = placeStructure(bars.map((b) => ({ ...b, heading: b.heading !== null })));
	const measures = scoreMeasures(parts, count);
	if (placed.holds)
		return {
			bars: markUnplayed(withoutCells(bars, placed.dropped, losses), measures),
			writtenOut: false,
			plays: playCounts(measures) ?? undefined,
			chordWords: chordy,
		};
	// A play order too long to write out falls back to each bar once, as written.
	const order = playedOrder(measures, losses) ?? written;
	if (order !== written) losses.note({ severity: "warning", message: WRITTEN_OUT });
	const played = directiveLines(states, order);
	const out = order.map((i, k) => flattened(bars[i] as BarInfo, played[k] ?? null));
	renamed(bars, order, out);
	hangUnplayed(bars, order, out);
	return { bars: out, writtenOut: true, chordWords: chordy };
}

/**
 * The score's measures as play reads them: the first longest part's, each
 * with the marks of every part's measure there. The chart takes a segno, a
 * coda or a jump from whichever part carries it, so its play order does too.
 */
function scoreMeasures(parts: ReadMeasure[][], count: number): ReadMeasure[] {
	const longest = parts.find((p) => p.length === count) ?? [];
	if (parts.length < 2) return longest;
	return longest.map((m, i) => ({ ...m, marks: parts.flatMap((p) => p[i]?.marks ?? []) }));
}

/**
 * The bars the file's own play order never reaches, marked; every bar when
 * that order runs past barmark's own cap, since which it reaches is unknown.
 */
function markUnplayed(bars: BarInfo[], measures: ReadMeasure[]): BarInfo[] {
	const reached = reachedBars(measures);
	for (const b of bars) if (!reached?.has(b.index)) b.needNotPlay = true;
	return bars;
}

/**
 * A jump into the middle of another section, in played order: the bar it
 * lands on takes the heading written over it, which only the section's
 * first bar carries. The unnamed section before the first heading can't be
 * named again (grammar 3), so its bars stay under the heading before them.
 */
function renamed(bars: BarInfo[], order: number[], out: BarInfo[]): void {
	const sections: (string | null)[] = [];
	for (const b of bars) sections.push(b.heading ?? sections.at(-1) ?? null);
	let current: string | null = null;
	out.forEach((bar, k) => {
		const i = order[k] as number;
		const section = sections[i] ?? null;
		if (bar.heading === null && k > 0 && order[k - 1] !== i - 1 && section !== current)
			bar.heading = section;
		current = bar.heading ?? current;
	});
}

/**
 * The text lines of the bars the played order never reaches, kept: after
 * the first play of the reached bar written last before each, in written
 * order, or before the first bar when none is.
 */
function hangUnplayed(bars: BarInfo[], order: number[], out: BarInfo[]): void {
	const firstPlay = new Map<number, number>();
	order.forEach((i, k) => {
		if (!firstPlay.has(i)) firstPlay.set(i, k);
	});
	let anchor: BarInfo | undefined;
	const lead: string[] = [];
	for (const b of bars) {
		const k = firstPlay.get(b.index);
		if (k !== undefined) anchor = out[k];
		else pushAll(anchor?.footLines ?? lead, b.leadLines, b.textLines, b.footLines);
	}
	const first = out[0];
	if (first) first.textLines = [...lead, ...first.textLines];
}
