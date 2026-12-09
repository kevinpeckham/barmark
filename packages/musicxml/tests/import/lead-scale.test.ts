/** Dorico's jumps at a measure's start, moved across parts: the work grows with the measures there are, never with measures times parts. */
import { expect, test } from "bun:test";
import { growth, TIMING_TIMEOUT } from "../../../../test-support/growth.js";
import { moveLeadJumps } from "../../src/import/lead.js";
import type { Mark, ReadMeasure } from "../../src/import/read.js";
import { ZERO } from "../../src/rhythm.js";
import { measuresOf, note, xml } from "./helpers.js";

const [template] = measuresOf(
	xml`<measure number="1"><attributes><divisions>1</divisions></attributes>${note("C", 4, 4)}</measure>`,
);

const leadJump = (): Mark => ({
	at: ZERO,
	kind: "sound",
	placement: null,
	bold: false,
	system: false,
	text: "",
	node: { name: "sound", attrs: { dalsegno: "s1" }, children: [], text: "", pis: [] },
	lead: true,
});

/** One part of `bars` measures, each with a jump at its start, and `parts` more of one measure each (or none). */
function shape(bars: number, parts: number, each: number): ReadMeasure[][] {
	const long = Array.from(
		{ length: bars },
		(): ReadMeasure => ({ ...(template as ReadMeasure), marks: [leadJump()] }),
	);
	const short = Array.from({ length: parts }, () =>
		Array.from({ length: each }, (): ReadMeasure => ({ ...(template as ReadMeasure), marks: [] })),
	);
	return [long, ...short];
}

test(
	"a long part of jumps beside many short parts moves in time linear in the measures",
	() => {
		for (const each of [0, 1]) {
			const ratio = growth(
				() => moveLeadJumps(shape(400, 400, each)),
				() => moveLeadJumps(shape(4000, 4000, each)),
				{ balance: 10, under: 25 },
			);
			// Ten times the measures: about ten times the time, not a hundred.
			expect(ratio).toBeLessThan(25);
		}
	},
	TIMING_TIMEOUT,
);

test(
	"many full parts each with a jump at every measure's start move in time linear in the file",
	() => {
		const full = (bars: number, parts: number) =>
			Array.from({ length: parts }, () =>
				Array.from(
					{ length: bars },
					(): ReadMeasure => ({ ...(template as ReadMeasure), marks: [leadJump()] }),
				),
			);
		const ratio = growth(
			() => moveLeadJumps(full(200, 20)),
			() => moveLeadJumps(full(2000, 20)),
			{ balance: 10, under: 25 },
		);
		expect(ratio).toBeLessThan(25);
	},
	TIMING_TIMEOUT,
);
