/**
 * The oracle for `beatChords`: its dense core as it was before it worked on
 * intervals (main at 488b3b4, `src/grid/beats.ts`), copied unchanged: a
 * label kept for every chord frame the beats read, each run's frames
 * written one by one, and each beat's vote counted frame by frame. It costs
 * `duration / frameSec`, so the differential test
 * (`beats-intervals.test.ts`) holds the interval version to it on inputs
 * small enough for it. What the two share and this round did not change
 * (reading the runs, spelling a chord, the beat loop and its merging) it
 * imports, so the comparison is of the labels and the votes alone. Never
 * used by the package.
 */
import {
	type BeatSegment,
	chordOf,
	type ListenChordRuns,
	readRuns,
	segmentsOf,
} from "../../src/grid/beats.js";

/** The label most of the frames `lo..hi` carry and its share of them; no frames: "N.C." at 0. */
function vote(labelAt: string[], lo: number, hi: number): { chord: string; confidence: number } {
	const counts = new Map<string, number>();
	for (let f = lo; f < hi; f++)
		counts.set(labelAt[f] as string, (counts.get(labelAt[f] as string) ?? 0) + 1);
	let chord = "N.C.";
	let votes = 0;
	for (const [label, n] of counts) {
		if (n > votes) {
			chord = label;
			votes = n;
		}
	}
	return { chord, confidence: hi > lo ? votes / (hi - lo) : 0 };
}

/** `beatChords` as it was: one label per chord frame the beats read. */
export function denseBeatChords(chords: ListenChordRuns, starts: number[]): BeatSegment[] {
	const { runs, toFrame, read, frames, kept, frameSec } = readRuns(chords, starts);
	const labelAt = Array.from({ length: kept }, () => "N.C.");
	for (const r of runs) {
		const chord = chordOf(r);
		for (let f = Math.max(read.from, toFrame(r.start)); f < Math.min(toFrame(r.end), kept); f++)
			labelAt[f] = chord;
	}
	return segmentsOf(starts, frameSec, frames, (lo, hi) => vote(labelAt, lo, hi));
}
