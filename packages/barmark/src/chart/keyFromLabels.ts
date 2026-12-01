/**
 * The key from a chord detector's runs: `keyFromChords` over labels in
 * Harte's syntax, which is what a chord model writes ("A:min7", "F#", "N").
 * It is the adapter a host would otherwise write itself: read each label,
 * drop what is not a chord, scale the detector's frames to seconds.
 */
import { parseHarte } from "../chords/harte.js";
import {
	type ChordSpan,
	type KeyChord,
	type KeyOptions,
	type KeyRead,
	keyFromChords,
} from "./keyFromChords.js";

/** A chord label in Harte's syntax held from `start` to `end`, counted in the detector's own unit (its frames). */
export type LabelRun = { label: string; start: number; end: number };

export type KeyLabelOptions = KeyOptions & {
	/**
	 * What one unit of the runs' `start` and `end` is worth in the unit of
	 * `window` and `duration`: a frame's length in seconds for runs counted
	 * in frames. Default 1.
	 */
	step?: number;
};

/** The longest label read: Harte's are a few characters, and a longer one is not a chord. */
const MAX_LABEL = 64;

/** A label's chord; null for N, X and what `parseHarte` does not read. */
function chordOf(label: string): KeyChord | null {
	try {
		const read = parseHarte(label);
		return read && typeof read === "object" ? read : null;
	} catch {
		return null;
	}
}

/**
 * The key from a detector's labelled runs, as `keyFromChords` reads it. A
 * run's time is `start * step` to `end * step`, so `keys[].start`, `window`
 * and `duration` are in seconds when `step` is the seconds in a frame. N
 * (no chord), X (unknown) and a label `parseHarte` does not read count
 * for nothing; it reads a label as written, with no trimming, and a bare
 * root with no notes listed (`C:`, `C:1`) as that root. A chord is counted
 * by the triad its notes make: one with no third (`C:5`, `C:sus4`, a bare
 * root) is its root and fifth. Never throws: a run that is not a label and
 * two numbers is skipped.
 */
export function keyFromLabels(runs: LabelRun[], options?: KeyLabelOptions): KeyRead {
	const given = options ?? {};
	const usable = typeof given.step === "number" && Number.isFinite(given.step) && given.step > 0;
	const step = usable ? (given.step as number) : 1;
	// A detector writes the same few labels over and over: each is read once.
	const chords = new Map<string, KeyChord | null>();
	const spans: ChordSpan[] = [];
	for (const run of Array.isArray(runs) ? runs : []) {
		const label = run?.label;
		if (typeof label !== "string" || label.length > MAX_LABEL) continue;
		if (typeof run.start !== "number" || typeof run.end !== "number") continue;
		if (!chords.has(label)) chords.set(label, chordOf(label));
		const chord = chords.get(label);
		if (chord) spans.push({ chord, start: run.start * step, end: run.end * step });
	}
	return keyFromChords(spans, given);
}
