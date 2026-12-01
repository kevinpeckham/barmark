/**
 * The key read from chords: `keyFromChords` over timed chords, and
 * `keyFromChart` over a chart's play order. Every expected number here is
 * worked by hand from the rule (a chord's time counts for each key whose
 * scale holds its triad, the tonic triad half as much again, a minor key
 * takes its major V); `key-equivalence.test.ts` holds the arithmetic to
 * Stem Shovel's.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import type { ChordSpan, Key, LabelRun, Mode } from "../../src/index.js";
import {
	KEY_SURE,
	keyFromChart,
	keyFromChords,
	keyFromLabels,
	parseChart,
	parseChord,
	parseHarte,
	parseNoteSet,
	printKey,
} from "../../src/index.js";
import { inputOf, KEY_CASES } from "./key-cases.js";

const k = (tonic: string, mode: Mode = "major"): Key => ({ tonic, mode });
const finite = (margin: number) => Number.isFinite(margin) && margin >= 0;
/** What is read where there are no chords. */
const NONE = { keys: [], home: null, homeMargin: 0, homeRunnerUp: null, margin: 0 };

const chord = (text: string) => {
	const read = parseChord(text);
	if (!read.ok) throw new Error(`not a chord: ${text}`);
	return read.value;
};

/** Chords one after another, each `each` long, from 0. */
const row = (symbols: string, each = 10): ChordSpan[] =>
	symbols
		.split(" ")
		.map((symbol, i) => ({ chord: chord(symbol), start: i * each, end: (i + 1) * each }));

describe("keyFromChords: one key", () => {
	test("a tonic held longest is clear: C C F G is C major by a quarter of the chord time", () => {
		// C major: 4 chords fit, the tonic's 2 count half again: 5. A minor: 4. (5 - 4) / 4.
		expect(keyFromChords(row("C C F G"))).toEqual({
			keys: [{ start: 0, key: k("C"), margin: 0.25, runnerUp: k("A", "minor") }],
			home: k("C"),
			homeMargin: 0.25,
			homeRunnerUp: k("A", "minor"),
			margin: 0.25,
		});
	});
	test("a minor key takes its major V: Am Dm E Am is A minor", () => {
		// A minor: 4 fit, tonic 2 half again: 5. D minor: Dm 1.5 + Am 2 = 3.5. (5 - 3.5) / 4.
		expect(keyFromChords(row("Am Dm E Am"))).toEqual({
			keys: [{ start: 0, key: k("A", "minor"), margin: 0.375, runnerUp: k("D", "minor") }],
			home: k("A", "minor"),
			homeMargin: 0.375,
			homeRunnerUp: k("D", "minor"),
			margin: 0.375,
		});
	});
	test("sevenths and sixths count by their triad", () => {
		expect(keyFromChords(row("Cmaj7 C6 F6 G7")).keys).toMatchObject([{ start: 0, key: k("C") }]);
		expect(keyFromChords(row("Am7 Dm7 E7 Am6")).keys).toMatchObject([
			{ start: 0, key: k("A", "minor") },
		]);
	});
	test("the bass under a chord says nothing: C/E is C", () => {
		expect(keyFromChords(row("C/E C F/A G/B"))).toEqual(keyFromChords(row("C C F G")));
	});
	test("the key is spelled with the fewest accidentals", () => {
		expect(keyFromChords(row("Db Db Gb Ab")).keys[0]?.key).toEqual(k("Db"));
		expect(keyFromChords(row("C# C# F# G#")).keys[0]?.key).toEqual(k("Db"));
		expect(keyFromChords(row("G#m C#m D# G#m")).keys[0]?.key).toEqual(k("G#", "minor"));
		expect(keyFromChords(row("Bbm Ebm F Bbm")).keys[0]?.key).toEqual(k("Bb", "minor"));
	});
	test("time is what counts, not how many chords: a long tonic outweighs passing chords", () => {
		const spans: ChordSpan[] = [
			{ chord: chord("G"), start: 0, end: 6 },
			{ chord: chord("C"), start: 6, end: 7 },
			{ chord: chord("D"), start: 7, end: 8 },
			{ chord: chord("Em"), start: 8, end: 9 },
		];
		// G major: 9 fit + 3 for the tonic = 12. E minor: 9 + 0.5 = 9.5. (12 - 9.5) / 9.
		const read = keyFromChords(spans);
		expect(read.keys).toMatchObject([{ start: 0, key: k("G") }]);
		expect(read.margin).toBeCloseTo(2.5 / 9, 12);
	});
	test("a Harte label's reading is a chord too", () => {
		const h = (label: string) => {
			const read = parseHarte(label);
			if (!read || read === "N" || read === "X") throw new Error(label);
			return read;
		};
		const spans = ["A:min7", "D:min", "E:7", "A:min"].map((label, i) => ({
			chord: h(label),
			start: i * 10,
			end: (i + 1) * 10,
		}));
		expect(keyFromChords(spans).keys).toMatchObject([{ start: 0, key: k("A", "minor") }]);
	});
});

