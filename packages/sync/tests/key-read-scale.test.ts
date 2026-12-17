/** The key read costs next to nothing on labels the builder refuses (over 64 characters). */
import { expect, test } from "bun:test";
import { growth, TIMING_TIMEOUT } from "../../../test-support/growth.js";
import { chartFromDetections } from "../src/build/build.js";
import type { Detections } from "../src/build/types.js";

/** 20,000 runs on a two-bar grid, each label from `labelOf`. */
function runsOf(labelOf: (i: number) => string): Detections {
	const runs = Array.from({ length: 20_000 }, (_, i) => ({
		start: i * 0.001,
		end: i * 0.001 + 0.001,
		label: labelOf(i),
	}));
	return { grid: { bars: [0, 2, 4] }, meter: "4/4", chords: { runs } };
}

const off = (d: Detections) => () => chartFromDetections(d);
const on = (d: Detections) => () => chartFromDetections(d, { readKey: true });

test(
	"20,000 runs sharing one 1 MB label: the read costs about what the build does without it",
	() => {
		const huge = `C:(${"3,".repeat(500_000)}5)`;
		const d = runsOf(() => huge);
		expect(growth(off(d), on(d), { under: 3 })).toBeLessThan(3);
	},
	TIMING_TIMEOUT,
);

test(
	"20,000 distinct 10 KB labels: the same",
	() => {
		const body = "3,".repeat(5_000);
		const d = runsOf((i) => `C:(${body}${i})`);
		expect(growth(off(d), on(d), { under: 3 })).toBeLessThan(3);
	},
	TIMING_TIMEOUT,
);
