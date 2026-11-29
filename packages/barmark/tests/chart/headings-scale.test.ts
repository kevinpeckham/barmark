/**
 * A heading that plays no bars is an error, and its message says whether
 * the section is written later. Finding that costs constant time: before,
 * each such heading scanned every section of the chart, normalizing each
 * name again, so 8,000 of them took seconds (2026-11-29).
 */
import { describe, expect, test } from "bun:test";
import { growth, TIMING_TIMEOUT } from "../../../../test-support/growth.js";
import { parseChart } from "../../src/chart/parse.js";

/** `n` headings `## E0` … that play no bars. */
const headings = (n: number, under = "") =>
	Array.from({ length: n }, (_, i) => `## E${i}\n${under}`).join("");

describe("a heading that plays no bars costs constant time to report", () => {
	// Four times the headings: linear is four times as long, the old scan of every section sixteen.
	// Measured at 1,000 and 4,000 headings on two machines (2026-11-29): before the fix 13.0 to 18.8 over
	// single runs, every shape; after it 3.6 to 5.5 (6.3 once under heavy load). The limit of 8 sits between.
	// `repeat` keeps each small run well over growth's 5 ms floor; written sections cost more, so need none.
	for (const [shape, chart, repeat] of [
		["headings only", (n: number) => headings(n), 4],
		["headings then one row", (n: number) => `${headings(n)}| C |\n`, 4],
		["one row then headings", (n: number) => `| C |\n${headings(n)}`, 4],
		["headings each with a text line", (n: number) => headings(n, "a note\n"), 4],
		["headings that share one name", (n: number) => "## E\n".repeat(n), 4],
		// The only shape whose every message names the line where its section is written later.
		[
			"headings, then the same names written",
			(n: number) => `${headings(n)}${headings(n, "| C |\n")}`,
			1,
		],
	] as const)
		test(
			shape,
			() => {
				const [small, large] = [chart(1000), chart(4000)];
				expect(parseChart(large).diagnostics.length).toBeGreaterThanOrEqual(3999);
				expect(
					growth(
						() => parseChart(small),
						() => parseChart(large),
						{ balance: 4, repeat, under: 8 },
					),
				).toBeLessThan(8);
			},
			TIMING_TIMEOUT,
		);

	test("the message names the nearest section written later, as before", () => {
		// origin/main's own output for these charts: the nearest wins, not the farthest.
		const lines = (text: string) =>
			parseChart(text).diagnostics.map((d) => [d.line, d.message.replace(/.*; /, "")]);
		expect(lines("## A\n## A\n| C |\n## A\n| G |\n")).toEqual([
			[1, "replays use only earlier sections (it is written at line 2)"],
		]);
		expect(lines("## A\n## B\n## a\n## A\n| C |\n## A\n| G |\n")).toEqual([
			[1, "replays use only earlier sections (it is written at line 4)"],
			[2, "write its bars under it, or remove the heading"],
			[3, "replays use only earlier sections (it is written at line 4)"],
		]);
	});

	test("the message still says when the section is written later", () => {
		const messages = parseChart("## A\n## B\n## A\n| C |\n## B\n").diagnostics.map((d) => [
			d.line,
			d.message,
		]);
		expect(messages).toEqual([
			[
				1,
				'"A" has no bars and no earlier section has that name; replays use only earlier sections (it is written at line 3)',
			],
			[
				2,
				'"B" has no bars and no earlier section has that name; write its bars under it, or remove the heading',
			],
			[
				5,
				'"B" has no bars and no earlier section has that name; write its bars under it, or remove the heading',
			],
		]);
	});
});

describe("a heading after the Coda of an al Coda looks ahead from itself", () => {
	// Whether a bar follows the Coda asks each heading after it whether it is a replay; each asked
	// from the top of the chart, so N sections after the Coda cost N times the chart.
	// Four times the sections: linear is four times as long. At 8,000 the quadratic part was only about
	// as large as the linear one (6.8 to 13.2 before the fix), so the sizes are 16,000 and 64,000
	// (2026-11-29): before the fix 11.5 to 12.5; after it 4.1 to 5.7. The limit of 8 sits between.
	const coda = (body: (i: number) => string) => (n: number) =>
		`| C | To Coda | G | D.C. al Coda |\n| Coda |\n${Array.from({ length: n }, (_, i) => `## S${i}\n${body(i)}\n`).join("")}## End\n| C |\n`;
	for (const [shape, chart] of [
		["sections of | ... | after the Coda", coda(() => "| ... |")],
		["sections of a lone rehearsal mark after the Coda", coda((i) => `| @A${i} |`)],
	] as const)
		test(
			shape,
			() => {
				const [small, large] = [chart(16000), chart(64000)];
				expect(parseChart(small).bars.length).toBeGreaterThan(0);
				expect(
					growth(
						() => parseChart(small),
						() => parseChart(large),
						{ balance: 4, under: 8 },
					),
				).toBeLessThan(8);
			},
			TIMING_TIMEOUT,
		);
});