describe("keyFromChords: what it cannot tell (the margin says so)", () => {
	test("a key and its relative on I IV V vi held alike tie at margin 0", () => {
		expect(keyFromChords(row("C F G Am"))).toEqual({
			keys: [{ start: 0, key: k("C"), margin: 0, runnerUp: k("A", "minor") }],
			home: k("C"),
			homeMargin: 0,
			homeRunnerUp: k("A", "minor"),
			margin: 0,
		});
	});
	test("a tie goes to the first key in the order C major, C minor, C# major …: here the relative minor", () => {
		// A major and F# minor both score 4.5; F# minor comes first in that order.
		expect(keyFromChords(row("A D E F#m"))).toEqual({
			keys: [{ start: 0, key: k("F#", "minor"), margin: 0, runnerUp: k("A") }],
			home: k("F#", "minor"),
			homeMargin: 0,
			homeRunnerUp: k("A"),
			margin: 0,
		});
	});
	test("chords with no third place no key: E5 A5 B5 is a tie among every scale holding them", () => {
		const read = keyFromChords(row("E5 A5 B5 E5"));
		expect(read.margin).toBe(0);
		expect(read.margin).toBeLessThan(KEY_SURE);
	});
	test("a suspended chord counts as its root and fifth", () => {
		// Dsus4 (D G A) by its root and fifth fits G major; D A alone would fit it too.
		expect(keyFromChords(row("G G C Dsus4")).keys).toMatchObject([{ start: 0, key: k("G") }]);
	});
});

describe("keyFromChords: changes of key", () => {
	const c = "C C F G";
	const d = "D D G A";
	test("a change that lasts is reported where its window starts", () => {
		// Four windows of ten in C, four in D.
		const read = keyFromChords(row(`${c} ${c} ${d} ${d}`, 5));
		expect(read.keys).toMatchObject([
			{ start: 0, key: k("C") },
			{ start: 40, key: k("D") },
		]);
		expect(read.margin).toBeCloseTo(0.25, 12);
	});
	test("one window in another key is not a change", () => {
		const read = keyFromChords(row(`${c} ${c} A A D D ${c} ${c}`, 2.5));
		expect(read.keys).toMatchObject([{ start: 0, key: k("C") }]);
	});
	test("the window is an option: sixteen beats here", () => {
		const read = keyFromChords(row(`${c} ${c} ${c} ${c} ${d} ${d} ${d} ${d}`, 4), { window: 16 });
		expect(read.keys).toMatchObject([
			{ start: 0, key: k("C") },
			{ start: 64, key: k("D") },
		]);
	});
	test("a cheaper change follows a shorter stay", () => {
		const spans = row(`${c} ${c} A A D D ${c} ${c}`, 2.5);
		expect(keyFromChords(spans, { changeCost: 0.1 }).keys.length).toBeGreaterThan(1);
	});
});

