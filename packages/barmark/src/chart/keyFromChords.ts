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
 *
 * `home` is barmark's own, on top of the app's read: of the keys read, the
 * one the music spends the most chord time in, for a caller that wants one
 * key for the song and not the one it opens in.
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
	/** Where the music ends (a recording's length): windows run to it, and chords past it are not read. Default: the last span's end. */
	duration?: number;
};

/** The keys through the music, a change each (one when it stays put; none when there are no chords). */
export type KeyRead = {
	/**
	 * Each with its own `margin`, how far it stands clear of the next key on
	 * the chords of its stretch, and `runnerUp`, that next key (the first of
	 * several as good, in the rule's order), most often its relative or its
	 * parallel. A margin is never under 0: at 0 the runner-up fits the
	 * stretch as well as the key, or better (a change that did not last was
	 * not taken). A stretch with no chords in it has margin 0 and a
	 * runner-up that says nothing.
	 */
	keys: { start: number; key: Key; margin: number; runnerUp: Key }[];
	/**
	 * One key for the whole of the music: of `keys`, the one held for the
	 * most chord time, every stretch of it counted, and the earlier of two
	 * held as long (to a billionth: sums that differ only by rounding are a
	 * tie). A shorter intro or last chorus in another key does not decide
	 * it, as an intro decides `keys[0]`. Chord time is counted as the keys
	 * are read, window by window: a window's chords all count for the key
	 * the music is in there, and chords that sound together each count.
	 * `margin` is not this key's alone: `homeMargin` is. Null when there
	 * are no chords.
	 */
	home: Key | null;
	/**
	 * How far `home` stands clear of the next key over all the chord time it
	 * is held for, every stretch of it together, as `margin` is counted: the
	 * number to hold against `KEY_SURE` when `home` is the answer wanted. 0
	 * when there are no chords.
	 */
	homeMargin: number;
	/** That next key: the one `home` would be mistaken for. Null when there are no chords. */
	homeRunnerUp: Key | null;
	/**
	 * How far the least certain of those keys stands clear of the next key
	 * on the same chords, as a share of the chord time: 0 is a tie (a key
	 * and its relative on I, IV, V and vi held alike), 0.2 a clear read.
	 * The least of the keys' own margins.
	 */
	margin: number;
};
/** `keyFromChart`'s read: each key from the played bar (`PlayedBar.index`) its window starts in. */
export type ChartKeyRead = {
	keys: { bar: number; key: Key; margin: number; runnerUp: Key }[];
	/** One key for the whole chart, as `KeyRead.home`: the key its chords are in for longest as it plays. */
	home: Key | null;
	/** As `KeyRead.homeMargin` and `KeyRead.homeRunnerUp`. */
	homeMargin: number;
	homeRunnerUp: Key | null;
	margin: number;
};

/** The margin from which Study 53 found the rule right 97 times in 100; under it, treat the read as unsure. */
export const KEY_SURE = 0.1;

const WINDOW = 10;
const CHANGE_COST = 1;
const TONIC_BONUS = 0.5;
/** The most windows read; longer music is read in proportionally longer ones. */
const MAX_WINDOWS = 65_536;
/** The most window-by-chord steps taken beyond four a chord; chords that overlap for longer are read in longer windows. */
const MAX_STEPS = 2_000_000;
/** The latest time read, and the largest bonus and cost: beyond them the sums would no longer be numbers. */
const MAX_TIME = 1e15;
const MAX_WEIGHT = 1e6;
/** The most slots `keyFromChart` reads, in play order: a chart's first quarter of a million. */
const MAX_CHART_SLOTS = 250_000;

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
		intervals.some((i) => i?.degree === degree && i?.alter === alter);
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

/** A span's chord when it is one the rule can read: a root that is text, and intervals. */
function chordOf(
	span: ChordSpan | null | undefined,
): { root: string; intervals: Interval[] } | null {
	const chord = span?.chord;
	if (!chord || typeof chord.root !== "string" || !Array.isArray(chord.intervals)) return null;
	return { root: chord.root, intervals: chord.intervals };
}

/**
 * The spans that are a stretch of time holding a chord with a root, clipped
 * to start at 0 and to end by `limit`. Data that is not what the types say
 * (a detector's JSON, unchecked) is skipped like any other unusable span.
 */
