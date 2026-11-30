/**
 * The key read from chords: Stem Shovel's rule (its `keyFromChords`), the
 * app's arithmetic in the app's order. stem-bench's Study 53 measured it on
 * a chord model's runs with ten-second windows: the opening key right on 47
 * of 49 songs, against 41 for pitch-class profiles on the audio.
 *
 * What it gets wrong, kept as the app has it so the bench's numbers hold
 * (README, "The key from the chords"): a tie goes to the first key in the
 * order C major, C minor, C♯ major …; a first window in another key is
 * reported as the opening key; most of its misses are the parallel key.
 * `margin` is how a caller tells a clear read from a tie.
 */
import { noteSemitone } from "../chords/intervals.js";
import type { Interval } from "../chords/types.js";
import { beatsOf } from "./directives.js";
import { conventionalKey, SHARPS } from "./keys.js";
import { slotTimes } from "./shares.js";
import type { ChartParse, Key, Meter, PlayedBar, SimpleSlot, Slot } from "./types.js";

/** What the rule needs of a chord: a `ChordRecord`, or what `parseHarte` reads. A null root (a note set) counts for nothing. */
export type KeyChord = { root: string | null; intervals: Interval[] };
/** A chord sounding from `start` to `end`, in one unit throughout (seconds, beats). */
export type ChordSpan = { chord: KeyChord; start: number; end: number };

export type KeyOptions = {
	/** The length of a window, in the spans' unit. Default 10: the ten seconds Study 53 measured. */
	window?: number;
	/** What a change of key costs, in windows' worth of chords that fit only the new key. Default 1. */
	changeCost?: number;
	/** What the tonic triad's time counts for, on top of lying in the scale. Default 0.5. */
	tonicBonus?: number;
	/** Where the music ends when that is after the last chord (a recording's length). Default: the last span's end. */
	duration?: number;
};

/** The keys through the music, a change each (one when it stays put; none when there are no chords). */
export type KeyRead = {
	keys: { start: number; key: Key }[];
	/**
	 * How far the least certain of those keys stands clear of the next key
	 * on the same chords, as a share of the chord time: 0 is a tie (a key
	 * and its relative on I, IV, V and vi held alike), 0.2 a clear read.
	 */
	margin: number;
};
/** `keyFromChart`'s read: each key from the played bar (`PlayedBar.index`) its window starts in. */
export type ChartKeyRead = { keys: { bar: number; key: Key }[]; margin: number };

/** The margin from which Study 53 found the rule right 97 times in 100; under it, treat the read as unsure. */
export const KEY_SURE = 0.1;

const WINDOW = 10;
const CHANGE_COST = 1;
const TONIC_BONUS = 0.5;
/** The most windows read; longer music is read in proportionally longer ones. */
const MAX_WINDOWS = 65_536;

const TRIADS = {
	maj: [0, 4, 7],
	min: [0, 3, 7],
	dim: [0, 3, 6],
	aug: [0, 4, 8],
	// No third to place it (a suspended chord, a power chord): its root and fifth.
	open: [0, 7],
} as const;
type Triad = keyof typeof TRIADS;
const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];

const positive = (value: number | undefined, fallback: number) =>
	value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
const notNegative = (value: number | undefined, fallback: number) =>
	value !== undefined && Number.isFinite(value) && value >= 0 ? value : fallback;

/** The triad a chord is counted as: sevenths, sixths and extensions by the triad under them. */
function triadOf(intervals: Interval[]): Triad {
	const has = (degree: number, alter: number) =>
		intervals.some((i) => i.degree === degree && i.alter === alter);
	if (has(3, -1)) return has(5, -1) && !has(5, 0) ? "dim" : "min";
	if (has(3, 0)) return has(5, 1) && !has(5, 0) ? "aug" : "maj";
	return "open";
}

type Scale = { tonic: number; minor: boolean; scale: Set<number> };
let scales: Scale[] | null = null;

/** The 24 keys in the rule's order (C major, C minor, C♯ major …), each with its scale's pitch classes; built on first use, so a bundle that never reads a key carries none of this. */
function allKeys(): Scale[] {
	scales ??= Array.from({ length: 24 }, (_, index) => {
		const tonic = index >> 1;
		const minor = index % 2 === 1;
		const scale = new Set((minor ? MINOR_SCALE : MAJOR_SCALE).map((step) => (step + tonic) % 12));
		return { tonic, minor, scale };
	});
	return scales;
}

/**
 * A chord's worth to each of the 24 keys: 1 when its triad lies in the
 * key's scale (a minor key takes its major V too), and the tonic triad
 * `bonus` more.
 */
function worthOf(root: number, kind: Triad, bonus: number): number[] {
	const tones = TRIADS[kind].map((interval) => (root + interval) % 12);
	return allKeys().map(({ tonic, minor, scale }) => {
		const majorFive = minor && kind === "maj" && root === (tonic + 7) % 12;
		const fits = majorFive || tones.every((tone) => scale.has(tone));
		const isTonic = root === tonic && kind === (minor ? "min" : "maj");
		return (fits ? 1 : 0) + (isTonic ? bonus : 0);
	});
}

