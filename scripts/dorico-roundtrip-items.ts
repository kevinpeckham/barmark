/**
 * What each category of scripts/dorico-roundtrip-compare.ts holds, as
 * items to match: per played bar (chords, lines, parts, key, meter, tempo,
 * feel, lyrics, words), per section, per structural mark (endings, jumps,
 * fermatas and repeats, each at the bar it acts on) and per text. Items of
 * a bar are keyed by that bar's place in the alignment
 * (dorico-roundtrip-align.ts), so both charts' items of one bar meet.
 */
import {
	type ChartParse,
	type Direction,
	type Line,
	parseChart,
	parseChord,
	parseNoteSet,
} from "barmark";
import { played, texts } from "../packages/musicxml/tests/import/played.js";

type Row = ReturnType<typeof played>[number];
type Timeline = string[];

/** Where an item is: a bar in the written chart's numbering, or a bar only the returned chart plays. */
export type Place = { bar: number | null; back?: number };

/** One comparable thing: matched by `key`, equal by `text`, the same by `meaning`, shown as `show`. */
export type Item = Place & {
	key: string;
	text: string;
	meaning?: string;
	show?: string;
	/** On a returned part's bar: it plays the first part's chords. */
	echo?: boolean;
};

/** A chart as compared: its parse, its played rows, each played bar's alignment key and place. */
export type Chart = {
	text: string;
	parse: ChartParse;
	rows: Row[];
	keys: string[];
	places: Place[];
};

// --- chord meaning ---

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const ALTER: Record<string, number> = { "#": 1, b: -1, x: 2 };

/** A note name's pitch class: `F#` 6, `Eb` 3. */
const pitchClass = (name: string): number =>
	(([...name.slice(1)].reduce((pc, c) => pc + (ALTER[c] ?? 0), STEP[name[0] ?? "C"] ?? 0) % 12) +
		12) %
	12;

const pcs = (pitches: string[]) =>
	[...new Set(pitches.map(pitchClass))].sort((a, b) => a - b).join(",");

/** A note with its octave as a MIDI number: `C4` 60. */
const midi = (p: string) => {
	const m = /^(.*?)(-?\d+)$/.exec(p);
	return m ? pitchClass(m[1] ?? "C") + 12 * (Number(m[2]) + 1) : Number.NaN;
};

const PREFIX = /^(?:(?:eighth|sixteenth|accent|hit) )+/;

const chordPart = (chord: string) => {
	const c = chord ? parseChord(chord) : null;
	return c?.ok ? `${pcs(c.value.pitches)}/${pitchClass(c.value.bass)}` : chord;
};

const notePart = (notes: string) => {
	const n = notes ? parseNoteSet(notes) : null;
	if (!n?.ok) return notes;
	return `{${n.value.pitches
		.map(midi)
		.sort((a, b) => a - b)
		.join(",")}}`;
};

/** What a timeline name means: a chord's pitch classes over its bass, a note set's pitches, else the name. */
function chordMeaning(name: string): string {
	const prefix = PREFIX.exec(name)?.[0] ?? "";
	const rest = name.slice(prefix.length);
	const brace = rest.includes("{") ? rest.indexOf("{") : rest.length;
	return prefix + chordPart(rest.slice(0, brace)) + notePart(rest.slice(brace));
}

const names = (t: Timeline) => t.map((e) => e.slice(e.indexOf(":") + 1));
/** A timeline by meaning: each attack's place and its chord's meaning. */
export const meaningOf = (t: Timeline | undefined) =>
	(t ?? [])
		.map((e) => `${e.slice(0, e.indexOf(":"))}:${chordMeaning(e.slice(e.indexOf(":") + 1))}`)
		.join(" ");
const showOf = (t: Timeline) => names(t).join(" ");

const timelineItem = (key: string, place: Place, t: Timeline, label = ""): Item => ({
	key,
	...place,
	text: t.join(" "),
	meaning: meaningOf(t),
	show: label + showOf(t),
});

// --- a chart's rows ---

const ROW = {
	meter: 0,
	key: 1,
	tempo: 2,
	feel: 3,
	rehearsal: 5,
	words: 6,
	slots: 7,
	lines: 8,
	parts: 9,
};
const at = <T>(row: Row, i: number) => row[i] as T;
type PartRow = [Timeline, Timeline[] | undefined] | null;

/** A chart's parse and played rows, before alignment. */
export const readChart = (text: string) => ({ text, parse: parseChart(text), rows: played(text) });

