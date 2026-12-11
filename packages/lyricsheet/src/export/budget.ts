/**
 * The export's work budget: what the body will write, counted from the
 * plan before any of it is written, so a short chart whose replays or
 * stacked verses would write each of its bars millions of times is refused
 * without writing them. A sheet writes every section occurrence in full,
 * pass by pass and verse by verse (ChordPro has no repeat and no
 * stacking), so its length is the chart's played bars times what each
 * bar writes, which the chart's own length does not bound.
 */
import { beatsOf, type PlayedBar, type PlayedLyrics, type SimpleSlot } from "barmark";
import { changeLines } from "./changes.js";
import { Losses } from "./losses.js";
import type { Layout, Occurrence, Run } from "./plan.js";

/**
 * The most an export writes, over every occurrence, in units close to the
 * characters written. Each occurrence counts its own lines (`OCCURRENCE`)
 * and its heading's length; each bar it writes one, one for each cell of
 * its own meter, each slot or group member one and its name's length (a
 * note set three for each note), each word and its rehearsal mark one and
 * its length, and each syllable sung there one and its length; each
 * written line it enters one, the key, time, tempo and feel lines written
 * before it (as `changeLines` writes them), and the text lines around its
 * run of bar lines when it comes into that run (as `lineLines` writes
 * them). Every bar counts, its first writing too, as the MIDI export's
 * budget counts every note. `examples/` charge at most 1,971, the
 * lyricsheet fixtures 1,060, the longest chart in the repository
 * (`packages/engraver/tests/fixtures/long.chart.md`) 4,938, and a
 * 1,000-bar chart of four chords a bar, every chord sung, 27,299: a
 * 10,000-bar one about 270,000.
 *
 * Measured 2026-12-11 (Bun 1.4.5, this VM), each kind sized to just
 * under the limit: the costliest found is 1,000 distinct chords sung in
 * one bar then copied by 291 `%` bars, with diagrams: 0.7 to 0.8 s and
 * 130 to 175 MB over three runs (2.6 MB written). Also tried: one sung
 * bar of 2,000 chords replayed 492 times with diagrams 0.72 s, 97 MB;
 * three verses stacked on one bar replayed 9,999 times 0.66 s, 166 MB; 283 verses
 * stacked on a 1,000-bar section 0.53 s; 89 verses stacked on 700
 * one-bar lines with a key change before each 0.58 s; 32/4 grid bars
 * replayed 0.51 s; long voiced gap chords replayed with diagrams 0.57 s.
 * A refusal costs the parse and at most the limit's count: 32,000 verses
 * on 10,000 bars (669 KB) 0.43 s in the export.
 *
 * Past 500 KB of chart the limit is four times the chart's length
 * (`limitFor`), so what a chart can ask for grows with what it is: a 1 MB
 * chart padded with text lines to raise its limit, then the costliest kind
 * above sized to it, 0.94 s and 210 MB; 5 MB, 3.7 s and 322 MB. A
 * legitimate long chart costs more for its length than that: 140,000
 * distinct chord names in 3,500 bars (2.7 MB) with diagrams, 16 s and
 * 860 MB (17 s and 915 MB before this budget), most of it the parse and
 * the define block.
 */
export const MAX_WRITTEN = 2_000_000;

/**
 * How many units a chart may write for each character of its own: a
 * chart written once charges about one to three times its length (140,000
 * distinct chord names in 3,500 bars, 2.7 MB, charge 2.7 million; 32,000
 * verses stacked on two bars, 970 KB, 2.4 million), so a long chart that
 * writes each bar once or a few times is never refused for its length.
 * What the limit stops is a chart that asks for more than this many times
 * its own length, which only replays and stacked verses do.
 */
const WRITTEN_PER_CHAR = 4;

/** The limit for a chart: `MAX_WRITTEN`, or four times its length when that is more. */
export const limitFor = (chart: string) => Math.max(MAX_WRITTEN, WRITTEN_PER_CHAR * chart.length);

/**
 * An occurrence's own lines, its name aside: the blank line before it,
 * `{start_of_chorus: label=""}` or a grid's start with its shape, and
 * `{end_of_chorus}`: about 44.
 */