describe("keyFromChords: the home key, one answer for the whole of the music", () => {
	const times = (symbols: string, n: number) => Array.from({ length: n }, () => symbols).join(" ");
	const names = (spans: ChordSpan[], options?: Parameters<typeof keyFromChords>[1]) => {
		const read = keyFromChords(spans, options);
		return { keys: read.keys.map((at) => `${at.start} ${printKey(at.key)}`), home: read.home };
	};

	test("music that stays put is at home in its one key", () => {
		expect(keyFromChords(row("C C F G")).home).toEqual(k("C"));
		expect(keyFromChords(row("Am Dm E Am")).home).toEqual(k("A", "minor"));
	});
	test("an intro in another key does not decide it: 40 seconds in E♭, then two minutes in G", () => {
		expect(names(row(`Eb Ab Bb Eb ${times("G C D G", 3)}`))).toEqual({
			keys: ["0 Eb", "40 G"],
			home: k("G"),
		});
	});
	test("nor does a last chorus a step up: two minutes in C, then 40 seconds in D", () => {
		expect(names(row(`${times("C F G C", 3)} D G A D`))).toEqual({
			keys: ["0 C", "120 D"],
			home: k("C"),
		});
	});
	test("a key the music comes back to counts every time it is held: C for 40, A for 50, C for 40 is C", () => {
		expect(names(row("C F G C A D E A E C F G C"))).toEqual({
			keys: ["0 C", "40 A", "90 C"],
			home: k("C"),
		});
	});
	test("of three keys the one held longest, though the others together outlast it: E♭ for 40, G for 30, A for 30", () => {
		expect(names(row("Eb Ab Bb Eb G D G A E A"))).toEqual({
			keys: ["0 Eb", "40 G", "70 A"],
			home: k("Eb"),
		});
	});
	test("times a detector adds up, a fifth of a second at a time, tie like whole ones", () => {
		let t = 0;
		const run = (symbols: string) => {
			const spans: ChordSpan[] = [];
			for (const symbol of symbols.split(" "))
				for (let n = 0; n < 50; n++) {
					spans.push({ chord: chord(symbol), start: t, end: t + 0.2 });
					t += 0.2;
				}
			return spans;
		};
		const read = keyFromChords([...run("F# B C# F#"), ...run("C F G C")]);
		expect(read.keys.map((at) => printKey(at.key))).toEqual(["F#", "C"]);
		expect(read.home).toEqual(k("F#"));
	});
	test("two keys held as long: the one the music is in first", () => {
		expect(names(row("C F G C F# B C# F#"))).toEqual({ keys: ["0 C", "40 F#"], home: k("C") });
		expect(names(row("F# B C# F# C F G C"))).toEqual({ keys: ["0 F#", "40 C"], home: k("F#") });
	});
	test("chord time decides, not time on the clock: 40 seconds of chords in C outweigh 20 in A and the four minutes of silence after them", () => {
		const later = row("A D E A", 5).map((s) => ({ ...s, start: s.start + 40, end: s.end + 40 }));
		expect(names([...row("C F G C"), ...later], { duration: 300 })).toEqual({
			keys: ["0 C", "40 A"],
			home: k("C"),
		});
	});
	test("no chords, no home", () => {
		expect(keyFromChords([]).home).toBeNull();
		expect(keyFromChords(row("C F G").map((s) => ({ ...s, end: s.start }))).home).toBeNull();
	});
	test("the home key is always one of the keys read", () => {
		for (const symbols of [
			"C C F G",
			"Eb Ab Bb Eb G C D G G C D G",
			"C5 G5 D5 A5",
			"C F G C F# B C# F#",
		]) {
			const read = keyFromChords(row(symbols));
			expect(read.keys.map((at) => at.key)).toContainEqual(read.home as Key);
		}
	});
});

