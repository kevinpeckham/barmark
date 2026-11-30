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
import type { ChordSpan, Key, Mode } from "../../src/index.js";
import {
	KEY_SURE,
	keyFromChart,
	keyFromChords,
	parseChart,
	parseChord,
	parseHarte,
	parseNoteSet,
	printKey,
} from "../../src/index.js";

const k = (tonic: string, mode: Mode = "major"): Key => ({ tonic, mode });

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
			keys: [{ start: 0, key: k("C") }],
			margin: 0.25,
		});
	});
	test("a minor key takes its major V: Am Dm E Am is A minor", () => {
		// A minor: 4 fit, tonic 2 half again: 5. D minor: Dm 1.5 + Am 2 = 3.5. (5 - 3.5) / 4.
		expect(keyFromChords(row("Am Dm E Am"))).toEqual({
			keys: [{ start: 0, key: k("A", "minor") }],
			margin: 0.375,
		});
	});
	test("sevenths and sixths count by their triad", () => {
		expect(keyFromChords(row("Cmaj7 C6 F6 G7")).keys).toEqual([{ start: 0, key: k("C") }]);
		expect(keyFromChords(row("Am7 Dm7 E7 Am6")).keys).toEqual([{ start: 0, key: k("A", "minor") }]);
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
		expect(read.keys).toEqual([{ start: 0, key: k("G") }]);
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
		expect(keyFromChords(spans).keys).toEqual([{ start: 0, key: k("A", "minor") }]);
	});
});

