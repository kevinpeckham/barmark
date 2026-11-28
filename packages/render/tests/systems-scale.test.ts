/** Many systems after a chart's expansion has stopped: finding each system's lines may not read the rest of the chart. */
import { expect, test } from "bun:test";
import { growth, TIMING_TIMEOUT } from "../../../test-support/growth.js";
import { layoutChart } from "../src/index.js";

/**
 * Ten times the systems may cost at most 15 times as long: linear measures
 * about 10, quadratic about 100. On this chart, measured on the VM: about 9.3
 * with systems found by index (9.45, 9.22, 9.25), about 23 with the old
 * slice put back (22.65, 23.74, 23.81); 15 sits between the two.
 */
const LINEAR = 15;

/**
 * An opening section whose repeat reaches the parser's expansion limit, so
 * no later bar is played and laying a system out costs little, then `count`
 * one-line systems of a named part, each under its own heading (Vercel's
 * security review, finding 50).
 */
const chart = (count: number) =>
	`part: Gtr = Guitar\npart: Bs = Bass\n## Intro\n| C | x 1000000\n${Array.from({ length: count }, (_, i) => `## S${i}\nGtr | C |\n${NOTES}`).join("")}`;
/** Text lines after each system, cheap to read and lay out: lines a system's search would copy. */
const NOTES = "a note\n".repeat(30);

test(
	"one-line systems under their own headings, after expansion stops, lay out in linear time",
	() => {
		const small = chart(2000);
		const large = chart(20_000);
		expect(
			growth(
				() => layoutChart(small),
				() => layoutChart(large),
				{ balance: 10, under: LINEAR },
			),
		).toBeLessThan(LINEAR);
	},
	TIMING_TIMEOUT,
);
