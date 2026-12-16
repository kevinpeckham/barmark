/**
 * Passes written out (a section's `x N` holding a repeat, a `|: … :|`
 * holding a bar line's `x N`) and replays cost what they write, not what
 * was written before them: each written-out section once copied every
 * measure written before it, and each replay searched them all, so a
 * long chart with many of either took seconds (13 s for a 285 KB chart of
 * 3,000 replays).
 */
import { expect, test } from "bun:test";
import { type ChartParse, parseChart } from "barmark";
import { growth, TIMING_TIMEOUT } from "../../../test-support/growth.js";
import { writtenMeasures } from "../src/measures.js";

/**
 * A D.C. al Coda over `gap` bars no pass plays, `width` to a line, then
 * `tail`: what follows the Coda, played once.
 */
const afterGap = (gap: number, width: number, tail: string[]) =>
	[
		"## A",
		"| C | To Coda | G | D.C. al Coda |",
		...Array.from({ length: gap / width }, () => `|${" C |".repeat(width)}`),
		"## Z",
		"| Coda | C |",
		...tail,
		"",
	].join("\n");

/** Each shape at its small size: `k` of them after a gap of `gap` bars; the large is eight times both. */
const SHAPES = {
	// The finding's: `k` sections, each `x2` around a bar line's `x2`, written out.
	"sections written out": {
		gap: 1_250,
		k: 500,
		chart: (gap: number, k: number) =>
			afterGap(gap, 100, Array.from({ length: k }, (_, i) => [`## B${i} x2`, "| C | x2"]).flat()),
	},
	// `k` brackets, each holding a bar line's `x2`, written out (three bars played each).
	"brackets written out": {
		gap: 1_000,
		k: 400,
		chart: (gap: number, k: number) =>
			afterGap(gap, 100, Array.from({ length: k }, () => ["|: C |", "| D | x2", "| E :|"]).flat()),
	},
	// A section replayed `k` times, after a gap of one-bar lines.
	replays: {
		gap: 2_500,
		k: 200,
		chart: (gap: number, k: number) =>
			afterGap(gap, 1, ["## R", "| C |", ...Array.from({ length: k }, () => "## R")]),
	},
};

/** Writes the measures of a chart read once, failing the test if it did not read cleanly. */
const measures = (text: string) => {
	const parse: ChartParse = parseChart(text);
	if (parse.diagnostics.some((d) => d.severity === "error"))
		throw new Error(parse.diagnostics.map((d) => d.message).join("; "));
	return () => writtenMeasures(parse, { left: Number.POSITIVE_INFINITY });
};

for (const [name, { gap, k, chart }] of Object.entries(SHAPES))
	test(
		`${name}: eight times the bars before them and eight times as many, about eight times the time`,
		() => {
			// Linear, about eight; the bars before each times how many, sixty-four.
			const ratio = growth(measures(chart(gap, k)), measures(chart(8 * gap, 8 * k)), {
				balance: 8,
				under: 16,
			});
			expect(ratio).toBeLessThan(16);
		},
		TIMING_TIMEOUT,
	);
