/** Many systems after a chart's expansion has stopped: finding each system's lines may not read the rest of the chart. */
import { expect, test } from "bun:test";
import { growth, TIMING_TIMEOUT } from "../../../test-support/growth.js";
import { layoutChart, renderChart } from "../src/index.js";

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

/**
 * `count` two-part, four-bar systems in ONE section: each system's fit step
 * (`data-fit`) is its section's, so drawing a system may not read the rest of
 * the section (Vercel's security review of the system wrap, pull request 418).
 * Ten times the systems may cost at most 12 times as long. Measured on the
 * VM (500 and 5,000 eight-bar systems): about 8.6 with the fit found once a
 * section (8.58, 8.89, 8.33), 15.4 to 17.4 with it found again for every
 * system (17.00, 17.37, 16.98, 15.35): the rest of the drawing is linear and
 * large, so the quadratic part shows less here than above, and the limit
 * sits lower, between the two.
 */
const ONE_SECTION = 12;
const oneSection = (count: number) =>
	`part: Gtr = Guitar\npart: Pno = Piano\n## A\n${"Gtr | C | F | G | Am7 | C | F | G | Am7 |\nPno | {C2} | {F2} | {G2} | {A2} | {C2} | {F2} | {G2} | {A2} |\n".repeat(count)}`;

test(
	"two-part systems in one section draw in linear time",
	() => {
		const small = oneSection(500);
		const large = oneSection(5000);
		expect(
			growth(
				() => renderChart(small),
				() => renderChart(large),
				{ balance: 10, under: ONE_SECTION },
			),
		).toBeLessThan(ONE_SECTION);
	},
	TIMING_TIMEOUT,
);

/**
 * A wrapped line's number: each cell between bars (here fermatas) shows
 * the bar after it, found in one pass back along the row, so a long row of
 * them must not be read again for each one. Ten times the cells may cost at
 * most 15 times as long, as above.
 */
const longRow = (count: number) => `## A\n| C | ${"... | ".repeat(count)}D |\n`;

test(
	"a long row's line numbers, with many cells between bars, draw in linear time",
	() => {
		const small = longRow(500);
		const large = longRow(5000);
		expect(
			growth(
				() => renderChart(small),
				() => renderChart(large),
				{ balance: 10, under: LINEAR },
			),
		).toBeLessThan(LINEAR);
	},
	TIMING_TIMEOUT,
);