function usable(spans: ChordSpan[], limit: number): Sounding[] {
	const out: Sounding[] = [];
	for (const span of Array.isArray(spans) ? spans : []) {
		const chord = chordOf(span);
		if (!chord || !Number.isFinite(span.start) || !Number.isFinite(span.end)) continue;
		const from = Math.max(span.start, 0);
		const to = Math.min(span.end, limit);
		const pitch = pitchOf(chord.root);
		if (pitch === null || !(to > from)) continue;
		out.push({ root: pitch, kind: triadOf(chord.intervals), from, to });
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
		// Only the windows the chord sounds in.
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
 * Its time is linear in the chords, however long they sound or overlap.
 */
export function keyFromChords(spans: ChordSpan[], options?: KeyOptions): KeyRead {
	const given = options ?? {};
	const ends = Math.min(positive(given.duration, MAX_TIME), MAX_TIME);
	const chords = usable(spans, ends);
	const last = chords.reduce((latest, c) => Math.max(latest, c.to), 0);
	const duration = given.duration === undefined || ends === MAX_TIME ? last : ends;
	const window = windowFor(chords, duration, positive(given.window, WINDOW));
	const bonus = Math.min(notNegative(given.tonicBonus, TONIC_BONUS), MAX_WEIGHT);
	const tally = tallyOf(chords, window, duration, bonus);
	if (tally.chordTime.reduce((a, b) => a + b, 0) <= 0) return NO_KEY();
	// A window's row as a share of a full window, so a window that is mostly silence says little.
	const { starts } = tally;
	const length = starts.length > 1 ? at(starts, 1) - at(starts, 0) : Math.max(duration, 1);
	const path = bestPath(
		tally.rows.map((row) => row.map((time) => time / length)),
		Math.min(notNegative(given.changeCost, CHANGE_COST), MAX_WEIGHT),
	);
	const keys: KeyRead["keys"] = [];
	for (let w = 0; w < path.length; ) {
		const key = at(path, w);
		let next = w + 1;
		while (next < path.length && path[next] === key) next++;
		const stretch = noSums();
		for (let i = w; i < next; i++) count(stretch, tally, i);
		keys.push({ start: at(starts, w), key: keyOf(key), ...standing(stretch, key) });
		w = next;
	}
	const home = homeOf(path, tally.chordTime);
	const held = noSums();
	for (const [w, key] of path.entries()) if (key === home) count(held, tally, w);
	const { margin: homeMargin, runnerUp: homeRunnerUp } = standing(held, home);
	const margin = keys.reduce((least, at) => Math.min(least, at.margin), Number.POSITIVE_INFINITY);
	return { keys, home: keyOf(home), homeMargin, homeRunnerUp, margin };
}

/** The read of music with no chords. */
const NO_KEY = (): KeyRead => ({
	keys: [],
	home: null,
	homeMargin: 0,
	homeRunnerUp: null,
	margin: 0,
});

/** Two times closer than this share of the larger are the same time: only rounding parts them. */
const SAME_TIME = 1e-9;

/**
 * The key the path holds for the most chord time, each window's counted
 * for the key the path is in there; of two held as long, the one the path
 * is in first. A later key must lead by more than rounding: the same bars
 * add up to slightly different sums at one tempo and another.
 */
function homeOf(path: number[], chordTime: number[]): number {
	const held = new Map<number, number>();
	for (const [w, key] of path.entries()) held.set(key, (held.get(key) ?? 0) + at(chordTime, w));
	let home = at(path, 0);
	// A Map keeps its keys in the order they were first set: the order the path first reaches them.
	for (const [key, time] of held) if (time > (held.get(home) ?? 0) * (1 + SAME_TIME)) home = key;
	return home;
}

/**
 * The window read with: the one asked for, or a longer one when the music
 * would make more than `MAX_WINDOWS` of them, or when chords overlap for so
 * long that reading them window by window would take more than `MAX_STEPS`.
 */
function windowFor(chords: Sounding[], duration: number, asked: number): number {
	const window = Math.max(asked, duration / MAX_WINDOWS);
	const steps = chords.reduce((n, c) => n + (c.to - c.from) / window + 1, 0);
	const budget = MAX_STEPS + 4 * chords.length;
	return steps > budget ? window * (steps / budget) : window;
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

/** Some windows' chord time, and how much of it fits each of the 24 keys. */
type Sums = { time: number; fits: number[] };
const noSums = (): Sums => ({ time: 0, fits: Array.from({ length: 24 }, () => 0) });

/** Adds window `w` to the sums. */
function count(sums: Sums, tally: Tally, w: number): void {
	sums.time += at(tally.chordTime, w);
	for (let k = 0; k < 24; k++) sums.fits[k] = at(sums.fits, k) + at(tally.rows[w], k);
}

/**
 * Over the windows summed: how far `key` leads the best other key, as a
 * share of the chord time there and never under 0 (a key the path holds
 * through a few windows that fit another better is not sure, no more), and
 * that other key, the first of several as good.
 */
function standing(sums: Sums, key: number): { margin: number; runnerUp: Key } {
	let other = key === 0 ? 1 : 0;
	for (let k = 0; k < 24; k++) if (k !== key && at(sums.fits, k) > at(sums.fits, other)) other = k;
	const lead = sums.time > 0 ? (at(sums.fits, key) - at(sums.fits, other)) / sums.time : 0;
	return { margin: Number.isFinite(lead) ? Math.max(0, lead) : 0, runnerUp: keyOf(other) };
}

const simple = (slots: Slot[]): SimpleSlot[] =>
	slots.flatMap((slot) => (slot.kind === "group" ? slot.members : [slot]));
const namesChord = (slots: Slot[]) =>
	simple(slots).some((slot) => slot.kind === "chord" && slot.chord.root !== null);

/**
 * Which part a chart's harmony is read from, the same one in every bar: the
 * first that writes a chord symbol anywhere; -1 for the bars' own slots (a
 * chart of one part, or one where no part names a chord). A repeat shares
 * its slots, so each written bar is looked at once.
 */
function harmonyPart(bars: PlayedBar[]): number {
	const seen = new WeakSet<Slot[]>();
	let found = Number.POSITIVE_INFINITY;
	for (const bar of bars) {
		(bar.parts ?? []).forEach((part, p) => {
			if (p >= found || !part || seen.has(part.slots)) return;
			seen.add(part.slots);
			if (namesChord(part.slots)) found = p;
		});
		if (found === 0) break;
	}
	return Number.isFinite(found) ? found : -1;
}

/** A bar's slots in the part the harmony is read from; none where that part is tacet. */
const harmonyOf = (bar: PlayedBar, part: number): Slot[] =>
	part < 0 ? bar.slots : (bar.parts?.[part]?.slots ?? []);

/** The tempo a chart with no `tempo:` is timed at. */
const CHART_TEMPO = 120;
const quarters = (meter: Meter) => (meter.n / meter.d) * 4;

/** A played bar's length in seconds at its steady tempo, which counts the beat of the `time:` meter in force (grammar 2.4). */
function barSeconds(bar: PlayedBar): number {
	const counted = bar.time ?? bar.meter;
	const beat = quarters(counted) / beatsOf(counted);
	return (quarters(bar.meter) * 60) / (positive(bar.tempo ?? undefined, CHART_TEMPO) * beat);
}

/** A chart's chords as spans of seconds, and where each played bar read starts. */
type ChartChords = { spans: ChordSpan[]; barStarts: number[]; duration: number };

/**
 * Reads the bars' harmony in play order until `MAX_CHART_SLOTS` slots are
 * read. A chord that goes on sounding (a hold, a `%`, the same bar played
 * again) is one span, so a long repeat is one stretch of time.
 */
function chartChords(bars: PlayedBar[]): ChartChords {
	const part = harmonyPart(bars);
	const spans: ChordSpan[] = [];
	const barStarts: number[] = [];
	let at = 0;
	let read = 0;
	let sounding: KeyChord | null = null;
	for (const bar of bars) {
		if (read >= MAX_CHART_SLOTS) break;
		barStarts.push(at);
		const seconds = barSeconds(bar);
		const whole = bar.meter.n / bar.meter.d;
		for (const timed of slotTimes(harmonyOf(bar, part), bar.meter)) {
			read++;
			sounding = soundingAfter(timed.slot, sounding);
			if (!sounding) continue;
			const start = at + (timed.at / whole) * seconds;
			const end = start + (timed.length / whole) * seconds;
			const before = spans.at(-1);
			if (before && before.chord === sounding && before.end === start) before.end = end;
			else spans.push({ chord: sounding, start, end });
		}
		at += seconds;
	}
	return { spans, barStarts, duration: at };
}

/** The chord sounding once a slot has been reached: its own, the one before it for a hold, none otherwise. */
function soundingAfter(slot: SimpleSlot, before: KeyChord | null): KeyChord | null {
	if (slot.kind === "hold") return before;
	return slot.kind === "chord" && slot.chord.root !== null ? slot.chord : null;
}

/**
 * The key from a chart's chords in play order, timed in seconds by the
 * chart's tempo (120 where it gives none; a rit. or accel. is not followed),
 * so a window is the ten seconds the bench measured. A bar's slots share it
 * as the grammar divides it (2.1, 2.2), a hold keeps the chord before it
 * sounding, and `N.C.`, silence, an unknown slot and a note set count for
 * nothing. A repeat counts each time it is played. In a chart of several
 * parts the harmony is the first part's that writes a chord symbol, read
 * throughout. The chart's own `key:` is not consulted. `options.window` is
 * in seconds. A chart of more than a quarter of a million played slots is
 * read that far.
 */
export function keyFromChart(
	parse: ChartParse,
	options?: Omit<KeyOptions, "duration">,
): ChartKeyRead {
	const { spans, barStarts, duration } = chartChords(parse.bars);
	const read = keyFromChords(spans, { ...options, ...(duration > 0 && { duration }) });
	let b = 0;
	const keys = read.keys.map(({ start, ...at }) => {
		// A bar's start is the sum of the bars before it, which rounding can leave a hair past a
		// window that starts on its bar line: that window starts in this bar, not the one before.
		const reached = start * (1 + SAME_TIME);
		while (b + 1 < barStarts.length && (barStarts[b + 1] ?? 0) <= reached) b++;
		return { bar: parse.bars[b]?.index ?? 1, ...at };
	});
	return { ...read, keys };
}
