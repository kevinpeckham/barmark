/**
 * A short chart whose performance would be enormous is refused before it
 * is built: one 1,000-slot bar repeated `x400` (2 KB of chart) once wrote
 * a 12.8 MB file, and `x10000` asked for about 3 GB. The work is charged
 * as the performance is built, so a refusal costs a fraction of a second.
 */
import { describe, expect, test } from "bun:test";
import { exportWithin } from "../src/export/index.js";
import { exportMidi } from "../src/index.js";
import { MAX_PLAYED_EVENTS } from "../src/perform/budget.js";

const slots = (n: number, slot = "C") => Array.from({ length: n }, () => slot).join(" ");
const long = (n: number) => "a".repeat(n);

const MESSAGE =
	"the chart would play more than 1,500,000 notes and events in MIDI (its repeats, replays and jumps played out, on every track): play its busiest bars fewer times, or export one part";

/** Each of these would build millions of notes and events. */
const HOSTILE: Record<string, string> = {
	"a 1,000-slot bar repeated x400": `| ${slots(1000)} | x400\n`,
	"a 1,000-slot bar repeated x10000": `| ${slots(1000)} | x10000\n`,
	"pedal on every slot": `| ${slots(1000, "+C")} | x400\n`,
	"two parts, each a dense bar": `part: A = Piano\npart: B = Piano\nA | ${slots(500)} | x400\nB | ${slots(500)} | x400\n`,
	"a part's lines": `part: P = Piano\nP.RH | ${slots(500)} | x400\nP.LH | ${slots(500, "{C3}")} | x400\n`,
	"a long word repeated": `| C "${long(10_000)}" | x10000\n`,
	"a long syllable repeated": `| {G4}:${long(10_000)} | x10000\n`,
	"replays of a dense section": `## A\n| ${slots(1000)} |\n${"## B\n| D |\n## A\n".repeat(400)}`,
};

/** The least limit `exportWithin` exports `text` under: the work it charges. */
function cost(text: string): number {
	let [lo, hi] = [0, MAX_PLAYED_EVENTS];
	while (lo < hi) {
		const mid = Math.floor((lo + hi) / 2);
		if (exportWithin(text, {}, mid).ok) hi = mid;
		else lo = mid + 1;
	}
	return lo;
}

describe("the export's limit", () => {
	for (const [name, chart] of Object.entries(HOSTILE))
		test(`${name}: refused at once, saying what to do`, () => {
			const start = performance.now();
			const r = exportMidi(chart);
			const ms = performance.now() - start;
			expect(r.ok).toBe(false);
			if (r.ok) return;
			expect(r.tooLarge).toBe(true);
			expect(r.diagnostics.map((d) => [d.severity, d.message])).toEqual([["error", MESSAGE]]);
			// Refused before the notes are built: building them took seconds and gigabytes.
			expect(ms).toBeLessThan(1_000);
		});

	test("a chart with errors is not tooLarge", () => {
		const r = exportMidi("| C(b2) |\n");
		expect(r.ok).toBe(false);
		expect(r).not.toHaveProperty("tooLarge");
	});

	test("at the limit a chart exports; one event past it, refused", () => {
		// Each play of `C`: its four notes, and one for the pedal's walk.
		const chart = "| C | x10\n";
		expect(exportWithin(chart, {}, 50).ok).toBe(true);
		const r = exportWithin(chart, {}, 49);
		expect(r.ok).toBe(false);
		if (!r.ok) expect(r.tooLarge).toBe(true);
	});

	test("the limit itself: 1,500,000, a dense bar just under it exports and just over is refused", () => {
		expect(MAX_PLAYED_EVENTS).toBe(1_500_000);
		// 100 slots of five events each a play: 3,000 plays is the limit exactly.
		expect(exportMidi(`| ${slots(100)} | x3000\n`).ok).toBe(true);
		expect(exportMidi(`| ${slots(100)} | x3001\n`).ok).toBe(false);
	}, 30_000);

	test("what multiplies is charged: plays, parts, lines, words, syllables, markers", () => {
		const one = cost("| C |\n");
		expect(cost("| C | x4\n")).toBe(4 * one);
		expect(cost("## A\n| C |\n## B\n| C |\n## A\n")).toBeGreaterThan(3 * one);
		expect(cost("part: A = Piano\npart: B = Piano\nA | C |\nB | C |\n")).toBe(2 * one);
		const chord = "{C4 E4 G4}";
		expect(cost(`part: P = Piano\nP.RH | ${chord} |\nP.LH | ${chord} |\n`)).toBe(
			2 * cost(`part: P = Piano\nP | ${chord} |\n`),
		);
		// A text counts one, and one more for every 64 characters.
		expect(cost(`| C "${long(640)}" | x4\n`) - cost('| C "a" | x4\n')).toBe(4 * 10);
		expect(cost(`| {G4}:${long(640)} | x4\n`) - cost("| {G4}:a | x4\n")).toBe(4 * 10);
		expect(cost("| @B | C |\n")).toBe(one + 1);
		expect(cost("## Verse\n| C |\n")).toBe(one + 1);
	});
});