describe("keyFromChords: how sure each key is, and the key next to it", () => {
	const times = (symbols: string, n: number) => Array.from({ length: n }, () => symbols).join(" ");
	/** Forty seconds of a four-chord pattern, every ten-second window holding all four alike. */
	const forty = (symbols: string, from: number): ChordSpan[] =>
		row(times(symbols, 4), 2.5).map((s) => ({ ...s, start: s.start + from, end: s.end + from }));

	test("each key carries its own margin and the key that came next on its chords", () => {
		// C F G Am: C major 4.5 of 4, A minor 4.5: a tie, which the first of the two in the rule's
		// order takes. Eb Ab Bb Eb: E♭ major 5 of 4, C minor 4: clear by a quarter.
		const read = keyFromChords([...forty("C F G Am", 0), ...forty("Eb Ab Bb Eb", 40)]);
		expect(read.keys).toEqual([
			{ start: 0, key: k("C"), margin: 0, runnerUp: k("A", "minor") },
			{ start: 40, key: k("Eb"), margin: 0.25, runnerUp: k("C", "minor") },
		]);
	});
	test("`margin` is the least certain key's, and `homeMargin` the home key's own", () => {
		// The tie is in the intro; the two minutes after it are clear, and they are home.
		const read = keyFromChords([
			...forty("C F G Am", 0),
			...forty("Eb Ab Bb Eb", 40),
			...forty("Eb Ab Bb Eb", 80),
		]);
		expect(read.home).toEqual(k("Eb"));
		expect([read.margin, read.homeMargin, read.homeRunnerUp]).toEqual([0, 0.25, k("C", "minor")]);
	});
	test("a home key held in more than one stretch is as sure as all of its chords together", () => {
		// C for 40 seconds in a tie with A minor, F♯ for 40, C again for 40 and clear by a quarter:
		// over both stretches C major has 9.5 of 8 and A minor 8.5, an eighth between them.
		const read = keyFromChords([
			...forty("C F G Am", 0),
			...forty("F# B C# F#", 40),
			...forty("C C F G", 80),
		]);
		expect(read.keys.map((at) => [at.start, printKey(at.key), at.margin])).toEqual([
			[0, "C", 0],
			[40, "F#", 0.25],
			[80, "C", 0.25],
		]);
		expect([read.home, read.homeMargin, read.homeRunnerUp, read.margin]).toEqual([
			k("C"),
			0.125,
			k("A", "minor"),
			0,
		]);
	});
	test("music in one key: the home key's margin and runner-up are that key's", () => {
		const read = keyFromChords(row("G G C D"));
		expect(read.keys).toEqual([{ start: 0, key: k("G"), margin: 0.25, runnerUp: k("E", "minor") }]);
		expect([read.homeMargin, read.homeRunnerUp]).toEqual([0.25, k("E", "minor")]);
	});
	test("of several keys as good behind it, the runner-up is the first in the rule's order", () => {
		// One C chord: C major has 1.5, and D minor, E minor, F major, G major and A minor 1 each.
		// D minor comes first in the order C major, C minor, C♯ major, C♯ minor, D major, D minor …
		expect(keyFromChords(row("C")).keys).toEqual([
			{ start: 0, key: k("C"), margin: 0.5, runnerUp: k("D", "minor") },
		]);
	});
	test("no chords: no margin and no runner-up", () => {
		expect(keyFromChords([])).toEqual(NONE);
	});
	test("over the seeded cases: `margin` is the least of the keys' margins, none is under 0, and a runner-up is never the key itself", () => {
		for (const c of KEY_CASES) {
			const { spans, options } = inputOf(c);
			const read = keyFromChords(spans, options);
			const margins = read.keys.map((at) => at.margin);
			expect([c.name, read.margin]).toEqual([c.name, margins.length ? Math.min(...margins) : 0]);
			expect(margins.every(finite)).toBe(true);
			expect(read.keys.every((at) => printKey(at.key) !== printKey(at.runnerUp))).toBe(true);
			expect(finite(read.homeMargin)).toBe(true);
			expect(read.homeRunnerUp === null).toBe(read.home === null);
			const [only] = read.keys;
			if (only && read.keys.length === 1)
				expect([c.name, read.homeMargin, read.homeRunnerUp]).toEqual([
					c.name,
					only.margin,
					only.runnerUp,
				]);
		}
	});
});

describe("keyFromLabels: a chord detector's runs, a Harte label each", () => {
	/** Runs one after another, each `each` long, from 0. */
	const runs = (labels: string, each = 10): LabelRun[] =>
		labels.split(" ").map((label, i) => ({ label, start: i * each, end: (i + 1) * each }));

	test("labels are read as Harte writes them, and the key is the one their chords give", () => {
		expect(keyFromLabels(runs("C:maj C F:maj6 G:7"))).toEqual(keyFromChords(row("C C F6 G7")));
		expect(keyFromLabels(runs("A:min7 D:min E:7 A:min")).home).toEqual(k("A", "minor"));
	});
	test("`step` is what one unit of the runs is worth: frames in, seconds out", () => {
		// A chord model's frame is 2048 samples at 22050 Hz, and 27 of them about two and a half
		// seconds: sixteen chords in E♭ end a little past forty seconds, where G begins.
		const step = 2048 / 22050;
		const pattern = "Eb:maj Ab:maj Bb:maj Eb:maj ".repeat(4) + "G:maj C:maj D:maj G:maj ".repeat(4);
		const frames = runs(pattern.trim(), 27);
		const read = keyFromLabels(frames, { step, duration: 32 * 27 * step });
		const symbols = "Eb Ab Bb Eb ".repeat(4) + "G C D G ".repeat(4);
		const spans = row(symbols.trim(), 27).map((s) => ({
			...s,
			start: s.start * step,
			end: s.end * step,
		}));
		expect(read).toEqual(keyFromChords(spans, { duration: 32 * 27 * step }));
		expect(read.keys.map((at) => [at.start, printKey(at.key)])).toEqual([
			[0, "Eb"],
			[40, "G"],
		]);
		expect(keyFromLabels(frames).keys.map((at) => at.start)).toEqual([0, 430]);
	});
	test("every seeded case reads as its spans do, so the equivalence with the app holds for runs", () => {
		for (const c of KEY_CASES) {
			const { spans, options } = inputOf(c);
			const read = keyFromLabels(c.runs, { step: c.frameSec, duration: c.frames * c.frameSec });
			expect([c.name, read]).toEqual([c.name, keyFromChords(spans, options)]);
		}
	});
	test("no chord (N), an unknown chord (X) and a label that is not Harte's count for nothing", () => {
		const good = runs("C:maj C:maj F:maj G:maj");
		const noise: LabelRun[] = [
			{ label: "N", start: 0, end: 40 },
			{ label: "X", start: 0, end: 40 },
			{ label: "H:maj", start: 0, end: 40 },
			{ label: "F#:nonsense", start: 0, end: 40 },
			{ label: "", start: 0, end: 40 },
		];
		expect(keyFromLabels([...noise, ...good])).toEqual(keyFromLabels(good));
		expect(keyFromLabels(noise)).toEqual(NONE);
	});
	test("data that is not what the types say is skipped, never thrown on", () => {
		const good = runs("C:maj C:maj F:maj G:maj");
		const junk = [
			null,
			7,
			{ label: 7, start: 0, end: 40 },
			{ label: "F#:maj", start: "0", end: 40 },
			{ label: "F#:maj", start: 0 },
			{ start: 0, end: 40 },
		] as unknown as LabelRun[];
		expect(keyFromLabels([...junk, ...good])).toEqual(keyFromLabels(good));
		expect(keyFromLabels(null as unknown as LabelRun[])).toEqual(NONE);
		expect(keyFromLabels(good, null as unknown as undefined)).toEqual(keyFromLabels(good));
		for (const step of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, "2"])
			expect(keyFromLabels(good, { step: step as number })).toEqual(keyFromLabels(good));
	});
	test("a label of a megabyte is not a chord, and a hundred thousand runs are read in bounded time", () => {
		const long = `C:(${"3,".repeat(500_000)}5)`;
		const many: LabelRun[] = Array.from({ length: 100_000 }, (_, i) => ({
			label: i % 2 ? "G:7" : "C:maj",
			start: i,
			end: i + 1,
		}));
		const started = performance.now();
		const read = keyFromLabels([{ label: long, start: 0, end: 100_000 }, ...many], { step: 0.1 });
		expect(performance.now() - started).toBeLessThan(3000);
		expect(read).toEqual(keyFromLabels(many, { step: 0.1 }));
		expect(read.home).toEqual(k("C"));
	});
});