const OCCURRENCE = 44;

/** A text's charge: one, and its length. */
const textCost = (text: string) => 1 + text.length;

/** A slot as written: a chord's name (as the chart spells it), a note set's notes (three letters each at most). */
function slotCost(slot: SimpleSlot): number {
	if (slot.kind !== "chord") return 1;
	const { chord } = slot;
	return chord.kind === "notes" ? 1 + 3 * chord.pitches.length : 1 + chord.source.length;
}

function lyricsCost(rows: readonly PlayedLyrics[] | undefined): number {
	let n = 0;
	for (const l of rows ?? [])
		for (const s of l.syllables)
			n += s.syllable.kind === "sung" ? 1 + s.syllable.parts.join("").length : 1;
	return n;
}

/** What one bar writes, its words aside: the bar, its cells (by its own meter, as a grid writes them), its slots, its words and mark. */
function barCost(bar: PlayedBar): number {
	let n = 1 + beatsOf(bar.meter);
	for (const slot of bar.slots)
		if (slot.kind === "group") for (const m of slot.members) n += slotCost(m);
		else n += slotCost(slot);
	for (const w of bar.words ?? []) n += textCost(w.text);
	return bar.rehearsal === undefined ? n : n + textCost(bar.rehearsal);
}

/** The text lines around a run of bar lines: written each time an occurrence comes into the run. */
function runCost(run: Run | undefined): number {
	let n = 0;
	for (const t of run?.before ?? []) n += textCost(t);
	for (const t of run?.after ?? []) n += textCost(t);
	return n;
}

/** What a written line writes before its bars: the key, time, tempo and feel changes, as `changeLines` writes them. */
function changeCost(prev: PlayedBar | undefined, bar: PlayedBar, first: PlayedBar): number {
	let n = 0;
	for (const line of changeLines(prev, bar, first, { lines: [], losses: new Losses() }))
		n += textCost(line);
	return n;
}

/** Where the count stands: its total, and the last bar counted (the bar played before the next). */
type Count = { n: number; prev: PlayedBar | undefined; layout: Layout; first: PlayedBar };

/**
 * One occurrence, counted until the count passes `limit`. A written line
 * starts where `byLine` starts one (a new line, or play going back), and
 * its run's text is charged when the run changes, as `lineLines` writes it.
 */
function countOccurrence(o: Occurrence, c: Count, limit: number): void {
	c.n += OCCURRENCE + (o.name?.length ?? 0);
	let before: PlayedBar | undefined;
	for (let at = 0; at < o.bars.length && c.n <= limit; at++) {
		const bar = o.bars[at] as PlayedBar;
		c.n += barCost(bar) + lyricsCost(o.sings ? o.sings.get(at) : bar.lyrics);
		if (startsLine(before, bar)) c.n += lineCost(before, bar, c);
		before = bar;
		c.prev = bar;
	}
}

/** Whether `byLine` starts a written line at `bar`: the first bar, a new line, or play going back. */
const startsLine = (before: PlayedBar | undefined, bar: PlayedBar) =>
	!before || bar.line !== before.line || bar.written <= before.written;

/** A written line's own lines: the line, the changes before it, and its run's text when the run changes. */
function lineCost(before: PlayedBar | undefined, bar: PlayedBar, c: Count): number {
	const run = c.layout.runs.get(bar.line);
	const fresh = !before || c.layout.runs.get(before.line) !== run;
	return 1 + changeCost(c.prev, bar, c.first) + (fresh ? runCost(run) : 0);
}

/**
 * What the body would write, in the budget's units, counted only until it
 * passes `limit`: the count's own time is at most the limit's, and a
 * chart that writes too much is never counted to the end.
 */
export function workOf(plan: Occurrence[], layout: Layout, limit = MAX_WRITTEN): number {
	const first = plan[0]?.bars[0];
	if (!first) return 0;
	const c: Count = { n: 0, prev: undefined, layout, first };
	for (const o of plan) {
		if (c.n > limit) break;
		countOccurrence(o, c, limit);
	}
	return c.n;
}
