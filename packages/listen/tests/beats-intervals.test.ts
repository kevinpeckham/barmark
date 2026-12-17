/**
 * `beatChords` on intervals returns what the dense function it replaced
 * returns (`helpers/dense-beat-chords.ts`, the oracle), over seeded inputs
 * that reach its odd corners: fractional and negative frame numbers,
 * overlapping, nested, identical, empty and reversed runs, runs in seconds,
 * `frames` below and above the runs' ends, beats before 0:00, one beat and
 * none, and a `frameSec` from 1e-4 to 10.
 */
import { describe, expect, test } from "bun:test";
import type { ChordRun } from "@barmark/sync";
import { beatChords, type ListenChordRuns } from "../src/grid/beats.js";
import { denseBeatChords } from "./helpers/dense-beat-chords.js";
import { seeded } from "./helpers/seeded.js";

const RUN_FRAME = 2048 / 22050;
const LABELS = ["C:maj", "A:min", "N", "X", "G:7", "zz", "C:maj"];
const SYMBOLS = ["Am", "A-", "C", "F#m7"];
/** Fractions that a step of one frame rounds away, or keeps: the dense loop's own arithmetic. */
const NEAR = [1e-20, -1e-20, 1e-17, -1e-17, 0.9999999999999999, -0.9999999999999999, 0.5, 0.25];