describe("keyFromChords: input it must survive", () => {
	test("no chords, no key", () => {
		expect(keyFromChords([])).toEqual(NONE);
	});
	test("a note set, which has no root, counts for nothing", () => {
		const notes = parseNoteSet("{C4 E4 G4}");
		const spans: ChordSpan[] = notes.ok ? [{ chord: notes.value, start: 0, end: 10 }] : [];
		expect(spans.length).toBe(1);
		expect(keyFromChords(spans)).toEqual(NONE);
	});
	test("spans that are not a stretch of time are skipped", () => {
		const good = row("C C F G");
		const bad: ChordSpan[] = [
			{ chord: chord("F#"), start: Number.NaN, end: 5 },
			{ chord: chord("F#"), start: 5, end: 5 },
			{ chord: chord("F#"), start: 9, end: 2 },
			{ chord: chord("F#"), start: 0, end: Number.POSITIVE_INFINITY },
			{ chord: chord("F#"), start: -40, end: -20 },
		];
		expect(keyFromChords([...bad, ...good])).toEqual(keyFromChords(good));
	});
	test("a chord whose root is not a note name is skipped, not thrown on", () => {
		const good = row("C C F G");
		const odd: ChordSpan = { chord: { root: "H", intervals: [] }, start: 0, end: 30 };
		expect(keyFromChords([odd, ...good])).toEqual(keyFromChords(good));
	});
	test("options that are not positive numbers fall back to the defaults", () => {
		const spans = row("C C F G");
		for (const window of [0, -3, Number.NaN, Number.POSITIVE_INFINITY])
			expect(keyFromChords(spans, { window })).toEqual(keyFromChords(spans));
		expect(keyFromChords(spans, { changeCost: Number.NaN, tonicBonus: -1 })).toEqual(
			keyFromChords(spans),
		);
	});
	test("a span a year long does not make a year of windows", () => {
		const started = performance.now();
		const read = keyFromChords([{ chord: chord("C"), start: 0, end: 1e12 }]);
		expect(read.keys).toMatchObject([{ start: 0, key: k("C") }]);
		expect(performance.now() - started).toBeLessThan(2000);
	});
	test("a hundred thousand short chords are read in time linear in their number", () => {
		const symbols = ["C", "F", "G", "Am"];
		const spans = (n: number): ChordSpan[] =>
			Array.from({ length: n }, (_, i) => ({
				chord: chord(symbols[i % 4] ?? "C"),
				start: i,
				end: i + 1,
			}));
		const time = (n: number) => {
			const input = spans(n);
			const started = performance.now();
			keyFromChords(input);
			return performance.now() - started;
		};
		time(2_000);
		const small = Math.max(time(10_000), 1);
		const large = time(100_000);
		expect(large / small).toBeLessThan(40);
	});
});