describe("keyFromChords: what it cannot tell (the margin says so)", () => {
	test("a key and its relative on I IV V vi held alike tie at margin 0", () => {
		expect(keyFromChords(row("C F G Am"))).toEqual({
			keys: [{ start: 0, key: k("C") }],
			margin: 0,
		});
	});
	test("a tie goes to the first key in the order C major, C minor, C# major …: here the relative minor", () => {
		// A major and F# minor both score 4.5; F# minor comes first in that order.
		expect(keyFromChords(row("A D E F#m"))).toEqual({
			keys: [{ start: 0, key: k("F#", "minor") }],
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
		expect(keyFromChords(row("G G C Dsus4")).keys).toEqual([{ start: 0, key: k("G") }]);
	});
});

describe("keyFromChords: changes of key", () => {
	const c = "C C F G";
	const d = "D D G A";
	test("a change that lasts is reported where its window starts", () => {
		// Four windows of ten in C, four in D.
		const read = keyFromChords(row(`${c} ${c} ${d} ${d}`, 5));
		expect(read.keys).toEqual([
			{ start: 0, key: k("C") },
			{ start: 40, key: k("D") },
		]);
		expect(read.margin).toBeCloseTo(0.25, 12);
	});
	test("one window in another key is not a change", () => {
		const read = keyFromChords(row(`${c} ${c} A A D D ${c} ${c}`, 2.5));
		expect(read.keys).toEqual([{ start: 0, key: k("C") }]);
	});
	test("the window is an option: sixteen beats here", () => {
		const read = keyFromChords(row(`${c} ${c} ${c} ${c} ${d} ${d} ${d} ${d}`, 4), { window: 16 });
		expect(read.keys).toEqual([
			{ start: 0, key: k("C") },
			{ start: 64, key: k("D") },
		]);
	});
	test("a cheaper change follows a shorter stay", () => {
		const spans = row(`${c} ${c} A A D D ${c} ${c}`, 2.5);
		expect(keyFromChords(spans, { changeCost: 0.1 }).keys.length).toBeGreaterThan(1);
	});
});

describe("keyFromChords: input it must survive", () => {
	test("no chords, no key", () => {
		expect(keyFromChords([])).toEqual({ keys: [], margin: 0 });
	});
	test("a note set, which has no root, counts for nothing", () => {
		const notes = parseNoteSet("{C4 E4 G4}");
		const spans: ChordSpan[] = notes.ok ? [{ chord: notes.value, start: 0, end: 10 }] : [];
		expect(spans.length).toBe(1);
		expect(keyFromChords(spans)).toEqual({ keys: [], margin: 0 });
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
		expect(read.keys).toEqual([{ start: 0, key: k("C") }]);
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

describe("keyFromChart: a chart's chords in play order", () => {
	const read = (text: string) => keyFromChart(parseChart(text));

	test("a chart with no key line is read from its chords", () => {
		expect(read("| C | C | F | G |\n")).toEqual({ keys: [{ bar: 1, key: k("C") }], margin: 0.25 });
	});
	test("a slot's share of its bar is its time: a hold keeps the chord sounding", () => {
		// Bar 1 is G for three beats and C for one; bars 2 to 4 are G, D, Em.
		const chart = "time: 4/4\n| G / / C | G | D | Em |\n";
		const expected = keyFromChords([
			{ chord: chord("G"), start: 0, end: 3 },
			{ chord: chord("C"), start: 3, end: 4 },
			{ chord: chord("G"), start: 4, end: 8 },
			{ chord: chord("D"), start: 8, end: 12 },
			{ chord: chord("Em"), start: 12, end: 16 },
		]);
		expect(read(chart).margin).toBeCloseTo(expected.margin, 12);
		expect(read(chart).keys).toEqual([{ bar: 1, key: k("G") }]);
	});
	test("a repeat counts each time it is played", () => {
		// Written once each, C F G Am ties; with the C bar played three times C major is clear.
		expect(read("| C | F | G | Am |\n").margin).toBe(0);
		const repeated = read("|: C :| x3\n| F | G | Am |\n");
		expect(repeated.keys).toEqual([{ bar: 1, key: k("C") }]);
		expect(repeated.margin).toBeCloseTo(1 / 6, 12);
	});
	test("N.C., silence and an unknown slot count for nothing, and a hold after them holds nothing", () => {
		expect(read("| N.C. | - | ? | / |\n")).toEqual({ keys: [], margin: 0 });
		expect(read("| C | C | F | G |\n| N.C. | / | - | ? |\n").keys).toEqual([
			{ bar: 1, key: k("C") },
		]);
	});
	test("a change of key is reported at the played bar its window starts in", () => {
		// At 96 a bar of 4/4 is 2.5 s, so four bars are one ten-second window.
		const c = "| C | C | F | G |\n";
		const d = "| D | D | G | A |\n";
		expect(read(`tempo: 96\n${c}${c}${c}${c}${d}${d}${d}${d}`).keys).toEqual([
			{ bar: 1, key: k("C") },
			{ bar: 17, key: k("D") },
		]);
	});
	test("a chart with no tempo is timed at 120: the same change is found a bar early", () => {
		// Bars are 2 s, so the window from 30 s holds bar 16 in C and bars 17 to 20 in D.
		const c = "| C | C | F | G |\n";
		const d = "| D | D | G | A |\n";
		expect(read(`${c}${c}${c}${c}${d}${d}${d}${d}`).keys).toEqual([
			{ bar: 1, key: k("C") },
			{ bar: 16, key: k("D") },
		]);
	});
	test("the tempo counts the meter's beat: 6/8 at 60 is two seconds a bar", () => {
		// Five bars a window: twenty bars in C, twenty in D, the change at bar 21.
		const c = "| C | C | F | G | C |\n";
		const d = "| D | D | G | A | D |\n";
		expect(read(`time: 6/8, tempo: 60\n${c}${c}${c}${c}${d}${d}${d}${d}`).keys).toEqual([
			{ bar: 1, key: k("C") },
			{ bar: 21, key: k("D") },
		]);
	});
	test("the window is in seconds", () => {
		const c = "| C | C | F | G |\n";
		const d = "| D | D | G | A |\n";
		const chart = parseChart(`tempo: 120\n${c}${c}${c}${c}${d}${d}${d}${d}`);
		expect(keyFromChart(chart, { window: 8 }).keys).toEqual([
			{ bar: 1, key: k("C") },
			{ bar: 17, key: k("D") },
		]);
	});
	test("the declared key is not consulted: the chords decide", () => {
		expect(read("key: Bb\n| C | C | F | G |\n").keys).toEqual([{ bar: 1, key: k("C") }]);
	});
	test("in a chart of several parts, a bar is read from the first part that writes a chord there", () => {
		const chart = [
			"part: Vox = Voice, instrument: voice",
			"part: Gtr = Acoustic Guitar",
			"time: 4/4",
			"Vox | {C4} {E4} {G4} {E4} | {C4} / / / | {F4} / / / | {G4} / / / |",
			"Gtr | C | C | F | G |",
			"",
		].join("\n");
		expect(parseChart(chart).diagnostics).toEqual([]);
		expect(read(chart)).toEqual({ keys: [{ bar: 1, key: k("C") }], margin: 0.25 });
	});
	test("an empty chart has no key", () => {
		expect(read("")).toEqual({ keys: [], margin: 0 });
		expect(read("# Only a title\n")).toEqual({ keys: [], margin: 0 });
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
	test("the margin tells the clear reads from the unsure: dominant sevenths on every degree, and chords with no third", () => {
		const unsure = reads.filter((r) => r.read.margin < KEY_SURE).map((r) => r.name);
		expect(unsure).toEqual(["blues-in-f.chart.md", "peaceful-dreams.chart.md"]);
	});
});
