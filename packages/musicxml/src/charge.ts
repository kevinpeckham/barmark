/**
 * What a part's measures cost the work budget (`MAX_WRITTEN_OUT`), charged
 * before their lyrics or events are built: what each measure will write,
 * after `@barmark/midi`'s budget (`perform/budget.ts`). The first writing
 * of a bar's own slots is free, so a chart that writes itself once is
 * never refused; a bar written again (a chart in play order, a repeat
 * holding a repeat, a replay) and a bar a `%` copies pay in full, and a
 * hold pays for the notes it sounds again wherever it is.
 */
import { beatsOf, type ChartParse, type PlayedBar, type SimpleSlot, type Syllable } from "barmark";
import { TooMuchWork, type Work } from "./budget.js";
import { memberLengths } from "./events.js";
import { sungBars, versesOf } from "./lyrics.js";
import type { Measure } from "./measures.js";
import { type Frac, meterValues, plus, slotLengths, ZERO } from "./rhythm.js";

/** A text's charge: one, and its length in UTF-16 units as the file writes it. */
const textCost = (length: number) => 1 + length;

/** A syllable as the file writes it (`lyrics.ts`): elided parts joined, one `<text>` each. */
function syllableCost(syllable: Syllable): number {
	if (syllable.kind === "held") return 1;
	let length = syllable.parts.length;
	for (const part of syllable.parts) length += part.length;
	return textCost(length);
}

/** The notes a hold sounds again: the pitches of the note set or voicing sounding before it; none after a chord, a rest or a tacet bar. */
type Held = { pitches: number };

/**
 * The notes a simple slot writes in each of its written values: a note
 * set's or voicing's pitches (a voicing's notes over both staves), what a
 * hold sounds again, or none (a slash or rest, one note a value). A chord
 * writes its symbol once, whose degrees its pitches count (`symbol`).
 */
function notesOf(s: SimpleSlot, held: Held): { notes: number; symbol: number } {
	if (s.kind === "hold") return { notes: held.pitches, symbol: 0 };
	if (s.kind !== "chord") {
		held.pitches = 0;
		return { notes: 0, symbol: 0 };
	}
	const set = s.voicing ?? (s.chord.kind === "notes" ? s.chord : null);
	held.pitches = set ? set.pitches.length : 0;
	return { notes: held.pitches, symbol: set === s.chord ? 0 : s.chord.pitches.length };
}

/** A measure's simple slots, each with its length and where it starts in the bar; none in a tacet bar, which writes one rest. */
function* timedSlots(m: Measure): Generator<{ s: SimpleSlot; start: Frac; length: Frac }> {
	if (m.tacet) return;
	const lengths = slotLengths(m.slots, m.meter);
	let start = ZERO;
	for (const [i, slot] of m.slots.entries()) {
		const length = lengths[i] as Frac;
		const members = slot.kind === "group" ? slot.members : [slot];
		const each = slot.kind === "group" ? memberLengths(length, members) : [length];
		for (const [j, s] of members.entries()) {
			const l = each[j] ?? length;
			yield { s, start, length: l };
			start = plus(start, l);
		}
	}
}

/**
 * A measure's slots: for each simple slot one, its symbol's degrees, and a
 * note for each of its notes (or its slash or rest) in each value it is
 * written in (`all`); or only the notes its holds sound again.
 */
function slotsCost(m: Measure, held: Held, all: boolean): number {
	if (m.tacet) held.pitches = 0;
	let n = 0;
	for (const { s, start, length } of timedSlots(m)) {
		const { notes, symbol } = notesOf(s, held);
		if (!all && s.kind !== "hold") continue;
		const values = meterValues(start, length, m.meter, s.kind === "silence").length;
		n += all ? 1 + symbol + Math.max(1, notes) * values : notes * values;
	}
	return n;
}

/**
 * A measure written for the first time: only the notes its holds sound
 * again, timed (`slotsCost`) only when a hold sounds a note set, so a
 * chart of plain bars costs a walk of its slots and nothing more.
 */
function holdsCost(m: Measure, held: Held): number {
	if (m.tacet) {
		held.pitches = 0;
		return 0;
	}
	const before = held.pitches;
	let sounds = false;
	for (const slot of m.slots)
		for (const s of slot.kind === "group" ? slot.members : [slot])
			if (notesOf(s, held).notes > 0 && s.kind === "hold") sounds = true;
	return sounds ? slotsCost(m, { pitches: before }, false) : 0;
}

/**
 * The text a measure writes again: its words, heading and rehearsal mark,
 * each by its length. Text lines are written once, on a bar's first play.
 */
function textsCost(m: Measure): number {
	let n = 0;
	for (const w of m.words) n += textCost(w.text.length);
	if (m.marks.heading !== null) n += textCost(m.marks.heading.length);
	if (m.marks.rehearsal !== null) n += textCost(m.marks.rehearsal.length);
	return n;
}

/** Whether each measure writes its own slots for the first time: the first writing of a bar that is not a `%`. */
function firstWritings(out: Measure[], copies: Set<number>): boolean[] {
	const seen = new Set<number>();
	return out.map((m) => {
		const first = !seen.has(m.written) && !copies.has(m.written);
		seen.add(m.written);
		return first;
	});
}

/** What else a lyric staff's measure writes, beyond what every part writes: the rhythm its rows give the bar. */
export type Extra = (m: Measure) => number;

/**
 * The syllables a measure is given (`withLyrics`), each by its length: every
 * one, sung on a note or not, as each is built. A lyric row with no melody
 * is so charged in its part and again on the lyric staff, which writes it:
 * counted twice, never missed.
 */
function sungCost(bars: PlayedBar[]): number {
	let n = 0;
	for (const l of versesOf(bars)) for (const s of l.syllables) n += syllableCost(s.syllable);
	return n;
}

/**
 * Charges `out`'s measures to `work`, before their lyrics or events are
 * built: past it, throws `TooMuchWork`. Each measure that does not write
 * its own slots for the first time (a bar written again, or one whose
 * written number is in `copies`, the bars a `%` copies) pays one, and one
 * for each beat (a slash or a value each), its slots and their notes, its
 * text, its syllables and `extra`; any other pays for its holds' notes.
 */
export function chargeMeasures(
	parse: ChartParse,
	out: Measure[],
	copies: Set<number>,
	work: Work,
	extra?: Extra,
): void {
	const firsts = firstWritings(out, copies);
	// Read only when a measure pays: a chart written once never needs it.
	let sung: PlayedBar[][] | undefined;
	const held: Held = { pitches: 0 };
	out.forEach((m, i) => {
		if (firsts[i] === true) {
			work.left -= holdsCost(m, held);
		} else {
			sung ??= sungBars(parse, out);
			work.left -= slotsCost(m, held, true) + 1 + beatsOf(m.meter) + textsCost(m);
			work.left -= (extra?.(m) ?? 0) + sungCost(sung[i] ?? []);
		}
		if (work.left < 0) throw new TooMuchWork();
	});
}
