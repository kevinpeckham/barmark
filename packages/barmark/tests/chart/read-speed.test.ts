/**
 * Two lookups every cell and every chord of a chart goes through, which
 * once did the work of their whole tables each time: a 100 KB big-band
 * chart spent two thirds of its reading in them (FINDINGS.md, "Each part
 * of an export read the chart again").
 */
import { expect, test } from "bun:test";
import { growth, TIMING_TIMEOUT } from "../../../../test-support/growth.js";
import { readDirection } from "../../src/chart/direction.js";
import { toHarte } from "../../src/chords/harte.js";
import { intervalKey } from "../../src/chords/intervals.js";
import { parseChord } from "../../src/index.js";

const times = (n: number, f: () => unknown) => () => {
	for (let i = 0; i < n; i++) f();
};

test(
	"a cell that is no direction is told so without spelling every direction out again",
	() => {
		const cell = "{E5}_{E4} {C5} -- ^{C5}";
		expect(readDirection(cell)).toBeNull();
		// What the reader does to the cell's own text, once.
		const once = () => cell.toLowerCase().replace(/\s+/g, " ").trim();
		// About 2 now; 28 when each call spelled the ten directions out twice.
		expect(
			growth(
				times(20000, once),
				times(20000, () => readDirection(cell)),
				{ under: 12 },
			),
		).toBeLessThan(12);
	},
	TIMING_TIMEOUT,
);

test(
	"a chord's Harte label is found without building every shorthand's note set again",
	() => {
		const parsed = parseChord("C13");
		if (!parsed.ok) throw new Error("C13 did not parse");
		const chord = parsed.value;
		expect(toHarte(chord)).toBe(chord.harte);
		// The chord's own intervals as a set, once: the label needs a few of these.
		const once = () => new Set(chord.intervals.map(intervalKey));
		// About 6 to 8 now; 28 when each call built all 24 shorthands' sets.
		expect(
			growth(
				times(20000, once),
				times(20000, () => toHarte(chord)),
				{ under: 12 },
			),
		).toBeLessThan(12);
	},
	TIMING_TIMEOUT,
);