describe("keyFromChords: review of 2026-11-30", () => {
	test("the margin is a number from 0 up, however large the times and options", () => {
		const c = chord("C");
		const g = chord("G");
		const reads = [
			keyFromChords([{ chord: c, start: 0, end: 1.5e308 }]),
			keyFromChords([
				{ chord: c, start: 0, end: 1.7e308 },
				{ chord: g, start: 0, end: 1.7e308 },
			]),
			keyFromChords(
				[
					{ chord: c, start: 0, end: 30 },
					{ chord: g, start: 30, end: 60 },
				],
				{ tonicBonus: 1e308 },
			),
			keyFromChords([{ chord: c, start: 0, end: 3e5 }], { tonicBonus: 1e308, changeCost: 1e308 }),
		];
		expect(reads.map((r) => finite(r.margin))).toEqual([true, true, true, true]);
		expect(reads.map((r) => r.keys.length > 0)).toEqual([true, true, true, true]);
	});
	test("data that is not what the types say is skipped, not thrown on", () => {
		const good = row("C C F G");
		const junk = [
			null,
			{},
			{ chord: null, start: 0, end: 9 },
			{ chord: { root: "C" }, start: 0, end: 9 },
			{ chord: { root: 7, intervals: [] }, start: 0, end: 9 },
			{ chord: { root: "F#", intervals: "no" }, start: 0, end: 9 },
			{ chord: { root: "F#", intervals: [null, 3] }, start: "0", end: 9 },
		] as unknown as ChordSpan[];
		expect(keyFromChords([...junk, ...good])).toEqual(keyFromChords(good));
		expect(keyFromChords(null as unknown as ChordSpan[])).toEqual(NONE);
		expect(keyFromChords(good, null as unknown as undefined)).toEqual(keyFromChords(good));
	});
	test("the music ends at `duration`: chords past it are not read, as in the app", () => {
		const read = keyFromChords(row("C C F G F# F# B C#"), { duration: 40 });
		expect(read).toEqual(keyFromChords(row("C C F G"), { duration: 40 }));
		expect(read.keys).toMatchObject([{ start: 0, key: k("C") }]);
	});
	test("thousands of chords sounding at once over hours are read in bounded time", () => {
		const spans: ChordSpan[] = Array.from({ length: 3000 }, (_, i) => ({
			chord: chord(i % 2 ? "G" : "C"),
			start: 0,
			end: 655_360,
		}));
		const started = performance.now();
		const read = keyFromChords(spans);
		expect(performance.now() - started).toBeLessThan(3000);
		expect(read.keys.length).toBe(1);
		expect(finite(read.margin)).toBe(true);
	});
});

