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
import type { Layout, Occurrence } from "./plan.js";

/**
 * The most an export writes, over every occurrence. Each bar an
 * occurrence writes counts one, one for each beat (a grid's cell), each
 * slot or group member one and one for each note a note set names, each
 * word and the rehearsal mark one and its length, and each syllable sung
 * there one and its length; each occurrence one and its heading's length,
 * and each written line it enters one and the length of the text lines
 * around that line. Every bar counts, its first writing too (as the MIDI
 * export's budget counts every note): the examples charge at most 1,027,
 * the fixtures at most 410, and a 1,000-bar chart of four chords a bar,
 * every chord sung, 21,256. The parser plays at most 10,000 bars, so a
 * chart that writes each once passes at up to 200 units a bar. Measured
 * 2026-12-11 near the limit (2,003,000), the costliest kinds tried: one
 * sung bar of 2,000 chords replayed 995 times (a 10 KB chart, 8 MB
 * written) 1.07 s and 111 MB with diagrams, 1.03 s without; 333 verses
 * stacked on a 1,000-bar section 0.4 s and 94 MB; one bar with a
 * 1,000-letter word replayed 1,990 times 0.1 s. A refusal costs the parse
 * and at most the limit's count: 32,000 verses on 10,000 bars (669 KB)
 * 0.9 s and 281 MB, nearly all of it the parse.
 */
export const MAX_WRITTEN = 2_000_000;

/** A text's charge: one, and its length. */
const textCost = (text: string) => 1 + text.length;

function slotCost(slot: SimpleSlot): number {
	return slot.kind === "chord" && slot.chord.kind === "notes" ? 1 + slot.chord.pitches.length : 1;
}

function lyricsCost(rows: readonly PlayedLyrics[] | undefined): number {
	let n = 0;
	for (const l of rows ?? [])
		for (const s of l.syllables)
			n += s.syllable.kind === "sung" ? 1 + s.syllable.parts.join("").length : 1;
	return n;
}

/** What one bar writes, its words aside: the bar, its cells, its slots, its words and mark. */
function barCost(bar: PlayedBar): number {
	let n = 1 + beatsOf(bar.time ?? bar.meter);
	for (const slot of bar.slots)
		if (slot.kind === "group") for (const m of slot.members) n += slotCost(m);
		else n += slotCost(slot);
	for (const w of bar.words ?? []) n += textCost(w.text);
	return bar.rehearsal === undefined ? n : n + textCost(bar.rehearsal);
}

/** The text lines written around a written line, which each occurrence entering it writes again. */
function runCost(layout: Layout, line: number): number {
	const run = layout.runs.get(line);
	let n = 1;
	for (const t of [...(run?.before ?? []), ...(run?.after ?? [])]) n += textCost(t);
	return n;
}

/** What one occurrence writes, counted until `left` is spent (then past it, and no further). */
function occurrenceCost(o: Occurrence, layout: Layout, left: number): number {
	let n = 1 + (o.name?.length ?? 0);
	let line: number | null = null;
	for (let at = 0; at < o.bars.length && n <= left; at++) {
		const bar = o.bars[at] as PlayedBar;
		n += barCost(bar) + lyricsCost(o.sings ? o.sings.get(at) : bar.lyrics);
		if (bar.line !== line) n += runCost(layout, bar.line);
		line = bar.line;
	}
	return n;
}

/**
 * What the body would write, in the budget's units, counted only until it
 * passes `limit`: the count's own time is at most the limit's, and a
 * chart that writes too much is never counted to the end.
 */
export function workOf(plan: Occurrence[], layout: Layout, limit = MAX_WRITTEN): number {
	let n = 0;
	for (const o of plan) {
		if (n > limit) break;
		n += occurrenceCost(o, layout, limit - n);
	}
	return n;
}
