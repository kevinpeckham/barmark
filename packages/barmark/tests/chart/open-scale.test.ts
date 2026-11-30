/**
 * A pass of an open repeat (`x ...`) is work, as a counted pass is. A bar
 * line with its own `x ...` that plays no bar and no fermata (`| @A | x ...`,
 * `| Segno | x ...`) charged nothing, so repeating such lines was never
 * stopped: N replays of N of them cost N squared in time and in `open`
 * events (72 kB: 16 million events, 7 GB). Each open pass now charges the
 * work budget one unit, and a chart past it stops with "its repeats play
 * too many times", as repeats of fermatas do (2026-11-29).
 */
import { describe, expect, test } from "bun:test";
import { growth, TIMING_TIMEOUT } from "../../../../test-support/growth.js";
import { workFor } from "../../src/chart/expand.js";
import { parseChart } from "../../src/chart/parse.js";

const OPEN = "| @A | x ...\n";
const stops = (text: string) =>
	parseChart(text).diagnostics.filter((d) => d.message.startsWith("expansion stopped"));

describe("each pass of an open repeat is one unit of work", () => {
	// `## A x 100` charges a unit for each of its 100 passes, and each pass plays M lines of one open
	// pass each: 100 + 100 × M units, plus one for each open line before the heading.
	const chart = (before: number, lines: number) =>
		`${OPEN.repeat(before)}## A x 100\n${OPEN.repeat(lines)}`;

	test("the budget is the work budget", () => {
		expect(workFor(1)).toBe(100_000);
	});

	test("one fewer than the budget plays every pass", () => {
		// 99 + 100 + 100 × 998 = 99,999
		expect(stops(chart(99, 998))).toEqual([]);
	});

	test("exactly the budget plays every pass", () => {
		// 100 + 100 × 999 = 100,000
		const p = parseChart(chart(0, 999));
		expect(stops(chart(0, 999))).toEqual([]);
		expect(p.events).toHaveLength(100 * 999);
	});

	test("one more stops play, at the line it reached", () => {
		// 1 + 100 + 100 × 999 = 100,001: the last open line on the last pass. Line 1 is the open line
		// before the heading, 2 the heading, 3 to 1001 the open lines.
		const p = parseChart(chart(1, 999));
		expect(p.diagnostics.filter((d) => d.message.startsWith("expansion stopped"))).toEqual([
			{
				line: 1001,
				severity: "error",
				message: "expansion stopped after 0 bars: its repeats play too many times",
				token: "x",
			},
		]);
		// The open line before the heading, then 99 passes of 999 and the last pass's first 998.
		expect(p.events).toHaveLength(1 + 99 * 999 + 998);
	});

	test("an open repeat nested in an open section's pass is charged too", () => {
		// `## A x ...` plays once: one unit, then one for each of its lines' open passes, which play inline.
		const nested = (lines: number) =>
			`## A x ...\n${OPEN.repeat(lines)}${"## A x ...\n".repeat(99)}`;
		// 100 plays of (1 + 999) = 100,000
		expect(stops(nested(999))).toEqual([]);
		expect(stops(nested(1000)).map((d) => d.message)).toEqual([
			"expansion stopped after 0 bars: its repeats play too many times",
		]);
	});

	test("a chart under the budget is unchanged: an open pass of nothing is still an empty open event", () => {
		const p = parseChart(`| C |\n${OPEN}| Segno | x ...\n| G |\n`);
		expect(p.events.map((e) => e.kind)).toEqual(["bar", "open", "open", "bar"]);
		expect(p.bars).toHaveLength(2);
	});
});

describe("repeating open lines that play nothing is bounded", () => {
	// Before, N repetitions of N such lines made N squared open passes with no charge and no bound. Four
	// times N: the small chart (90,000 passes) plays in full under the work budget; the large one
	// (1.44 million) is cut short at it, which is the fix, so its time is the budget's plus its linear
	// reading. Measured at 300 and 1,200 (2026-11-29): before the change 10.3 to 17.7; after it
	// 0.9 to 2.1. The limit of 6 sits between, over linear growth (4).
	const shapes: [string, (n: number) => string][] = [
		[
			"## A x ... and N replays x ... over N lines of | @A | x ...",
			(n) => `## A x ...\n${OPEN.repeat(n)}${"## A x ...\n".repeat(n)}`,
		],
		[
			"## A and N plain replays over N lines of | @A | x ...",
			(n) => `## A\n${OPEN.repeat(n)}${"## A\n".repeat(n)}`,
		],
		[
			"|: C | … | G :| x N around N lines of | @A | x ...",
			(n) => `|: C |\n${OPEN.repeat(n)}| G :| x ${n}\n`,
		],
		[
			"## A and N plain replays over N lines of | Segno | x ...",
			(n) => `## A\n${"| Segno | x ...\n".repeat(n)}${"## A\n".repeat(n)}`,
		],
	];
	for (const [shape, chart] of shapes)
		test(
			shape,
			() => {
				const [small, large] = [chart(300), chart(1200)];
				expect(stops(small)).toEqual([]);
				expect(stops(large).map((d) => d.message)).toEqual([
					expect.stringMatching(/: its repeats play too many times$/),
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

describe("once play has stopped, an open repeat reports nothing more", () => {
	// 100,001 fermatas spend the work budget on line 1. The open repeats after it in the section
	// are still walked; before, each charged a unit and reported the stop again on its own line.
	const stoppedThenOpen = `|${" ... |".repeat(100_001)}\n|: C :| x ...\n|: G :| x ...\n|: D :| x ...\n`;

	test("the stop is the only report", () => {
		const errors = parseChart(stoppedThenOpen).diagnostics.filter((d) => d.severity === "error");
		expect(errors.map((d) => [d.line, d.message])).toEqual([
			[1, "expansion stopped after 0 bars: its repeats play too many times"],
		]);
	});

	test("what is returned after the stop is what it was before open passes were charged", () => {
		const { bars, events } = parseChart(stoppedThenOpen);
		expect(bars).toEqual([]);
		// The three open repeats still leave their (empty) open events, as on 0.26.0.
		expect(events.filter((e) => e.kind === "open").map((e) => e.line)).toEqual([2, 3, 4]);
	});
});