describe("a replay does not walk the lines of its section that play nothing", () => {
	// Each replay played every line of its section, and lines that play nothing (text, lyric rows,
	// credits, breaks) cost no work, so N replays of N such lines cost N squared. Four times both:
	// linear is four times as long. Measured at 1,000 and 4,000 (2026-11-29): before the fix
	// 10.8 to 13.2; after it 3.5 to 4.8. The limit of 7 sits near their geometric mean.
	// Directive lines change what is in force, so a replay still applies each (FINDINGS.md).
	const replayed = (line: string) => (n: number) =>
		`## A\n| C |\n${`${line}\n`.repeat(n)}${"## A\n".repeat(n)}`;
	for (const [shape, chart] of [
		["text lines", replayed("a note")],
		["lyric rows", replayed("lyrics: | la |")],
		["credits", replayed("composer: Somebody")],
		["breaks", replayed("---")],
	] as const)
		test(
			shape,
			() => {
				const [small, large] = [chart(1000), chart(4000)];
				expect(parseChart(large).bars).toHaveLength(4001);
				expect(
					growth(
						() => parseChart(small),
						() => parseChart(large),
						{ balance: 4, under: 7 },
					),
				).toBeLessThan(7);
			},
			TIMING_TIMEOUT,
		);
});

describe("a repeat's passes do not walk the lines that play nothing", () => {
	// The lines inside |: … :| were walked on every pass and on every replay. Four times both:
	// linear is four times as long. Measured 2026-11-29 on two machines, with the fix reverted and
	// with it: replays at 600 and 2,400, 9.4 to 10.3 and 4.1 to 4.2, so the limit is 6.5; passes
	// at 1,000 and 4,000, 10.8 to 12.2 and 3.7 to 4.9, so the limit is 8. The replays are sized so
	// the large chart stays under the 10,000-bar cap (2,400 replays of 4 bars): a chart the cap
	// cuts short stops early and hides the growth, as this test did at 1,000 and 4,000.
	const inside = (n: number) => `|: C |\n${"a note\n".repeat(n)}| G :|`;
	for (const [shape, chart, n, limit] of [
		[
			"replays of a repeat around text lines",
			(k: number) => `## A\n${inside(k)}\n${"## A\n".repeat(k)}`,
			600,
			6.5,
		],
		[
			"a repeat played N times around N text lines",
			(k: number) => `${inside(k)} x ${k}\n`,
			1000,
			8,
		],
	] as const)
		test(
			shape,
			() => {
				const [small, large] = [chart(n), chart(4 * n)];
				const parsed = parseChart(large);
				expect(parsed.bars.length).toBeGreaterThan(4 * n);
				// Not cut short: every pass asked for was played.
				expect(parsed.diagnostics.filter((d) => d.message.includes("stopped"))).toEqual([]);
				expect(
					growth(
						() => parseChart(small),
						() => parseChart(large),
						{ balance: 4, under: limit },
					),
				).toBeLessThan(limit);
			},
			TIMING_TIMEOUT,
		);
});

describe("a replay with -> finds its section's last written bar once", () => {
	test("each written section of a name has its own last bar", () => {
		// A replay plays the latest section written with its name: the second `->` cuts the second A's
		// last bar, not the first's, though both are named A.
		const p = parseChart("## A\n| C | G |\n## A ->\n## A\n| D | E |\n## A ->\n");
		expect(p.bars.map((b) => b.written)).toEqual([1, 2, 1, 3, 4, 3]);
		expect(p.sections.map((s) => s.elided)).toEqual([false, true, false, true]);
	});

	// Whether `->` cuts a bar asked for the section's last written bar on every replay, walking each of
	// its lines, so N `->` replays of a section of N lines cost N squared, whatever the lines are.
	// Four times both: linear is four times as long. Measured at 1,000 and 4,000 (2026-11-29): before
	// the fix 9.3 to 12.3; after it 3.7 to 3.9. The limit of 6.5 sits between.
	const elided = (line: string) => (n: number) =>
		`## A\n| C | G |\n${`${line}\n`.repeat(n)}${"## A ->\n".repeat(n)}`;
	for (const [shape, chart] of [
		["text lines", elided("a note")],
		["lyric rows", elided("lyrics: | la |")],
		["bar lines that play nothing", elided("| |")],
	] as const)
		test(
			shape,
			() => {
				const [small, large] = [chart(1000), chart(4000)];
				const parsed = parseChart(large);
				expect(parsed.bars).toHaveLength(4002);
				expect(parsed.sections.filter((s) => s.elided)).toHaveLength(4000);
				expect(
					growth(
						() => parseChart(small),
						() => parseChart(large),
						{ balance: 4, under: 6.5 },
					),
				).toBeLessThan(6.5);
			},
			TIMING_TIMEOUT,
		);
});
