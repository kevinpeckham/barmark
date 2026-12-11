/**
 * A chord per beat from the chord model's runs, ported from the app's
 * `utils/chordminiBarChords.ts` (stem-bench Study 17's registered read),
 * arithmetic in the app's order.
 */
import type { ChordRun, ChordRuns } from "@barmark/sync";
import { harteToBarmark, parseChord } from "barmark";
import { firstWhole, type Piece, settle, voteOver } from "./labels.js";

/** The chord runs listen reads: sync's `ChordRuns`, and ChordMini's total frame count when the runs are in frames. */
export type ListenChordRuns = ChordRuns & { frames?: number };

/** A run of beats (or bars) with one chord. The app's `BarChordSegment`. */
export type BeatSegment = {
	/** 1-based beat (or bar) the chord starts on. */
	bar: number;
	bars: number;
	/** Seconds. */
	start: number;
	chord: string;
	/** The share of the run's frames that voted for its chord, 0..1. */
	confidence: number;
};

/** The chord model's frame (2048 / 22050 s): the runs given in seconds are voted on it (Ruling 2). */
const SECONDS_RUN_FRAME = 2048 / 22050;

/** A barmark symbol in barmark's canonical spelling when it parses (`A-` reads `Am`), else as written. */
function canonical(symbol: string): string {
	const read = parseChord(symbol);
	return read.ok ? read.value.canonical : symbol;
}

/**
 * A run's chord: spelled from its Harte label when it has one, else its
 * barmark symbol (canonical, new: the app keeps it as written); neither,
 * or a label barmark cannot read, is "?".
 */
export const chordOf = (r: ChordRun) =>
	r.label !== undefined
		? (harteToBarmark(r.label) ?? "?")
		: r.symbol !== undefined
			? canonical(r.symbol)
			: "?";

/**
 * The frames the beats read, `from` (0 or the lowest a beat before 0:00
 * reads) up to `to`: labels outside them are never counted, so none need
 * be kept. Non-finite starts read nothing and are left out.
 */
function framesRead(starts: number[], frameSec: number): { from: number; to: number } {
	let from = 0;
	let to = 0;
	for (let b = 0; b < starts.length - 1; b++) {
		const lo = Math.round((starts[b] as number) / frameSec);
		const hi = Math.max(lo + 1, Math.round((starts[b + 1] as number) / frameSec));
		if (lo < from) from = lo;
		if (Number.isFinite(hi) && hi > to) to = hi;
	}
	return { from, to };
}

/** The largest run end in frames, at least 0 (a loop: a spread of many runs overflows the stack). */
function lastEnd(runs: ChordRun[], toFrame: (t: number) => number): number {
	let last = 0;
	for (const r of runs) last = Math.max(last, toFrame(r.end));
	return last;
}

/** `Array.from({ length })`'s length: the cells the app filled with "N.C.", 0 up to it. */
function arrayLength(kept: number): number {
	const n = Math.trunc(kept);
	return n > 0 ? Math.min(n, Number.MAX_SAFE_INTEGER) : 0;
}

/**
 * The whole frames a run's chord lands on in the app's loop
 * `for (f = max(from, start); f < min(end, kept); f++) labelAt[f] = chord`:
 * from the first whole value it reaches (a fractional start writes only
 * keys no vote reads) up to `end`. Null when it writes no whole frame.
 */
function written(start: number, end: number, label: string): Piece | null {
	if (!(start < end)) return null;
	const from = firstWhole(start, end);
	return from === null ? null : { from, to: Math.ceil(end), label };
}

