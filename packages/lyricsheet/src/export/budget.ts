/**
 * The export's work budget: an upper bound on the characters the sheet
 * writes, counted from the plan before any of the body is written, so a
 * short chart whose replays or stacked verses would write each of its bars
 * millions of times is refused without writing them. A sheet writes every
 * section occurrence in full, pass by pass and verse by verse (ChordPro
 * has no repeat and no stacking), so its length is the chart's played bars
 * times what each bar writes, which the chart's own length does not bound.
 *
 * The count is never less than the sheet's length (`budget-bound.test.ts`
 * holds it over the fixtures, the examples and seeded charts): each thing
 * the writer writes is charged at its written length, or at a fixed bound
 * above it, with its newline. A text is charged its length and one more
 * for each backslash, which `unescapable` may follow with a word joiner;
 * a label twice, which `labelValue` may escape.
 */
import {
	beatsOf,
	type ChordRecord,
	type PlayedBar,
	type PlayedLyrics,
	type SimpleSlot,
} from "barmark";
import { changeLines } from "./changes.js";
import { Losses } from "./losses.js";
import type { Layout, Occurrence, Run } from "./plan.js";
import { spelled } from "./spell.js";

/**
 * The characters a sheet may write beyond its chart's own length
 * (`limitFor`). Measured 2026-12-11 on the development VM (Bun 1.4.5):
 * the costliest chart found just under the limit (verses stacked over
 * one-bar lines that only hold, each line of each verse charged 3 and
 * writing nothing) took 1.1 s in `exportLyricsheet` at 17 KB, and 1.6 s
 * and 3.3 s padded to 1 MB and 5 MB, about half a microsecond for each
 * character of the limit; every chart found took at most 170 MB peak for
 * the whole process (FINDINGS, "A lyric sheet writes every replay…").
 */
export const MAX_WRITTEN = 2_000_000;

/**
 * The limit for a chart: 2,000,000 characters and the chart's own length,
 * so a long chart that writes about its own length is not refused for
 * being long, and padding a chart buys one character of sheet for each
 * character added.
 */
export const limitFor = (chart: string) => MAX_WRITTEN + chart.length;

function backslashes(text: string): number {
	let n = 0;
	for (let i = text.indexOf("\\"); i >= 0; i = text.indexOf("\\", i + 1)) n++;
	return n;
}

/** A text as written: its length, and a word joiner `unescapable` may add after each backslash. */
const written = (text: string) => text.length + backslashes(text);

/** A line of its own: the text and its newline. */
const lineOf = (text: string) => written(text) + 1;

/** A text line as `{comment: …}`, with its newline. */
const commentOf = (text: string) => written(text) + 12;

/**
 * An occurrence's own lines, its name aside, each with its newline: the
 * blank line before it, `{start_of_chorus: label=""}` and
 * `{end_of_chorus}` (45); a grid's start with `shape="1+NxM+1"` and its
 * end, at most 67.
 */
const OCCURRENCE = { sung: 46, grid: 70 };

/**
 * A written line's own characters: its newline and a space `unhashed` may
 * add; a grid row's too, its signs and count and the spaces between them
 * (`|10000`, `:|`, `x10000`: barmark stops a repeat at 10,000 bars): 20.
 */
const LINE = { sung: 2, grid: 20 };

/** `{comment: repeat ad lib.}` after an open repeat's pass. */
const AD_LIB = 26;

/** A `{define}` line, its name aside: `{define:  base-fret 12 frets x 0 2 2 1 0}` and a newline. */
const DEFINE = 50;

/** Where the count stands. */
type Count = {
	n: number;
	/** The last bar counted: the bar played before the next one. */
	prev: PlayedBar | undefined;
	layout: Layout;
	first: PlayedBar;
	/** With diagrams: each chord name written, for the define block. */
	names: Set<string> | null;
	/** Each chord's spelling, found once. */
	spellings: Map<ChordRecord, string>;
};

function spellingOf(chord: ChordRecord, c: Count): string {
	let name = c.spellings.get(chord);
	if (name === undefined) {
		name = spelled(chord);
		c.spellings.set(chord, name);
	}
	if (c.names && !c.names.has(name)) {
		c.names.add(name);
		c.n += DEFINE + name.length;
	}
	return name;
}

/**
 * A slot as either writer writes it, with a space or a `~`: in a lyric
 * line a chord in brackets (`[C] `), a note set's notes (`[*C E G] `, four
 * for each note at most), `[*N.C.] `, `[*Stop] `, `[*?] `; in a grid the
 * same without the brackets (`C`, `*C,E,G`) and with the `~` that joins it
 * to the others of its beat (`C~D~E~F`): the first of a beat is written in
 * place of the beat's `.`, which the bar has charged with its space, and
 * is charged a `~` it does not write.
 */
function slotCost(slot: SimpleSlot, sung: boolean, c: Count): number {
	if (slot.kind === "hold") return 1;
	if (slot.kind !== "chord") return 8;
	const { chord } = slot;
	const around = sung ? 3 : 1;
	return chord.kind === "notes"
		? 1 + around + 4 * chord.pitches.length
		: around + spellingOf(chord, c).length;
}

/** A bar's syllables: each with a space before it and a hyphen after, its parts joined by spaces. */
function lyricsCost(rows: readonly PlayedLyrics[] | undefined): number {
	let n = 0;
	for (const l of rows ?? [])
		for (const s of l.syllables) {
			n += 1;
			if (s.syllable.kind === "sung") for (const part of s.syllable.parts) n += written(part) + 2;
		}
	return n;
}

