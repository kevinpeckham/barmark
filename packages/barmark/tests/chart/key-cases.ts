/**
 * The cases `keyFromChords` is held to Stem Shovel's rule on: chord runs in
 * the shape the app stores a chord model's output (frames, seconds per
 * frame, a Harte label per run), generated from a seed so the test and
 * `scripts/key-equivalence.ts` build the same ones. No recording's chords
 * are here: the script compares stem-bench's real runs on the VM only.
 */
import type { ChordSpan, KeyOptions } from "../../src/index.js";
import { parseHarte } from "../../src/index.js";

export type KeyRun = { start: number; end: number; label: string };
export type KeyCase = { name: string; frameSec: number; frames: number; runs: KeyRun[] };

/** The chord model's frame: 2048 samples at 22050 Hz. */
const FRAME = 2048 / 22050;
const SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
/** The qualities the chord model writes, a plain major triad having none. */
const QUALITIES = [
	"",
	"",
	"",
	":min",
	":min",
	":7",
	":min7",
	":maj7",
	":sus4",
	":sus2",
	":dim",
	":dim7",
	":hdim7",
	":min6",
	":maj6",
	":aug",
];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];

/** A seeded draw in [0, 1): a Lehmer generator, the same numbers on every machine. The seed is not 0. */
function seeded(seed: number): () => number {
	let state = seed;
	return () => {
		state = (state * 48271) % 2147483647;
		return state / 2147483647;
	};
}

/** A seeded draw past its first twenty: the first draws from a small seed are small. */
function warmed(seed: number): () => number {
	const random = seeded(seed);
	for (let i = 0; i < 20; i++) random();
	return random;
}

const pick = <T>(from: readonly T[], random: () => number) =>
	from[Math.floor(random() * from.length)] as T;

/** The label of the chord a key's scale gives on a degree, sometimes with a seventh, a sixth or a bass. */
function scaleLabel(tonic: number, minor: boolean, names: string[], random: () => number): string {
	const scale = minor ? MINOR : MAJOR;
	const degree = Math.floor(random() * 7);
	const step = (above: number) =>
		((scale[(degree + above) % 7] ?? 0) - (scale[degree] ?? 0) + 12) % 12;
	const small = step(2) === 3;
	const triad = step(4) === 6 ? ":dim" : small ? ":min" : "";
	const coloured = small ? [":min7", ":min6", ":min"] : [":7", ":maj7", ":maj6", ":sus4"];
	const quality = random() < 0.25 ? pick(coloured, random) : triad;
	const bass = random() < 0.08 ? pick(["/3", "/5", "/b7"], random) : "";
	return `${names[(tonic + (scale[degree] ?? 0)) % 12]}${quality}${bass}`;
}

/** A label for a key: mostly a chord of its scale, sometimes no chord, sometimes any chord at all. */
function labelIn(tonic: number, minor: boolean, random: () => number): string {
	const names = random() < 0.7 ? SHARP : FLAT;
	if (random() < 0.06) return pick(["N", "N", "X"], random);
	if (random() < 0.12) return `${pick(names, random)}${pick(QUALITIES, random)}`;
	return scaleLabel(tonic, minor, names, random);
}

/** A song's worth of runs: one key, or two with a change somewhere in the middle, with gaps and stray chords. */
function generated(seed: number): KeyCase {
	const random = warmed(seed);
	const frames = Math.floor(40 + random() * random() * 4200);
	let tonic = Math.floor(random() * 12);
	let minor = random() < 0.4;
	const changeAt = random() < 0.35 ? Math.floor(frames * (0.3 + random() * 0.4)) : -1;
	// A tonic that returns: without it most progressions tie with their relative.
	const home = () => `${(random() < 0.7 ? SHARP : FLAT)[tonic]}${minor ? ":min" : ""}`;
	const runs: KeyRun[] = [];
	let at = random() < 0.3 ? Math.floor(random() * 60) : 0;
	let changed = false;
	while (at < frames) {
		if (!changed && changeAt >= 0 && at >= changeAt) {
			tonic = (tonic + 1 + Math.floor(random() * 11)) % 12;
			minor = random() < 0.4;
			changed = true;
		}
		const end = Math.min(frames, at + 1 + Math.floor(random() * random() * 160));
		runs.push({ start: at, end, label: random() < 0.3 ? home() : labelIn(tonic, minor, random) });
		at = random() < 0.1 ? end + Math.floor(random() * 30) : end;
	}
	return { name: `seed ${seed}`, frameSec: FRAME, frames, runs };
}

