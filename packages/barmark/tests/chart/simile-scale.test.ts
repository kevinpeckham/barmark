/**
 * A written `%` plays the bar before it again: every `%` after one written
 * bar shares one copy of its slots, so a chart's parse costs its written
 * size plus its played bars, never their product (one bar of 20,000
 * chords then 5,000 `%`, 60 KB, took about 20 s and 2 GB).
 */
import { describe, expect, test } from "bun:test";
import { growth, TIMING_TIMEOUT } from "../../../../test-support/growth.js";
import { parseChart } from "../../src/chart/parse.js";

const row = (n: number, cell: string) => Array(n).fill(cell).join(" ");
const percents = (n: number) => Array(n).fill("%").join(" | ");
const messages = (ds: { message: string }[]) => [...new Set(ds.map((d) => d.message))];

/** Each shape: `n` slots written in one bar, then `n` bars of `%`. */
const SHAPES: [string, (n: number) => string][] = [
	["chords", (n) => `| ${row(n, "C")} |\n| ${percents(n)} |\n`],
	["groups", (n) => `| ${row(n, "C_G")} |\n| ${percents(n)} |\n`],
	["a melody's syllables", (n) => `| ${row(n, "{C4}:la")} |\n| ${percents(n)} |\n`],
	["the pedal", (n) => `| +C ${row(n - 2, "C")} *C |\n| ${percents(n)} |\n`],
	["pushes", (n) => `| C ${row(n - 1, "<C")} |\n| ${percents(n)} |\n`],
	["a repeated section", (n) => `## A\n|: ${row(n, "C")} | ${percents(n / 2)} :|\n## A\n`],
	[
		"two parts",
		(n) =>
			`part: P = Piano\npart: G = Guitar\nP | ${row(n, "C")} |\nG | ${row(n, "G")} |\nP | ${percents(n)} |\nG | ${percents(n)} |\n`,
	],
	[
		"a part's lines",
		(n) =>
			`part: P = Piano\nP.RH | ${row(n, "C")} |\nP.LH | ${row(n, "{C2}")} |\nP.RH | ${percents(n)} |\nP.LH | ${percents(n)} |\n`,
	],
	[
		"% bars under a lyric row",
		(n) =>
			`| ${row(n, "C")} |\n| ${percents(n)} |\nlyrics: | ${Array(n).fill("la").join(" | ")} |\n`,
	],
	["% bars with words", (n) => `| ${row(n, "C")} |\n| ${Array(n).fill('% "go"').join(" | ")} |\n`],
];

describe("every % after one written bar shares its slots", () => {
	test("the copies share one array, which drops the written bar's syllables", () => {
		const [own, a, b] = parseChart("| {C4}:la C_G |\n| % | % |\n").bars;
		expect(a?.slots).toBe(b?.slots as never);
		expect(a?.slots).not.toBe(own?.slots as never);
		const { syllable, ...unsung } = (own?.slots[0] ?? {}) as { syllable?: unknown };
		expect(syllable).toBeDefined();
		expect(a?.slots).toEqual([unsung, own?.slots[1]] as never);
	});
	test("a part's lines share theirs too", () => {
		const bars = parseChart(
			"part: P = Piano\nP.RH | C |\nP.LH | {C2} |\nP.RH | % | % |\nP.LH | % | % |\n",
		).bars;
		expect(bars[1]?.lines?.[0]?.slots).toBe(bars[2]?.lines?.[0]?.slots as never);
		expect(bars[1]?.lines?.[1]?.slots).toBe(bars[2]?.lines?.[1]?.slots as never);
	});
});

describe("parse time grows with the written slots plus the % bars, not their product", () => {
	// Ten times the slots and ten times the %: linear is ten times as long, the product a hundred.
	for (const [shape, chart] of SHAPES)
		test(
			shape,
			() => {
				const [small, large] = [chart(200), chart(2000)];
				const parsed = parseChart(large);
				// Only what the shape writes is reported (the pushes' slots are short): play never stops.
				expect(messages(parsed.diagnostics)).toEqual(messages(parseChart(small).diagnostics));
				expect(parsed.bars.length).toBeGreaterThanOrEqual(1001);
				expect(
					growth(
						() => parseChart(small),
						() => parseChart(large),
						{ balance: 10, under: 30 },
					),
				).toBeLessThan(30);
			},
			TIMING_TIMEOUT,
		);
});
