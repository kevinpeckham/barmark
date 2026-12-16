/**
 * Passes written out (a section's `x N` holding a repeat, a `|: … :|`
 * holding a bar line's `x N`) and replays cost what they write, not what
 * was written before them: each written-out section once copied every
 * measure written before it, and each replay searched them all, so a
 * long chart with many of either took seconds (46 to 69 s for a 405 KB
 * chart of 9,000 replays). Each shape below grows one of those walks and
 * as little else as it can, so each part of the fix has a test of its own.
 * A walk over the chart's own lists (its bars, sections and lines) is
 * counted, read by read; a walk over the measures being written can only
 * be timed. The count sees a walk of the lists themselves, by any method;
 * it cannot see one over a plain copy made of a list once and searched
 * again for each heading.
 */
import { describe, expect, test } from "bun:test";
import { type ChartParse, parseChart } from "barmark";
import { growth, TIMING_TIMEOUT } from "../../../test-support/growth.js";
import { chargedMeasures, type Measure } from "../src/measures.js";

const times = (n: number, line: string) => Array.from({ length: n }, () => line);
const named = (n: number, line: (i: number) => string) =>
	Array.from({ length: n }, (_, i) => line(i));

/** A D.C. al Coda over `gap` bars no pass plays, 100 to a line, then `tail`: what follows the Coda, played once. */
const afterGap = (gap: number, tail: string[]) => [
	"## A",
	"| C | To Coda | G | D.C. al Coda |",
	...times(Math.ceil(gap / 100), `|${" C |".repeat(100)}`),
	"## Z",
	"| Coda | C |",
	...tail,
];

/** A chart read once, failing the test if it did not read cleanly. */
const parsed = (lines: string[]): ChartParse => {
	const parse = parseChart(`${lines.join("\n")}\n`);
	if (parse.diagnostics.some((d) => d.severity === "error"))
		throw new Error(parse.diagnostics.map((d) => d.message).join("; "));
	return parse;
};

const measures = (parse: ChartParse) => chargedMeasures(parse, { left: Number.POSITIVE_INFINITY });

/** Some bar is written more than once: passes or a replay written out. */
const writesAgain = (ms: Measure[]) => new Set(ms.map((m) => m.written)).size < ms.length;
/** No repeat marks: the passes were written out in play order. */
const noRepeats = (ms: Measure[]) =>
	ms.every((m) => !m.marks.repeatStart && m.marks.repeatEnd === null && m.marks.ending === null);

/** How many items of the parse's bars, sections and lines writing its measures reads. */
function reads(parse: ChartParse): number {
	const count = { n: 0 };
	const counted = <T extends object>(list: T[]) =>
		new Proxy(list, {
			get(target, key, receiver) {
				if (typeof key === "string" && /^\d+$/.test(key)) count.n++;
				return Reflect.get(target, key, receiver);
			},
		});
	measures({
		...parse,
		bars: counted(parse.bars),
		sections: counted(parse.sections),
		lines: counted(parse.lines),
	});
	return count.n;
}

type Shape = {
	/** The chart at size `n`. */
	chart: (n: number) => string[];
	/** What the measures show was written out, or replayed, checked on the small chart. */
	shows: (ms: Measure[]) => boolean;
};

describe("walks over the chart's own lists: eight times as large, about eight times the reads", () => {
	const SHAPES: Record<string, Shape> = {
		// Each heading searched the section occurrences (`occurrenceAt`): 52 times before.
		"many headings": {
			chart: (n) => named(n, (i) => `## B${i}\n| C |`),
			shows: (ms) => ms.length === 100,
		},
		// Each sliced its section's played bars to the section's end (`occurrenceFrom`): 50 times before.
		"brackets written out in one section": {
			chart: (n) => afterGap(0, times(n, "|: A | x2\n| ... :|")),
			shows: noRepeats,
		},
		// Each replay searched the lines for its heading and the section's (`replayRepeats`): 61 times before.
		"replays after many lines": {
			chart: (n) => [
				"## Q",
				"| C |",
				...times(20 * n, '"t"'),
				"## R",
				"| C |",
				...times(n, "## R"),
			],
			shows: writesAgain,
		},
		// Each replay read the section's lines again (`replayRepeats`' memo): 60 times before.
		"replays of a long section": {
			chart: (n) => ["## R", "| C |", ...times(20 * n, '"t"'), ...times(n, "## R")],
			shows: writesAgain,
		},
	};
	for (const [name, { chart, shows }] of Object.entries(SHAPES))
		test(name, () => {
			const small = parsed(chart(100));
			expect(shows(measures(small))).toBe(true);
			// Linear, about eight; a walk per item over the items before it, about sixty-four.
			expect(reads(parsed(chart(800))) / reads(small)).toBeLessThan(16);
		});
});

describe("walks over the measures written: eight times as large, about eight times the time", () => {
	const SHAPES: Record<string, Shape & { n: number; under: number }> = {
		// Each copied the measures before it (`hangUnplayed`): `n` sections after 4n bars.
		"sections written out after bars no pass plays": {
			chart: (n) =>
				afterGap(
					4 * n,
					named(n, (i) => `## B${i} x2\n| C | x2`),
				),
			n: 1_240,
			shows: noRepeats,
			under: 19,
		},
		// Each searched every measure for a Fine or To Coda (`needsPlayOrder`).
		"replays after bars no pass plays": {
			chart: (n) => afterGap(10 * n, ["## R", "| C |", ...times(n, "## R")]),
			n: 400,
			shows: writesAgain,
			under: 30,
		},
	};
	for (const [name, { chart, n, shows, under }] of Object.entries(SHAPES))
		test(
			name,
			() => {
				const small = parsed(chart(n));
				expect(shows(measures(small))).toBe(true);
				const large = parsed(chart(8 * n));
				const ratio = growth(
					() => measures(small),
					() => measures(large),
					{ balance: 8, under },
				);
				expect(ratio).toBeLessThan(under);
			},
			TIMING_TIMEOUT,
		);
});