const one = (name: string, frames: number, runs: KeyRun[], frameSec = FRAME): KeyCase => ({
	name,
	frameSec,
	frames,
	runs,
});
const cycle = (labels: string[], each: number, times: number): KeyRun[] =>
	Array.from({ length: labels.length * times }, (_, i) => ({
		start: i * each,
		end: (i + 1) * each,
		label: labels[i % labels.length] ?? "N",
	}));

/** Cases written by hand for the edges: nothing to read, one window, ties, a change, a part on the fifth's chords. */
const WRITTEN: KeyCase[] = [
	one("no runs", 500, []),
	one("only N and X", 500, [
		{ start: 0, end: 300, label: "N" },
		{ start: 300, end: 500, label: "X" },
	]),
	one("a label that is not a chord", 300, [{ start: 0, end: 300, label: "Q" }]),
	one("one short chord", 30, [{ start: 4, end: 20, label: "A:min" }]),
	one("under fifteen seconds is one window", 160, cycle(["C", "F", "G", "C"], 40, 1)),
	one("just over fifteen seconds is two", 164, cycle(["C", "F", "G", "C"], 41, 1)),
	one("a relative tie", 1600, cycle(["A", "D", "E", "F#:min"], 50, 8)),
	one("a relative tie, low key", 1600, cycle(["C", "F", "G", "A:min"], 50, 8)),
	one("one four vamp", 1600, cycle(["G", "C"], 100, 8)),
	one("minor with its major five", 1600, cycle(["A:min", "D:min", "E:7", "A:min"], 50, 8)),
	one("a change that lasts", 3200, [
		...cycle(["C", "C", "F", "G"], 50, 8),
		...cycle(["D", "D", "G", "A"], 50, 8).map((r) => ({
			...r,
			start: r.start + 1600,
			end: r.end + 1600,
		})),
	]),
	one("one window elsewhere", 2000, [
		...cycle(["C", "C", "F", "G"], 50, 4),
		{ start: 800, end: 908, label: "F#" },
		...cycle(["C", "C", "F", "G"], 50, 5).map((r) => ({
			...r,
			start: r.start + 908,
			end: r.end + 908,
		})),
	]),
	one("an intro in the parallel major", 2400, [
		...cycle(["D", "G", "A", "D"], 27, 1),
		...cycle(["D:min", "G:min", "A:7", "D:min"], 60, 9).map((r) => ({
			...r,
			start: r.start + 108,
			end: r.end + 108,
		})),
	]),
	one("suspended chords only", 1200, cycle(["D:sus4", "A:sus4", "G:sus2"], 100, 4)),
	one(
		"a long silence then chords",
		3000,
		cycle(["E", "A", "B:7", "E"], 60, 5).map((r) => ({
			...r,
			start: r.start + 1700,
			end: r.end + 1700,
		})),
	),
	one("a second a frame", 240, cycle(["Bb", "Eb", "F:7", "Bb"], 15, 4), 1),
	one(
		"a frame of a third of a second",
		700,
		cycle(["F#:min", "B:min", "C#:7", "F#:min"], 25, 7),
		1 / 3,
	),
];

export const KEY_CASES: KeyCase[] = [
	...WRITTEN,
	...Array.from({ length: 140 }, (_, i) => generated(i + 1)),
];

/** A case as `keyFromChords` takes it: each readable label a span in seconds, the recording's length the duration. */
export function inputOf(c: KeyCase): { spans: ChordSpan[]; options: KeyOptions } {
	const spans: ChordSpan[] = [];
	for (const run of c.runs) {
		const chord = parseHarte(run.label);
		if (!chord || chord === "N" || chord === "X") continue;
		spans.push({ chord, start: run.start * c.frameSec, end: run.end * c.frameSec });
	}
	return { spans, options: { duration: c.frames * c.frameSec } };
}