describe("keyFromChart: a chart's chords in play order", () => {
	const read = (text: string) => keyFromChart(parseChart(text));

	test("a chart with no key line is read from its chords", () => {
		expect(read("| C | C | F | G |\n")).toEqual({
			keys: [{ bar: 1, key: k("C"), margin: 0.25, runnerUp: k("A", "minor") }],
			home: k("C"),
			homeMargin: 0.25,
			homeRunnerUp: k("A", "minor"),
			margin: 0.25,
		});
	});
	test("a slot's share of its bar is its time: a hold keeps the chord sounding", () => {
		// Bar 1 is G for three beats and C for one; bars 2 to 4 are G, D, Em. At 120 a beat is half a second.
		const chart = "time: 4/4\n| G / / C | G | D | Em |\n";
		const expected = keyFromChords([
			{ chord: chord("G"), start: 0, end: 1.5 },
			{ chord: chord("C"), start: 1.5, end: 2 },
			{ chord: chord("G"), start: 2, end: 4 },
			{ chord: chord("D"), start: 4, end: 6 },
			{ chord: chord("Em"), start: 6, end: 8 },
		]);
		expect(read(chart).margin).toBeCloseTo(expected.margin, 12);
		expect(read(chart).keys).toMatchObject([{ bar: 1, key: k("G") }]);
	});
	test("a repeat counts each time it is played", () => {
		// Written once each, C F G Am ties; with the C bar played three times C major is clear.
		expect(read("| C | F | G | Am |\n").margin).toBe(0);
		const repeated = read("|: C :| x3\n| F | G | Am |\n");
		expect(repeated.keys).toMatchObject([{ bar: 1, key: k("C") }]);
		expect(repeated.margin).toBeCloseTo(1 / 6, 12);
	});
	test("N.C., silence and an unknown slot count for nothing, and a hold after them holds nothing", () => {
		expect(read("| N.C. | - | ? | / |\n")).toEqual(NONE);
		expect(read("| C | C | F | G |\n| N.C. | / | - | ? |\n").keys).toMatchObject([
			{ bar: 1, key: k("C") },
		]);
	});
	test("a change of key is reported at the played bar its window starts in", () => {
		// At 96 a bar of 4/4 is 2.5 s, so four bars are one ten-second window.
		const c = "| C | C | F | G |\n";
		const d = "| D | D | G | A |\n";
		expect(read(`tempo: 96\n${c}${c}${c}${c}${d}${d}${d}${d}`).keys).toMatchObject([
			{ bar: 1, key: k("C") },
			{ bar: 17, key: k("D") },
		]);
	});
	test("a chart with no tempo is timed at 120: the same change is found a bar early", () => {
		// Bars are 2 s, so the window from 30 s holds bar 16 in C and bars 17 to 20 in D.
		const c = "| C | C | F | G |\n";
		const d = "| D | D | G | A |\n";
		expect(read(`${c}${c}${c}${c}${d}${d}${d}${d}`).keys).toMatchObject([
			{ bar: 1, key: k("C") },
			{ bar: 16, key: k("D") },
		]);
	});
	test("the tempo counts the meter's beat: 6/8 at 60 is two seconds a bar", () => {
		// Five bars a window: twenty bars in C, twenty in D, the change at bar 21.
		const c = "| C | C | F | G | C |\n";
		const d = "| D | D | G | A | D |\n";
		expect(read(`time: 6/8, tempo: 60\n${c}${c}${c}${c}${d}${d}${d}${d}`).keys).toMatchObject([
			{ bar: 1, key: k("C") },
			{ bar: 21, key: k("D") },
		]);
	});
	test("the window is in seconds", () => {
		const c = "| C | C | F | G |\n";
		const d = "| D | D | G | A |\n";
		const chart = parseChart(`tempo: 120\n${c}${c}${c}${c}${d}${d}${d}${d}`);
		expect(keyFromChart(chart, { window: 8 }).keys).toMatchObject([
			{ bar: 1, key: k("C") },
			{ bar: 17, key: k("D") },
		]);
	});
	test("the declared key is not consulted: the chords decide", () => {
		expect(read("key: Bb\n| C | C | F | G |\n").keys).toMatchObject([{ bar: 1, key: k("C") }]);
	});
	test("in a chart of several parts, the harmony is the first part's that writes chord symbols", () => {
		const chart = [
			"part: Vox = Voice, instrument: voice",
			"part: Gtr = Acoustic Guitar",
			"time: 4/4",
			"Vox | {C4} {E4} {G4} {E4} | {C4} / / / | {F4} / / / | {G4} / / / |",
			"Gtr | C | C | F | G |",
			"",
		].join("\n");
		expect(parseChart(chart).diagnostics).toEqual([]);
		expect(read(chart)).toMatchObject({
			keys: [{ bar: 1, key: k("C") }],
			home: k("C"),
			margin: 0.25,
		});
	});
	test("that part is read throughout: its hold is not another part's chord", () => {
		const chart = [
			"part: Gtr = Acoustic Guitar",
			"part: Pno = Piano",
			"time: 4/4",
			"Gtr | C | / | F | G |",
			"Pno | C | F#m | F | G |",
			"",
		].join("\n");
		expect(parseChart(chart).diagnostics).toEqual([]);
		expect(read(chart)).toEqual(read("time: 4/4\n| C | / | F | G |\n"));
		expect(read(chart).margin).toBe(0.25);
	});
	test("a bar of thousands of slots played ten thousand times is read in bounded time and memory", () => {
		const parse = parseChart(`|: ${"C D ".repeat(1000)}:| x10000\n| G |\n`);
		expect(parse.bars.length).toBeGreaterThan(9000);
		const started = performance.now();
		const got = keyFromChart(parse);
		expect(performance.now() - started).toBeLessThan(3000);
		expect(got.keys.length).toBeGreaterThan(0);
		expect(got.keys[0]?.bar).toBe(1);
	});
	test("a chord repeated bar after bar is one stretch of time", () => {
		expect(read("|: C :| x200\n| F | G |\n")).toEqual(read(`${"| C |\n".repeat(200)}| F | G |\n`));
		expect(read("|: C :| x200\n| F | G |\n").keys).toMatchObject([{ bar: 1, key: k("C") }]);
	});
	test("a key that changes on a bar line is named from that bar, whatever rounding the bars' lengths add up to", () => {
		// A window starts every ten seconds exactly; a bar's start is the sum of the bars before it,
		// and at these tempos that sum lands a hair past the window's start.
		const bars = (symbol: string, n: number) => `${`| ${symbol} |\n`.repeat(n)}`;
		for (const [tempo, each] of [
			[100, 100],
			[72, 60],
			[133, 133],
			[90, 105],
			[120, 100],
		] as const) {
			const got = read(`tempo: ${tempo}\ntime: 4/4\n${bars("C", each)}${bars("F#", each)}`);
			expect([tempo, got.keys.map((at) => [at.bar, printKey(at.key)])]).toEqual([
				tempo,
				[
					[1, "C"],
					[each + 1, "F#"],
				],
			]);
		}
	});
	test("a window that starts inside a bar names that bar, not the next one", () => {
		// 4/4 at 80 is three seconds a bar. F# begins at bar 23 (66 seconds); the first window that
		// is F#'s starts at 70 seconds, a second into bar 24.
		const chart = `tempo: 80\ntime: 4/4\n${"| C |\n".repeat(22)}${"| F# |\n".repeat(40)}`;
		expect(read(chart).keys).toMatchObject([
			{ bar: 1, key: k("C") },
			{ bar: 24, key: k("F#") },
		]);
	});
	test("an empty chart has no key", () => {
		expect(read("")).toEqual(NONE);
		expect(read("# Only a title\n")).toEqual(NONE);
	});
});