/** Each played bar's key for the alignment: what its first part's chords mean. */
export const barKeys = (c: { rows: Row[] }) =>
	c.rows.map((row) => meaningOf(at<Timeline>(row, ROW.slots)));

/** Each played bar's written number: the alignment's tie-breaker among identical bars. */
export const writtenKeys = (c: { parse: ChartParse }) => c.parse.bars.map((b) => String(b.written));

/** Each played bar as it sounds, chords by meaning, with its gradual tempo change: the headline's yardstick. */
export const soundingRows = (c: Chart) =>
	c.rows.map((row, i) =>
		JSON.stringify([
			row.slice(0, ROW.slots),
			meaningOf(at<Timeline>(row, ROW.slots)),
			(at<Timeline[] | undefined>(row, ROW.lines) ?? []).map(meaningOf),
			(at<PartRow[] | undefined>(row, ROW.parts) ?? []).map(
				(p) => p && [meaningOf(p[0]), (p[1] ?? []).map(meaningOf)],
			),
			c.parse.bars[i]?.tempoChange ?? null,
		]),
	);

/** A place as words: `bar 5`, or `back bar 7` for a bar only the returned chart plays. */
export const placeText = (p: Place) => (p.bar === null ? `back bar ${p.back}` : `bar ${p.bar}`);

// --- per bar ---

export const barItems = (c: Chart): Item[] =>
	c.rows.map((row, i) => ({
		key: c.keys[i] ?? "",
		...(c.places[i] ?? { bar: null }),
		text: "bar",
		show: showOf(at<Timeline>(row, ROW.slots)),
	}));

export const chordItems = (c: Chart): Item[] =>
	c.rows.map((row, i) =>
		timelineItem(c.keys[i] ?? "", c.places[i] ?? { bar: null }, at<Timeline>(row, ROW.slots)),
	);

const partLabel = (c: Chart, j: number) => {
	const p = c.parse.parts[j];
	return p?.label ?? p?.name ?? `part ${j + 1}`;
};

/** The lines a played bar holds: a single part's (`lines`) or every part's, each with its label. */
function barLines(c: Chart, i: number): [string, Timeline][] {
	const row = c.rows[i] as Row;
	const bar = c.parse.bars[i];
	const single = (at<Timeline[] | undefined>(row, ROW.lines) ?? []).map(
		(t, j): [string, Timeline] => [bar?.lines?.[j]?.name || `line ${j + 1}`, t],
	);
	const parts = (at<PartRow[] | undefined>(row, ROW.parts) ?? []).flatMap((p, k) =>
		(p?.[1] ?? []).map((t, j): [string, Timeline] => {
			const name = bar?.parts?.[k]?.lines?.[j]?.name;
			return [name ? `${partLabel(c, k)}.${name}` : partLabel(c, k), t];
		}),
	);
	return [...single, ...parts];
}

export const lineItems = (c: Chart): Item[] =>
	c.rows.flatMap((_, i) =>
		barLines(c, i).map(([name, t]) =>
			timelineItem(`${c.keys[i]}|${name}`, c.places[i] ?? { bar: null }, t, `${name}: `),
		),
	);

const partName = (p: { name: string; label?: string }) =>
	p.label ? `${p.label} = ${p.name}` : p.name;

/** The declared parts, then every later part's chords in each bar; labels are the written chart's. */
export function partItems(c: Chart, labelOf: (j: number) => string): Item[] {
	const declared = c.parse.parts.map((p, j) => ({
		key: `p${j}`,
		bar: null,
		text: partName(p),
	}));
	const bars = c.rows.flatMap((row, i) => {
		const parts = at<PartRow[] | undefined>(row, ROW.parts) ?? [];
		const first = parts[0]?.[0]?.join(" ");
		const place = c.places[i] ?? { bar: null };
		return parts.slice(1).map((p, k): Item => {
			const label = `${labelOf(k + 1)}: `;
			const key = `${c.keys[i]}|${k + 1}`;
			if (!p) return { key, ...place, text: "tacet", show: `${label}tacet` };
			return { ...timelineItem(key, place, p[0], label), echo: p[0].join(" ") === first };
		});
	});
	return [...declared, ...bars];
}

/** Where a per-bar value changes, as items keyed by that bar. */
export function changeItems(c: Chart, value: (i: number) => string): Item[] {
	return c.rows.flatMap((_, i) =>
		i === 0 || value(i) !== value(i - 1)
			? [{ key: c.keys[i] ?? "", ...(c.places[i] ?? { bar: null }), text: value(i) }]
			: [],
	);
}

