/**
 * `beatChords` costs the runs and the beats, not the chord frames: a finer
 * `frameSec` costs nothing more, and more overlapping runs cost about
 * their number (the dense array it replaced cost runs × frames).
 */
import { expect, test } from "bun:test";
import { growth, TIMING_TIMEOUT } from "../../../test-support/growth.js";
import { beatChords, type ListenChordRuns } from "../src/grid/beats.js";

const LABELS = ["C:maj", "A:min", "F:maj", "G:7"];

/** `count` runs over `seconds`, each overlapping the next, in frames of `frameSec`. */
function chords(count: number, seconds: number, frameSec: number): ListenChordRuns {
	const frames = Math.round(seconds / frameSec);
	const runs = Array.from({ length: count }, (_, i) => {
		const start = Math.floor((i / count) * frames * 0.5);
		return { start, end: frames - start, label: LABELS[i % LABELS.length] as string };
	});
	return { frameSec, frames, runs };
}

/** A beat every half second over `seconds`. */
const beats = (seconds: number) => Array.from({ length: seconds * 2 + 1 }, (_, i) => i / 2);

const call = (given: ListenChordRuns, starts: number[]) => () => beatChords(given, starts);

test(
	"a 1,000 times finer frameSec over the same minute in under three times the time (the dense array's was 1,000)",
	() => {
		const starts = beats(60);
		const ratio = growth(call(chords(200, 60, 1e-2), starts), call(chords(200, 60, 1e-5), starts), {
			repeat: 20,
			under: 3,
		});
		expect(ratio).toBeLessThan(3);
	},
	TIMING_TIMEOUT,
);

test(
	"100 times more overlapping runs, each 1,000 times finer, in under 300 times the time (linear in the runs is 100, the dense array's 100,000)",
	() => {
		const starts = beats(10);
		const ratio = growth(
			call(chords(30, 10, 1e-2), starts),
			call(chords(3_000, 10, 1e-5), starts),
			{
				balance: 100,
				repeat: 5,
				under: 300,
			},
		);
		expect(ratio).toBeLessThan(300);
	},
	TIMING_TIMEOUT,
);