describe("keyFromChart: the home key", () => {
	test("a chart with an intro in another key is at home in the key of the rest", () => {
		const chart =
			"tempo: 120\n## Intro\n| Eb | Ab | Bb | Eb | Eb | Ab | Bb | Eb | Eb | Ab |\n" +
			"## Verse x4\n| G | C | D | G | G | C | D | G | G | C | D | G |\n";
		const read = keyFromChart(parseChart(chart));
		expect(read.keys).toMatchObject([
			{ bar: 1, key: k("Eb") },
			{ bar: 11, key: k("G") },
		]);
		expect(read.home).toEqual(k("G"));
	});
	test("a chart with no chords has none", () => {
		expect(keyFromChart(parseChart("| N.C. | N.C. |\n")).home).toBeNull();
	});
	test("two keys held as long are a tie whatever the tempo: sums that differ only by rounding do not decide it", () => {
		// At 72 the bars' lengths do not add up exactly: C is held 80 seconds and F# 80.00000000000003.
		const bars = (symbols: string, n: number) =>
			Array.from({ length: n }, () => `| ${symbols} |`).join("\n");
		for (const [tempo, each] of [
			[72, 6],
			[60, 5],
			[100, 9],
			[133, 11],
		] as const) {
			const chart = `tempo: ${tempo}\n${bars("C | F | G | C", each)}\n${bars("F# | B | C# | F#", each)}\n`;
			const read = keyFromChart(parseChart(chart));
			expect([tempo, read.keys.map((at) => printKey(at.key)), read.home]).toEqual([
				tempo,
				["C", "F#"],
				k("C"),
			]);
		}
	});
});

describe("keyFromChart: the repository's example charts", () => {
	const dir = new URL("../../../../examples/", import.meta.url);
	const reads = readdirSync(dir)
		.filter((name) => name.endsWith(".chart.md"))
		.sort()
		.map((name) => {
			const parse = parseChart(readFileSync(new URL(name, dir), "utf8"));
			return { name, declared: parse.bars[0]?.key ?? null, read: keyFromChart(parse) };
		});

	test("every example reads as one key, the key it declares", () => {
		expect(reads.length).toBeGreaterThanOrEqual(7);
		for (const { name, declared, read } of reads)
			expect([name, read.keys.map((at) => `${at.bar} ${printKey(at.key)}`)]).toEqual([
				name,
				[`1 ${declared ? printKey(declared) : "no key"}`],
			]);
	});
	test("every example is at home in the key it declares", () => {
		for (const { name, declared, read } of reads)
			expect([name, read.home]).toEqual([name, declared]);
	});
	test("the margin tells the clear reads from the unsure: dominant sevenths on every degree, and chords with no third", () => {
		const unsure = reads.filter((r) => r.read.margin < KEY_SURE).map((r) => r.name);
		expect(unsure).toEqual(["blues-in-f.chart.md", "peaceful-dreams.chart.md"]);
	});
});
