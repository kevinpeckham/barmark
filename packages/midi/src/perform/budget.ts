/**
 * The export's work budget (spec 3.10): what a performance will build,
 * charged before it is built, so a short chart whose repeats, replays and
 * jumps would play millions of notes is refused without building them.
 * `perform` itself is unbounded; `exportMidi` passes a budget.
 */
import type { ChartParse, PlayedBar, Slot } from "barmark";
import { streamBar, type TrackPlan } from "./tracks.js";

/**
 * The most notes and events an export performs, over every track. Each
 * slot a track plays counts one and one more for each note it can sound,
 * each slot the pedal's walk reads one, and each word, syllable, rehearsal
 * mark and section heading one, and one more for every 64 characters.
 * The parser plays at most 10,000 bars (`MAX_EXPANDED_BARS`). The examples
 * charge under 1,000 and a 1,000-bar chart of two parts with a sung melody
 * 67,000, more than twenty times under this; a chart at the limit writes
 * about 10 MB of MIDI (spec 3.10).
 */
export const MAX_PLAYED_EVENTS = 1_500_000;

/** Work past the budget: caught by the export, which refuses. */
export class TooMuchWork extends Error {}

/** What is left of the budget; one is shared by every track of an export. */
export type Work = { left: number };

function spend(work: Work, n: number): void {
	work.left -= n;
	if (work.left < 0) throw new TooMuchWork();
}

/** A text's charge: one, and one more for every 64 characters, since a MIDI event carries it whole. */
const textCost = (length: number) => 1 + Math.floor(length / 64);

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

/** A played bar's syllables and rehearsal mark, which every track shares. */
function barCost(bar: PlayedBar): number {
	let n = bar.rehearsal === undefined ? 0 : textCost(bar.rehearsal.length);
	for (const row of bar.lyrics ?? [])
		for (const { syllable } of row.syllables)
			n += syllable.kind === "held" ? 1 : textCost(syllable.parts.join("").length);
	return n;
}

/**
 * Charges what `perform` will build from `bars` for `plans` to `work`, a
 * bar at a time: past the budget, throws `TooMuchWork` before any note,
 * word or syllable is built.
 */
export function chargePerformance(
	parse: ChartParse,
	bars: PlayedBar[],
	plans: TrackPlan[],
	work: Work,
): void {
	for (const s of parse.sections) if (s.firstBar !== null) spend(work, textCost(s.name.length));
	for (const bar of bars) {
		let n = barCost(bar);
		for (const plan of plans) n += planCost(bar, plan);
		spend(work, n);
	}
}