const keyOf = (index: number): Key =>
	conventionalKey({ tonic: SHARPS[index >> 1] ?? "C", mode: index % 2 === 0 ? "major" : "minor" });

type Sounding = { root: number; kind: Triad; from: number; to: number };

/** The spans that are a stretch of time holding a chord with a root, clipped to start at 0. */
function usable(spans: ChordSpan[]): Sounding[] {
	const out: Sounding[] = [];
	for (const span of spans) {
		const { root } = span.chord;
		if (root === null || !Number.isFinite(span.start) || !Number.isFinite(span.end)) continue;
		const from = Math.max(span.start, 0);
		const pitch = pitchOf(root);
		if (pitch === null || !(span.end > from)) continue;
		out.push({ root: pitch, kind: triadOf(span.chord.intervals), from, to: span.end });
	}
	return out;
}

/** A root's pitch class; null for what is not a note name (a caller's own chord may hold anything). */
function pitchOf(root: string): number | null {
	try {
		return noteSemitone(root);
	} catch {
		return null;
	}
}

/** Where each window starts: every `window` from 0, the last never shorter than half of one. */
function windowStarts(duration: number, window: number): number[] {
	const out = [0];
	for (let t = window; t < duration - window / 2; t += window) out.push(t);
	return out;
}

const at = (values: number[] | undefined, i: number) => values?.[i] ?? 0;

/** Each window's chord time, and how much of it fits each of the 24 keys. */
type Tally = { starts: number[]; duration: number; rows: number[][]; chordTime: number[] };

/** Adds the part of a chord that sounds in window `w` to the window's tally. */
function hold(tally: Tally, w: number, chord: Sounding, worth: number[]): void {
	const end = tally.starts[w + 1] ?? tally.duration;
	const held = Math.min(chord.to, end) - Math.max(chord.from, at(tally.starts, w));
	const row = tally.rows[w];
	if (held <= 0 || !row) return;
	tally.chordTime[w] = at(tally.chordTime, w) + held;
	for (let k = 0; k < 24; k++) row[k] = at(row, k) + at(worth, k) * held;
}

function tallyOf(chords: Sounding[], window: number, duration: number, bonus: number): Tally {
	const starts = windowStarts(duration, window);
	const tally: Tally = {
		starts,
		duration,
		rows: starts.map(() => Array.from({ length: 24 }, () => 0)),
		chordTime: starts.map(() => 0),
	};
	const worths = new Map<string, number[]>();
	for (const chord of chords) {
		const name = `${chord.root} ${chord.kind}`;
		const worth = worths.get(name) ?? worthOf(chord.root, chord.kind, bonus);
		worths.set(name, worth);
		// Only the windows the chord sounds in: a long chart stays linear in its chords.
		let w = Math.min(Math.floor(chord.from / window), starts.length - 1);
		while (w > 0 && at(starts, w) > chord.from) w--;
		for (; w < starts.length && at(starts, w) < chord.to; w++) hold(tally, w, chord, worth);
	}
	return tally;
}

/**
 * The key from timed chords. Each window scores the 24 keys by the chord
 * time that fits them, and the best path through the windows, with a cost
 * for every change, gives the few keys the music really moves through.
 * Chords decide what pitch-class counts cannot: a voice that holds the
 * fifth makes the fifth the loudest note, but A major is still not a chord
 * of B major. Never throws: what is not a stretch of time holding a chord
 * is skipped, and an option that is not a number it can use is its default.
 */
export function keyFromChords(spans: ChordSpan[], options: KeyOptions = {}): KeyRead {
	const chords = usable(spans);
	const end = chords.reduce((latest, c) => Math.max(latest, c.to), 0);
	const duration = Math.max(positive(options.duration, 0), end);
	const window = Math.max(positive(options.window, WINDOW), duration / MAX_WINDOWS);
	const tally = tallyOf(chords, window, duration, notNegative(options.tonicBonus, TONIC_BONUS));
	if (tally.chordTime.reduce((a, b) => a + b, 0) <= 0) return { keys: [], margin: 0 };
	// A window's row as a share of a full window, so a window that is mostly silence says little.
	const { starts } = tally;
	const length = starts.length > 1 ? at(starts, 1) - at(starts, 0) : Math.max(duration, 1);
	const path = bestPath(
		tally.rows.map((row) => row.map((time) => time / length)),
		notNegative(options.changeCost, CHANGE_COST),
	);
	const keys: KeyRead["keys"] = [];
	let margin = Number.POSITIVE_INFINITY;
	for (let w = 0; w < path.length; ) {
		const key = at(path, w);
		let next = w + 1;
		while (next < path.length && path[next] === key) next++;
		keys.push({ start: at(starts, w), key: keyOf(key) });
		margin = Math.min(margin, marginOf(tally, w, next, key));
		w = next;
	}
	return { keys, margin: Math.max(0, margin) };
}