type Draw = () => number;
const int = (r: Draw, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
const pick = <T>(r: Draw, xs: readonly T[]) => xs[Math.floor(r() * xs.length)] as T;

/** A frame number: whole, fractional, or a whole one a hair off. */
function frameNumber(r: Draw, span: number): number {
	const whole = int(r, -30, span + 30);
	const kind = r();
	if (kind < 0.45) return whole;
	if (kind < 0.75) return whole + r();
	return whole + pick(r, NEAR);
}

/** A run's chord: a Harte label, a symbol, both, or neither. */
function chordFields(r: Draw): Pick<ChordRun, "label" | "symbol"> {
	const kind = r();
	if (kind < 0.6) return { label: pick(r, LABELS) };
	if (kind < 0.8) return { symbol: pick(r, SYMBOLS) };
	if (kind < 0.9) return { label: pick(r, LABELS), symbol: pick(r, SYMBOLS) };
	return {};
}

/** The run's end from its start: overlapping, empty, reversed, or very far. */
function endOf(r: Draw, start: number, span: number): number {
	const kind = r();
	if (kind < 0.08) return start;
	if (kind < 0.16) return start - int(r, 1, 10);
	if (kind < 0.2) return start + 1e12;
	if (kind < 0.6) return frameNumber(r, span);
	return start + int(r, 1, 60) + (r() < 0.3 ? r() : 0);
}

/** Runs in frame numbers over about `span` frames, some copied, some nested, a few not finite. */
function runsOf(r: Draw, span: number): ChordRun[] {
	const runs: ChordRun[] = [];
	const n = int(r, 0, 10);
	for (let i = 0; i < n; i++) {
		const prior = runs[int(r, 0, runs.length - 1)];
		const kind = r();
		if (prior && kind < 0.1) runs.push({ ...prior, ...chordFields(r) });
		else if (prior && kind < 0.2) {
			const start = prior.start + int(r, 0, 5);
			runs.push({ start, end: start + int(r, 0, 5), ...chordFields(r) });
		} else if (kind < 0.23) runs.push({ start: Number.NaN, end: 5, ...chordFields(r) });
		else if (kind < 0.26) runs.push({ start: 0, end: Number.POSITIVE_INFINITY, ...chordFields(r) });
		else if (kind < 0.3) runs.push({ start: -1e9, end: frameNumber(r, span), ...chordFields(r) });
		else {
			const start = frameNumber(r, span);
			runs.push({ start, end: endOf(r, start, span), ...chordFields(r) });
		}
	}
	return runs;
}

/** Increasing beat starts in seconds, from frame `first`, some before 0:00, some closer than a frame. */
function startsOf(r: Draw, frameSec: number, span: number): number[] {
	const count = pick(r, [0, 1, 2, 2, 3, 5, 8, 12, 12]);
	const starts: number[] = [];
	let at = int(r, -25, span / 2) + (r() < 0.5 ? r() : 0);
	for (let i = 0; i < count; i++) {
		starts.push(at * frameSec);
		at += r() < 0.15 ? r() * 0.6 + 0.01 : int(r, 1, 40) + (r() < 0.4 ? r() : 0);
	}
	return starts;
}

/** `frames`: absent, a whole number below or above the runs, or (as a direct caller may) fractional. */
function framesOf(r: Draw, span: number): { frames?: number } {
	const kind = r();
	if (kind < 0.4) return {};
	if (kind < 0.9) return { frames: int(r, 0, span + 60) };
	return { frames: int(r, 0, span) + r() };
}

/** One generated input: runs in frames (`frameSec` given) or in seconds. */
function generated(seed: number): { chords: ListenChordRuns; starts: number[] } {
	const r = seeded(seed);
	const span = int(r, 1, 300);
	const inFrames = r() < 0.7;
	const frameSec = inFrames ? 10 ** (-4 + r() * 5) : RUN_FRAME;
	const runs = runsOf(r, span);
	const starts = startsOf(r, frameSec, span);
	if (inFrames) return { chords: { frameSec, runs, ...framesOf(r, span) }, starts };
	const seconds = runs.map((run) => ({
		...run,
		start: run.start * RUN_FRAME,
		end: run.end * RUN_FRAME,
	}));
	return { chords: { runs: seconds, ...framesOf(r, span) }, starts };
}

describe("beatChords on intervals, against the dense oracle", () => {
	test("4,000 seeded inputs: the same segments, chord, confidence and merging", () => {
		for (let seed = 1; seed <= 4_000; seed++) {
			const { chords, starts } = generated(seed * 7919);
			const want = denseBeatChords(chords, starts);
			const got = beatChords(chords, starts);
			if (!Bun.deepEquals(got, want, true))
				expect({ seed, chords, starts, got }).toStrictEqual({ seed, chords, starts, got: want });
		}
	});

	test("the corners by hand: a label never written below 0, past a fractional end, and a tie", () => {
		const cases: [ListenChordRuns, number[]][] = [
			// Beats before 0:00 read frames no run wrote.
			[{ frameSec: 1, runs: [{ start: 2, end: 4, label: "C:maj" }] }, [-3, -1, 0, 3, 5]],
			// A fractional start writes no whole frame; one a hair over 0 rounds onto frame 1.
			[
				{
					frameSec: 1,
					runs: [
						{ start: 0.5, end: 6, label: "C:maj" },
						{ start: 1e-20, end: 6, label: "A:min" },
					],
				},
				[0, 2, 6],
			],
			// frames cut at 3.5 (a fractional end): frame 3 held no label.
			[{ frameSec: 1, runs: [{ start: 0, end: 3.5, label: "G:7" }] }, [0, 2, 3.4, 9]],
			// A tie: the label first in frame order wins.
			[
				{
					frameSec: 1,
					frames: 8,
					runs: [
						{ start: 0, end: 4, label: "A:min" },
						{ start: 2, end: 4, label: "C:maj" },
						{ start: 4, end: 6, label: "C:maj" },
					],
				},
				[0, 8],
			],
			// A later run overwrites an earlier one, nested and identical.
			[
				{
					frameSec: 1,
					runs: [
						{ start: 0, end: 9, label: "A:min" },
						{ start: 3, end: 6, label: "C:maj" },
						{ start: 3, end: 6, label: "G:7" },
					],
				},
				[0, 3, 4.6, 9],
			],
			// A start one unit in the last place over 2 stays fractional at 3 and rounds onto 4.
			[{ frameSec: 1, runs: [{ start: 2 + 2 ** -51, end: 8, label: "C:maj" }] }, [0, 3, 4, 8]],
		];
		for (const [chords, starts] of cases)
			expect(beatChords(chords, starts)).toStrictEqual(denseBeatChords(chords, starts));
	});
});

describe("beatChords where the dense array could not go", () => {
	test("a run ending at 1e12 frames at 1e-9 s a frame: the beats' frames, not the run's", () => {
		const chords = { frameSec: 1e-9, runs: [{ start: 0, end: 1e12, label: "C:maj" }] };
		expect(beatChords(chords, [0, 0.5, 1, 10])).toEqual([
			{ bar: 1, bars: 3, start: 0, chord: "C", confidence: 1 },
		]);
	});

	test("a frameSec of 5e-324: the beats' frames are ±∞, and the vote still ends", () => {
		const chords = { frameSec: 5e-324, runs: [{ start: 0, end: 4, label: "C:maj" }] };
		// From 0 the beat reads frames 0..3, which the app kept none of (its next start is at +∞
		// frames, which `framesRead` leaves out), so they hold no label; a beat at +∞ reads none.
		expect(beatChords(chords, [0, 1, 2])).toStrictEqual(denseBeatChords(chords, [0, 1, 2]));
		expect(beatChords(chords, [0, 1, 2]).map((s): string | undefined => s.chord)).toEqual([
			undefined,
			"N.C.",
		]);
		// From −∞ (a beat before 0:00) the app's loop never ends: the endless unlabelled span wins, at a share of 1.
		const [first] = beatChords(chords, [-1, 1]);
		expect(first?.chord).toBeUndefined();
		expect(first?.confidence).toBe(1);
	});
});
