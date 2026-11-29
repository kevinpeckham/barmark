/**
 * Every repetition of a section applies its directive lines again, and
 * applying one charged no work, so N repetitions of N directive lines cost
 * N squared with no bound but the file's size (1 MB: minutes). Play now has
 * a budget of directive applications, ten times the work budget, and stops
 * at it with an error that says so (2026-11-29; FINDINGS.md, "repetition
 * over directive lines").
 */
import { describe, expect, test } from "bun:test";
import { growth, TIMING_TIMEOUT } from "../../../../test-support/growth.js";
import { directivesFor, workFor } from "../../src/chart/expand.js";
import { extractPart, parseChart } from "../../src/chart/parse.js";
import type { ChartParse } from "../../src/chart/types.js";

const stops = (text: string) =>
	parseChart(text).diagnostics.filter((d) => d.message.startsWith("expansion stopped"));
const K = "key: D\n";
/** The errors: these charts' only other diagnostic is "an unusually large repeat count". */
const errors = (p: ChartParse | null) =>
	(p?.diagnostics ?? []).filter((d) => d.severity === "error");

describe("the budget of directive applications", () => {
	test("is ten times the work budget, shared as the work is", () => {
		expect(directivesFor(1)).toBe(1_000_000);
		expect(directivesFor(1)).toBe(workFor(1) * 10);
		expect(directivesFor(2)).toBe(500_000);
		expect(directivesFor(3)).toBe(workFor(3) * 10);
	});

	// `## A x 1000` plays its 1,000 directive lines on each of its 1,000 passes: 1,000,000 applications.
	// A line before the heading is applied once more. The bars (1,000) and the work (2,000) are far under
	// their own budgets, so only the directives can stop it.
	const chart = (before: number, lines: number) =>
		`${K.repeat(before)}## A x 1000\n| C |\n${K.repeat(lines)}`;

	test("a chart that applies one fewer than the budget plays every pass", () => {
		const p = parseChart(chart(999, 999)); // 999 + 1,000 × 999 = 999,999
		expect(p.bars).toHaveLength(1000);
		expect(errors(p)).toEqual([]);
	});

	test("a chart that applies exactly the budget plays every pass", () => {
		const p = parseChart(chart(0, 1000)); // 1,000 × 1,000 = 1,000,000
		expect(p.bars).toHaveLength(1000);
		expect(errors(p)).toEqual([]);
	});

	test("one more stops play, at the line it reached, with the bars played up to there", () => {
		const p = parseChart(chart(1, 1000)); // 1 + 1,000 × 1,000 = 1,000,001
		// Line 1 is the first `key:`, 2 the heading, 3 the bar line, 4 to 1003 the directives: the
		// 1,000,001st application is the last directive line on the last pass, after its bar.
		expect(errors(p)).toEqual([
			{
				line: 1003,
				severity: "error",
				message:
					"expansion stopped after 1000 bars: its directive lines are applied too many times (1,000,000)",
				token: "x",
			},
		]);
		expect(p.bars).toHaveLength(1000);
		expect(p.bars.at(-1)?.key).toEqual(parseChart(chart(0, 1000)).bars.at(-1)?.key);
	});

	test("the return after a jump charges the same budget", () => {
		// The main pass applies 1,000 × L; after the jump every repeat plays once, so the return applies L.
		const jump = (lines: number) => `## A x 1000\n| C |\n${K.repeat(lines)}## B\n| G | D.C. |\n`;
		const under = parseChart(jump(999)); // 999,000 + 999 = 999,999
		expect(errors(under)).toEqual([]);
		expect(under.bars).toHaveLength(1003);
		// 1,000,000 in the main pass, then the return's first application, on line 3, after its first bar.
		const over = parseChart(jump(1000));
		expect(errors(over)).toMatchObject([
			{
				line: 3,
				message:
					"expansion stopped after 1002 bars: its directive lines are applied too many times (1,000,000)",
			},
		]);
		expect(over.bars).toHaveLength(1002);
	});

	test("once stopped, the stop is the only report of what it cut short", () => {
		// Section B's second verse is sung on its repeat's second pass, which the stop never reaches.
		const verses = "## B\n|: C :|\nlyrics 1: | a |\nlyrics 2: | b |\n";
		const p = parseChart(`${K}## A x 1000\n| C |\n${K.repeat(1000)}${verses}`);
		expect(errors(p).map((d) => d.message)).toEqual([
			"expansion stopped after 1000 bars: its directive lines are applied too many times (1,000,000)",
		]);
		expect(p.diagnostics.map((d) => d.message)).not.toContainEqual(
			expect.stringContaining("never sung"),
		);
		expect(p.sections.map((s) => s.name)).toEqual(["A"]);
	});
});