const MODES: Record<string, string> = { major: "", minor: "m" };
const row = (c: Chart, i: number) => c.rows[i] as Row;

export const keyText = (c: Chart) => (i: number) => {
	const k = at<{ tonic: string; mode: string } | null>(row(c, i), ROW.key);
	return k ? `${k.tonic}${MODES[k.mode] ?? ` ${k.mode}`}` : "none";
};
export const meterText = (c: Chart) => (i: number) => {
	const m = at<{ n: number; d: number }>(row(c, i), ROW.meter);
	return `${m.n}/${m.d}`;
};
export const feelText = (c: Chart) => (i: number) => at<string>(row(c, i), ROW.feel);

/** The tempo, and a gradual change the bar is in: `120 rit. to 60`. */
export const tempoText = (c: Chart) => (i: number) => {
	const tempo = String(at<number | null>(row(c, i), ROW.tempo) ?? "none");
	const change = c.parse.bars[i]?.tempoChange;
	if (!change) return tempo;
	return `${tempo} ${change.kind}.${change.to === null ? "" : ` to ${change.to}`}`;
};

type Lyrics = NonNullable<ChartParse["bars"][number]["lyrics"]>[number];
const syllables = (l: Lyrics) =>
	l.syllables
		.map(({ syllable: s }) =>
			s.kind === "held" ? "_" : `${s.parts.join("~")}${s.continues ? "-" : ""}`,
		)
		.join(" ");

export const lyricItems = (c: Chart): Item[] =>
	c.parse.bars.flatMap((b, i) =>
		(b.lyrics ?? [])
			.filter((l) => l.syllables.length > 0)
			.map((l) => ({
				key: `${c.keys[i]}|${l.verse}`,
				...(c.places[i] ?? { bar: null }),
				text: `${l.verse}: ${syllables(l)}`,
			})),
	);

// --- sections ---

/** Section occurrences, matched by the bar they start on (so one heading lost is one difference). */
export const sectionItems = (c: Chart): Item[] =>
	c.parse.sections.map((s, i) => {
		const at = s.firstBar === null ? null : s.firstBar - 1;
		return {
			key: at === null ? `none${i}` : (c.keys[at] ?? `none${i}`),
			...(at === null ? { bar: null } : (c.places[at] ?? { bar: null })),
			text: `${s.name.replace(/\s+/g, " ")}${s.replayOf === null ? "" : " (replay)"}`,
		};
	});

// --- structure, by place ---

const DIRECTION: Record<string, string> = {
	segno: "Segno",
	coda: "Coda",
	"to coda": "To Coda",
	fine: "Fine",
};
/** Marks that act at the start of the bar after them; every other mark acts at the end of the bar before it. */
const BEFORE = new Set(["segno", "coda"]);

function directionName(d: Direction): string {
	if (d.kind !== "jump") return DIRECTION[d.kind] ?? d.kind;
	const from = d.to === "start" ? "D.C." : "D.S.";
	return d.al ? `${from} al ${d.al === "fine" ? "Fine" : "Coda"}` : from;
}

/** A repeat by how many times it plays: `|: … :| x3` and `| … | x3` alike. */
const repeatText = (r: number | "open" | null) =>
	`repeat x${r === null ? 2 : r === "open" ? " ..." : r}`;

type BarsLine = Extract<Line, { kind: "bars" }>;
/** A structural mark and the written bar it acts on: at its start (`after` false) or its end; `sign` for Segno and Coda. */
type Mark = { token: string; written: number; after: boolean; sign?: true };

const isBar = (cell: BarsLine["cells"][number]) => cell.kind === "slots" || cell.kind === "simile";

/** A fermata or direction cell's mark, `bars` bar cells into a line that starts at written bar `first`. */
function cellMark(cell: BarsLine["cells"][number], first: number, bars: number): Mark[] {
	if (cell.kind === "fermata")
		return [{ token: "fermata", written: first + bars - 1, after: true }];
	if (cell.kind !== "direction") return [];
	const token = directionName(cell.direction);
	if (BEFORE.has(cell.direction.kind))
		return [{ token, written: first + bars, after: false, sign: true }];
	return [{ token, written: first + bars - 1, after: true }];
}