/**
 * A chord per beat (or bar, the app's use) from the chord model's frames:
 * each takes the chord most of its frames carry, the frames being those
 * from `round(start / frameSec)` up to the next start's, at least one, cut
 * at the last frame. One past the last frame has no chord ("N.C."). A
 * label is spelled by barmark's `harteToBarmark` (N is "N.C.", X and
 * anything it cannot read "?"); a run without a label reads its barmark
 * `symbol`. Consecutive beats with one chord merge into a segment. Runs in
 * frames (`frameSec` given) end at `frames` when given, else at the last
 * run's end; runs in seconds are voted on the chord model's frame
 * (2048 / 22050 s). A run listed later overwrites an earlier one on the
 * frames they share. The app's `chordminiBarChords`.
 *
 * New, not the app's: a run whose `start` or `end` is not finite is
 * skipped (the app allocates no frames for a NaN end and throws on an
 * infinite one). And, returning what the app's frame-by-frame reading
 * returns, it keeps no label per frame: each run is the interval of whole
 * frames the app's loop would write (from the lowest frame a beat reads
 * up to the last one, a fractional start or end as the loop steps it), the
 * overlaps are settled into disjoint pieces, a later run winning, and each
 * beat counts its vote from the pieces in its frames. A frame no run
 * covers is "N.C." from 0 up to the frames kept, and no label at all
 * outside them (a beat before 0:00 may vote for that), as the app's array
 * read it. Its cost is the runs' sort, the beats and the pieces they
 * read, whatever `frameSec` is; where the app's loop never ends (a beat
 * at −∞ frames) it returns that span's label at a share of 1. It never
 * throws on runs; `starts` are finite and increasing, as `latticeBeats`
 * gives them.
 */
export function beatChords(chords: ListenChordRuns, starts: number[]): BeatSegment[] {
	const { runs, toFrame, read, frames, kept, frameSec } = readRuns(chords, starts);
	const writes: Piece[] = [{ from: 0, to: arrayLength(kept), label: "N.C." }];
	for (const r of runs) {
		const piece = written(
			Math.max(read.from, toFrame(r.start)),
			Math.min(toFrame(r.end), kept),
			chordOf(r),
		);
		if (piece) writes.push(piece);
	}
	const pieces = settle(writes.filter((w) => w.from < w.to));
	return segmentsOf(starts, frameSec, frames, (lo, hi) => voteOver(pieces, lo, hi));
}

/** The runs as `beatChords` reads them: the finite ones, frame numbers, the frames the beats read, the last frame and the frames kept. */
export type RunsRead = {
	frameSec: number;
	runs: ChordRun[];
	toFrame: (t: number) => number;
	read: { from: number; to: number };
	frames: number;
	kept: number;
};

/** The runs read for the beats `starts` (the app's arithmetic, before any label is placed). */
export function readRuns(chords: ListenChordRuns, starts: number[]): RunsRead {
	const { frameSec = SECONDS_RUN_FRAME } = chords;
	const runs = chords.runs.filter((r) => Number.isFinite(r.start) && Number.isFinite(r.end));
	const toFrame = (t: number) => (chords.frameSec === undefined ? Math.round(t / frameSec) : t);
	const read = framesRead(starts, frameSec);
	const frames = chords.frames ?? lastEnd(runs, toFrame);
	return { frameSec, runs, toFrame, read, frames, kept: Math.min(frames, read.to) };
}

/**
 * Each beat's frames, `round(start / frameSec)` up to the next start's (at
 * least one, cut at `frames`), voted by `vote`, consecutive beats with one
 * chord merged into a segment, its confidence the beats' mean.
 */
export function segmentsOf(
	starts: number[],
	frameSec: number,
	frames: number,
	vote: (lo: number, hi: number) => { chord: string; confidence: number },
): BeatSegment[] {
	const out: BeatSegment[] = [];
	for (let b = 0; b < starts.length - 1; b++) {
		const lo = Math.round((starts[b] as number) / frameSec);
		const hi = Math.min(frames, Math.max(lo + 1, Math.round((starts[b + 1] as number) / frameSec)));
		const { chord, confidence } = vote(lo, hi);
		const previous = out[out.length - 1];
		if (previous && previous.chord === chord) {
			previous.confidence =
				(previous.confidence * previous.bars + confidence) / (previous.bars + 1);
			previous.bars += 1;
		} else out.push({ bar: b + 1, bars: 1, start: starts[b] as number, chord, confidence });
	}
	return out;
}