describe("several parts share the budget", () => {
	// Each part plays the tutti directive lines: two parts, 500,000 applications each.
	const two = (before: number) =>
		`part: A = Alto\npart: B = Bass\n${K.repeat(before)}## S x 500\n| C |\n${K.repeat(1000)}`;

	test("a two-part chart plays every pass at its share", () => {
		const p = parseChart(two(0)); // 500 × 1,000 = 500,000 a part
		expect(p.bars).toHaveLength(500);
		expect(errors(p)).toEqual([]);
	});

	test("one more stops each part at its share, and the parts' stop is reported once a part", () => {
		const p = parseChart(two(1)); // 500,001 a part
		expect(p.bars).toHaveLength(500);
		const messages = errors(p).map((d) => [d.line, d.message]);
		expect(messages.length).toBeGreaterThan(0);
		for (const [line, message] of messages) {
			expect(line).toBe(1005);
			expect(message).toMatch(
				/expansion stopped after 500 bars: its directive lines are applied too many times \(500,000\)$/,
			);
		}
		// Nothing follows from the stop: no "the parts fall out of step".
		expect(p.diagnostics.filter((d) => !d.message.includes("expansion stopped"))).toMatchObject([
			{ message: "an unusually large repeat count" },
		]);
	});

	test("extractPart plays one part, with the whole budget", () => {
		const x = extractPart(two(1), "A");
		expect(x?.bars).toHaveLength(500);
		expect(errors(x)).toEqual([]);
	});
});

describe("repeating directive lines is bounded", () => {
	// N repetitions of N directive lines: before, N squared applications, with no bound. Four times N: the
	// small chart applies under the budget and plays in full, the large one would apply sixteen times
	// as many and is cut short at the budget, which is the fix. So the large chart's time is the
	// budget's plus its linear reading, a little over the small one's; before, sixteen times it.
	// Measured at 900 and 3,600 (2026-11-29): before the budget 11.6 to 16.1, every shape; after it
	// 1.2 to 1.7. The limit of 6 sits between, and well over linear growth (4).
	const shapes: [string, (n: number) => string][] = [
		["N replays of N directive lines", (n) => `## A\n| C |\n${K.repeat(n)}${"## A\n".repeat(n)}`],
		["## A x N over N directive lines", (n) => `## A x ${n}\n| C |\n${K.repeat(n)}`],
		["|: … :| x N around N directive lines", (n) => `|: C |\n${K.repeat(n)}| G :| x ${n}\n`],
		[
			"## A x ... replays of a section whose only bar line is unreadable",
			(n) => `## A x ...\n| |\n${K.repeat(n)}${"## A x ...\n".repeat(n)}`,
		],
		[
			"replays with a tempo: written between them",
			(n) => `## A\n| C |\n${K.repeat(n)}${"## A\ntempo: 90\n".repeat(n)}`,
		],
	];
	for (const [shape, chart] of shapes)
		test(
			shape,
			() => {
				const [small, large] = [chart(900), chart(3600)];
				expect(stops(small)).toEqual([]);
				expect(stops(large).map((d) => d.message)).toEqual([
					expect.stringMatching(/: its directive lines are applied too many times \(1,000,000\)$/),
				]);
				expect(
					growth(
						() => parseChart(small),
						() => parseChart(large),
						{ balance: 4, under: 6 },
					),
				).toBeLessThan(6);
			},
			TIMING_TIMEOUT,
		);
});