/** A bar's slots, each group member on its own. */
function slotsCost(bar: PlayedBar, sung: boolean, c: Count): number {
	let n = 0;
	for (const slot of bar.slots)
		if (slot.kind === "group") for (const m of slot.members) n += slotCost(m, sung, c);
		else n += slotCost(slot, sung, c);
	return n;
}

/**
 * A bar's words (`[*words] `, or in a grid's margin perhaps quoted), its
 * mark (`[*@B] `, or in a grid `@B ` and the row it starts), its fermata
 * and one before the first bar (`[*…] ` or a measure ` | *…`), and the
 * comment after an open repeat's pass.
 */
function marksCost(bar: PlayedBar, layout: Layout): number {
	let n = 0;
	for (const w of bar.words ?? []) n += written(w.text) + 4;
	if (bar.rehearsal !== undefined) n += written(bar.rehearsal) + 5 + LINE.grid;
	if (layout.fermatas.has(bar.index)) n += 6;
	if (bar.index === 1 && layout.fermatas.has(0)) n += 6;
	return layout.openEnds.has(bar.index) ? n + AD_LIB : n;
}

/** What a bar writes in either writer, its words aside: a grid's ` | ` and a cell per beat (`.` and a space). */
const barCost = (bar: PlayedBar, sung: boolean, c: Count) =>
	(sung ? 0 : 3 + 2 * beatsOf(bar.meter)) + slotsCost(bar, sung, c) + marksCost(bar, c.layout);

/** The text lines around a run of bar lines, as comments: written each time an occurrence comes into the run. */
function runCost(run: Run | undefined): number {
	let n = 0;
	for (const t of run?.before ?? []) n += commentOf(t);
	for (const t of run?.after ?? []) n += commentOf(t);
	return n;
}

/** What a written line writes before its bars: the key, time, tempo and feel changes, as `changeLines` writes them. */
function changeCost(prev: PlayedBar | undefined, bar: PlayedBar, first: PlayedBar): number {
	let n = 0;
	for (const line of changeLines(prev, bar, first, { lines: [], losses: new Losses() }))
		n += lineOf(line);
	return n;
}

/** Whether `byLine` starts a written line at `bar`: the first bar, a new line, or play going back. */
const startsLine = (before: PlayedBar | undefined, bar: PlayedBar) =>
	!before || bar.line !== before.line || bar.written <= before.written;

/** A written line's own lines: the line, the changes before it, and its run's text when the run changes. */
function lineCost(before: PlayedBar | undefined, bar: PlayedBar, sung: boolean, c: Count): number {
	const run = c.layout.runs.get(bar.line);
	const fresh = !before || c.layout.runs.get(before.line) !== run;
	return (
		(sung ? LINE.sung : LINE.grid) + changeCost(c.prev, bar, c.first) + (fresh ? runCost(run) : 0)
	);
}

/** An occurrence's own lines: its start with its label, its end, and the text under a replay's heading. */
function occurrenceCost(o: Occurrence, layout: Layout): number {
	const name = o.name ?? "";
	let n = (o.sung ? OCCURRENCE.sung : OCCURRENCE.grid) + 2 * name.length + backslashes(name);
	if (o.heading !== null) for (const t of layout.headings.get(o.heading) ?? []) n += commentOf(t);
	return n;
}

/**
 * One occurrence, counted until the count passes `limit`. A written line
 * starts where `byLine` starts one (a new line, or play going back), and
 * its run's text is charged when the run changes, as `lineLines` writes it.
 */
function countOccurrence(o: Occurrence, c: Count, limit: number): void {
	c.n += occurrenceCost(o, c.layout);
	let before: PlayedBar | undefined;
	for (let at = 0; at < o.bars.length && c.n <= limit; at++) {
		const bar = o.bars[at] as PlayedBar;
		// Read the bar first: a chord name first written adds its define line to `c.n`.
		const cost = barCost(bar, o.sung, c) + lyricsCost(o.sings ? o.sings.get(at) : bar.lyrics);
		c.n += cost;
		if (startsLine(before, bar)) c.n += lineCost(before, bar, o.sung, c);
		before = bar;
		c.prev = bar;
	}
}

/** What is written whatever the body: the header's lines, the text before the first bar, a define block's blank lines. */
function fixedCost(layout: Layout, header: readonly string[], diagrams: boolean): number {
	let n = diagrams ? 2 : 0;
	for (const line of header) n += lineOf(line);
	for (const t of layout.header) n += commentOf(t);
	return n;
}

/**
 * At least the characters the sheet writes (its header lines `header`,
 * already made), counted only until the count passes `limit`: the count's
 * own time is at most the limit's, and a chart that writes too much is
 * never counted to the end.
 */
export function workOf(
	plan: Occurrence[],
	layout: Layout,
	limit = MAX_WRITTEN,
	{ header = [], diagrams = false }: { header?: readonly string[]; diagrams?: boolean } = {},
): number {
	const first = plan[0]?.bars[0];
	if (!first) return 0;
	const c: Count = {
		n: fixedCost(layout, header, diagrams),
		prev: undefined,
		layout,
		first,
		names: diagrams ? new Set() : null,
		spellings: new Map(),
	};
	for (const o of plan) {
		if (c.n > limit) break;
		countOccurrence(o, c, limit);
	}
	return c.n;
}