/** One bar line's marks, in order: its ending, its directions and fermatas, its repeat. */
function lineMarks(l: BarsLine): Mark[] {
	const first = l.firstWritten ?? 0;
	let bars = 0;
	const cells: Mark[] = [];
	for (const cell of l.cells) {
		if (isBar(cell)) bars++;
		else cells.push(...cellMark(cell, first, bars));
	}
	const closes = l.closes || l.repeat !== null;
	return [
		...(l.ending ? [{ token: `|${l.ending.join(",")}`, written: first, after: false }] : []),
		...cells,
		...(closes ? [{ token: repeatText(l.repeat), written: first + bars - 1, after: true }] : []),
	];
}

/** Lines that carry the written structure once: the first part's (or a tutti) bare line. */
function structureLines(p: ChartParse): BarsLine[] {
	const first = p.parts[0]?.label ?? p.parts[0]?.name;
	return p.lines.filter(
		(l): l is BarsLine =>
			l.kind === "bars" && l.lineName === undefined && (l.part === undefined || l.part === first),
	);
}

/** A mark as an item: matched by its name and count, equal when it acts on the same aligned bar. */
/** Where a mark acts, as a key and as words: after the last played bar is "at the end", whatever bars before it went. */
function markPlace(c: Chart, m: Mark, i: number | undefined): [string, string] {
	const side = m.after ? "after" : "before";
	if (i === undefined) return [`w${m.written}`, ""];
	if (m.after && i === c.rows.length - 1) return ["end", " at the end"];
	return [`${side}@${c.keys[i]}`, ` ${side} ${placeText(c.places[i] ?? { bar: null })}`];
}

function markItem(c: Chart, m: Mark, n: number, playedOf: Map<number, number>): Item {
	const i = playedOf.get(m.written);
	const [key, where] = markPlace(c, m, i);
	return {
		key: `${m.token}#${n}`,
		...(i === undefined ? { bar: null } : (c.places[i] ?? { bar: null })),
		text: `${m.token}@${key}`,
		show: `${m.token}${where}`,
	};
}

/** Each written bar's first and last pass, as played indices. */
function passes(c: Chart): { first: Map<number, number>; last: Map<number, number> } {
	const first = new Map<number, number>();
	const last = new Map<number, number>();
	c.parse.bars.forEach((b, i) => {
		if (!first.has(b.written)) first.set(b.written, i);
		last.set(b.written, i);
	});
	return { first, last };
}

export function structureItems(c: Chart): Item[] {
	const { first, last } = passes(c);
	const seen = new Map<string, number>();
	const sections = c.parse.lines.flatMap((l): Mark[] =>
		l.kind === "section" && l.repeat !== null
			? [{ token: `## ${l.name} ${repeatText(l.repeat)}`, written: -1, after: false }]
			: [],
	);
	return [...structureLines(c.parse).flatMap(lineMarks), ...sections].map((m) => {
		const n = (seen.get(m.token) ?? 0) + 1;
		seen.set(m.token, n);
		// A sign marks where a jump lands: the bar's last pass. Every other mark acts on its first.
		return markItem(c, m, n, m.sign ? last : first);
	});
}

// --- text ---

/** A multiset as items: the nth copy of a token is keyed by its count, so only lost and added remain. */
function multiset(tokens: string[], prefix: string): Item[] {
	const seen = new Map<string, number>();
	return tokens.map((t) => {
		const n = (seen.get(t) ?? 0) + 1;
		seen.set(t, n);
		return { key: `${prefix}${t}#${n}`, bar: null, text: t };
	});
}

function markItems(c: Chart): Item[] {
	return c.rows.flatMap((r, i): Item[] => {
		const place = c.places[i] ?? { bar: null };
		const rehearsal = at<string | null>(r, ROW.rehearsal);
		const words = at<{ text: string }[] | null>(r, ROW.words);
		return [
			...(rehearsal ? [{ key: `r${c.keys[i]}`, ...place, text: `@${rehearsal}` }] : []),
			...(words?.length
				? [{ key: `w${c.keys[i]}`, ...place, text: words.map((x) => `"${x.text}"`).join(" ") }]
				: []),
		];
	});
}

export function textItems(c: Chart): Item[] {
	const credits = Object.entries(c.parse.credits).flatMap(([role, list]) =>
		list.map((t, i) => ({ key: `${role}${i}`, bar: null, text: `${role}: ${t}` })),
	);
	return [
		...(c.parse.title === null ? [] : [{ key: "title", bar: null, text: `# ${c.parse.title}` }]),
		...credits,
		...markItems(c),
		...multiset(
			texts(c.text).map((t) => t.text),
			"line|",
		),
	];
}

export { partLabel };
