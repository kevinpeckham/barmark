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
	// Measured at 1,000 and 4,000 headings (2026-11-29): before the fix 15.0 to 16.3 for every shape (13.1 to
	// 18.8 over single runs); after it 3.7 to 5.0. The limit of 8 sits between them, near their geometric mean.
	for (const [shape, chart] of [
		["headings only", (n: number) => headings(n)],
		["headings then one row", (n: number) => `${headings(n)}| C |\n`],
		["one row then headings", (n: number) => `| C |\n${headings(n)}`],
		["headings each with a text line", (n: number) => headings(n, "a note\n")],
		["headings that share one name", (n: number) => "## E\n".repeat(n)],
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
						{ balance: 4, repeat: 4, under: 8 },
					),
				).toBeLessThan(8);
			},
			TIMING_TIMEOUT,
		);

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
