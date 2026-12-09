/**
 * The export's work budget (spec 3.10): what a performance will build,
 * charged before any of it is built, the tempo map included, so a short
 * chart whose repeats, replays and jumps would play millions of notes is
 * refused without building them. `perform` itself is unbounded;
 * `exportMidi` passes a budget.
 */
import type { ChartParse, PlayedBar, Slot, Syllable } from "barmark";
import { type TimedBar, tempoPointsIn } from "./tempo.js";
import { streamBar, type TrackPlan } from "./tracks.js";

/**
 * The most notes and events an export performs, over every track. Each
 * slot a track plays counts one and one more for each note it can sound;
 * each slot the pedal's walk reads, one; each word, syllable, rehearsal
 * mark and section heading, one and its length as the file writes it; each
 * tempo point of a rit. or accel., and each fermata, one. The parser plays
 * at most 10,000 bars (`MAX_EXPANDED_BARS`). The examples charge under
 * 1,000, the longest fixture 9,600 and a 1,000-bar chart of two parts
 * with a sung melody 78,000; at the limit, what this counts takes 0.3 to
 * 0.9 s and at most about 270 MB to export. Text a chart holds once (a
 * part's name, the title, text lines) is not counted (spec 3.10).
 */
export const MAX_PLAYED_EVENTS = 250_000;

/** Work past the budget: caught by the export, which refuses. */
export class TooMuchWork extends Error {}

/** What is left of the budget; one is shared by every track of an export. */
export type Work = { left: number };

function spend(work: Work, n: number): void {
	work.left -= n;
	if (work.left < 0) throw new TooMuchWork();
}

/** A text's charge: one, and its length in UTF-16 units as the file writes it (at most three bytes each). */
const textCost = (length: number) => 1 + length;

/** A syllable as the file writes it (`lyrics.ts`): elided parts joined by `‿`, a space when it ends its word. */
function syllableCost(syllable: Syllable): number {
	if (syllable.kind === "held") return 1;
	let length = syllable.parts.length - 1 + (syllable.continues ? 0 : 1);
	for (const part of syllable.parts) length += part.length;
	return textCost(length);
}

/** A slot's charge: one for each simple slot, and one more for each note a chord or note set can sound. */
function slotsCost(slots: Slot[]): number {
	let n = 0;
	for (const slot of slots)
		for (const s of slot.kind === "group" ? slot.members : [slot])
			n += s.kind === "chord" ? 1 + (s.voicing ?? s.chord).pitches.length : 1;
	return n;
}

/** The simple slots the pedal's walk reads in a bar for a part (`pedal.ts`, `barsOf`). */
function pedalCost(bar: PlayedBar, part: number | null): number {
	const own = part === null ? bar : bar.parts?.[part];
	if (own === null) return 1;
	let n = 0;
	for (const slot of own?.slots ?? []) n += slot.kind === "group" ? slot.members.length : 1;
	return n;
}

/** A track's share of a played bar: its lines' slots (a rest's stand-in where one rests), its words, its pedal. */
function planCost(bar: PlayedBar, plan: TrackPlan): number {
	let n = pedalCost(bar, plan.partIndex === 0 ? null : plan.partIndex);
	for (const s of plan.streams) n += slotsCost(streamBar(bar, s)?.slots ?? [{ kind: "nc" }]);
	for (const s of plan.words)
		for (const w of streamBar(bar, s)?.words ?? []) n += textCost(w.text.length);
	return n;
}

/** A played bar's share every track has in common: its syllables, its rehearsal mark, its tempo points and fermata. */
function barCost(timed: TimedBar): number {
	const { bar } = timed;
	let n = bar.rehearsal === undefined ? 0 : textCost(bar.rehearsal.length);
	for (const row of bar.lyrics ?? []) for (const s of row.syllables) n += syllableCost(s.syllable);
	if (bar.tempoChange) n += tempoPointsIn(timed);
	return timed.fermata ? n + 1 : n;
}

/**
 * Charges what `perform` will build from the played bars for `plans` to
 * `work`, a bar at a time: past the budget, throws `TooMuchWork` before
 * the tempo map or any note, word or syllable is built.
 */
export function chargePerformance(
	parse: ChartParse,
	bars: TimedBar[],
	plans: TrackPlan[],
	work: Work,
): void {
	for (const s of parse.sections) if (s.firstBar !== null) spend(work, textCost(s.name.length));
	for (const timed of bars) {
		let n = barCost(timed);
		for (const plan of plans) n += planCost(timed.bar, plan);
		spend(work, n);
	}
}