/** The first of the highest values: a tie goes to the lowest-numbered key. */
function topOf(values: number[]): number {
	let top = 0;
	for (let k = 0; k < values.length; k++) if (at(values, k) > at(values, top)) top = k;
	return top;
}

/** The best-scoring key per window when every change of key costs `cost` (Viterbi over the 24 keys). */
function bestPath(rows: number[][], cost: number): number[] {
	let best = Array.from({ length: 24 }, () => 0);
	const from: number[][] = [];
	rows.forEach((row, t) => {
		const top = topOf(best);
		const reach = at(best, top) - cost;
		const next: number[] = [];
		const back: number[] = [];
		for (let k = 0; k < 24; k++) {
			const stays = t === 0 || at(best, k) >= reach;
			const carried = stays ? at(best, k) : reach;
			next.push((t === 0 ? 0 : carried) + at(row, k));
			back.push(stays ? k : top);
		}
		from.push(back);
		best = next;
	});
	let key = topOf(best);
	const path = rows.map(() => 0);
	for (let t = rows.length - 1; t >= 0; t--) {
		path[t] = key;
		key = at(from[t], key);
	}
	return path;
}

/** Over windows `from` to `to`: how far `key` leads the best other key, as a share of the chord time there. */
function marginOf(tally: Tally, from: number, to: number, key: number): number {
	const sums = Array.from({ length: 24 }, () => 0);
	let time = 0;
	for (let w = from; w < to; w++) {
		time += at(tally.chordTime, w);
		for (let k = 0; k < 24; k++) sums[k] = at(sums, k) + at(tally.rows[w], k);
	}
	if (time <= 0) return 0;
	const other = sums.reduce((best, sum, k) => (k === key ? best : Math.max(best, sum)), -Infinity);
	return (at(sums, key) - other) / time;
}

const simple = (slots: Slot[]): SimpleSlot[] =>
	slots.flatMap((slot) => (slot.kind === "group" ? slot.members : [slot]));
const namesChord = (slots: Slot[]) =>
	simple(slots).some((slot) => slot.kind === "chord" && slot.chord.root !== null);

/** The slots a bar's harmony is read from: its own, or the first part's that writes a chord symbol there. */
function harmonyOf(bar: PlayedBar): Slot[] {
	if (namesChord(bar.slots)) return bar.slots;
	return bar.parts?.find((part) => part && namesChord(part.slots))?.slots ?? bar.slots;
}

/** The tempo a chart with no `tempo:` is timed at. */
const CHART_TEMPO = 120;
const quarters = (meter: Meter) => (meter.n / meter.d) * 4;

/** A played bar's length in seconds at its steady tempo, which counts the beat of the `time:` meter in force (grammar 2.4). */
function barSeconds(bar: PlayedBar): number {
	const counted = bar.time ?? bar.meter;
	const beat = quarters(counted) / beatsOf(counted);
	return (quarters(bar.meter) * 60) / (positive(bar.tempo ?? undefined, CHART_TEMPO) * beat);
}

/**
 * The key from a chart's chords in play order, timed in seconds by the
 * chart's tempo (120 where it gives none; a rit. or accel. is not followed),
 * so a window is the ten seconds the bench measured. A bar's slots share it
 * as the grammar divides it (2.1, 2.2), a hold keeps the chord before it
 * sounding, and `N.C.`, silence, an unknown slot and a note set count for
 * nothing. A repeat counts each time it is played. The chart's own `key:`
 * is not consulted. `options.window` and `options.duration` are in seconds.
 */
export function keyFromChart(parse: ChartParse, options: KeyOptions = {}): ChartKeyRead {
	const spans: ChordSpan[] = [];
	const barStarts: number[] = [];
	let at = 0;
	let sounding: KeyChord | null = null;
	for (const bar of parse.bars) {
		barStarts.push(at);
		const seconds = barSeconds(bar);
		const whole = bar.meter.n / bar.meter.d;
		for (const timed of slotTimes(harmonyOf(bar), bar.meter)) {
			const { slot } = timed;
			if (slot.kind === "chord") sounding = slot.chord.root === null ? null : slot.chord;
			else if (slot.kind !== "hold") sounding = null;
			const start = at + (timed.at / whole) * seconds;
			if (sounding)
				spans.push({ chord: sounding, start, end: start + (timed.length / whole) * seconds });
		}
		at += seconds;
	}
	const read = keyFromChords(spans, { ...options, duration: at });
	let b = 0;
	const keys = read.keys.map(({ start, key }) => {
		while (b + 1 < barStarts.length && (barStarts[b + 1] ?? 0) <= start) b++;
		return { bar: parse.bars[b]?.index ?? 1, key };
	});
	return { keys, margin: read.margin };
}
