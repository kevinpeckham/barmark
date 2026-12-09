/**
 * Bars written out again (a chart in play order, a repeat holding a repeat,
 * a replay) are bounded before their events are built: a 40 KB chart with
 * one dense bar under a large repeat once asked the export for about 100
 * million events (Vercel's Security Review on PR #435).
 */
import { describe, expect, test } from "bun:test";
import { parseChart } from "barmark";
import { MAX_WRITTEN_OUT } from "../src/budget.js";
import { exportMusicXml } from "../src/index.js";
import { lyricPartXml } from "../src/lyric-staff.js";
import { type Measure, writtenMeasures } from "../src/measures.js";

const slots = (n: number) => Array.from({ length: n }, () => "C").join(" ");

/** Three ways into bars written out again, each with a bar of `n` slots played `p` times. */
const SHAPES = {
	// The finding's: a Fine before the first bar and a D.C. al Fine, so the chart goes in play order.
	"a Fine before the first bar": (n: number, p: number) =>
		`| Fine |\n| ${slots(n)} | x${p}\n| D | D.C. al Fine |\n`,
	// On main too: a jump straight after a repeat's bar line.
	"a jump after a repeat": (n: number, p: number) =>
		`| Segno | C |\n| ${slots(n)} | x${p}\n| D.S. |\n`,
	// On main too, with no jump: a repeat holding a repeat is written out.
	"a repeat holding a repeat": (n: number, p: number) => `|: ${slots(n)} | x${p}\n| D :|\n`,
};

/** The slots in measures that write a bar already written: the work the export builds again. */
const again = (ms: Measure[]) => {
	const seen = new Set<number>();
	let n = 0;
	for (const m of ms) {
		if (seen.has(m.written)) n += m.slots.length;
		seen.add(m.written);
	}
	return n;
};

describe("bars written out again", () => {
	for (const [name, chart] of Object.entries(SHAPES))
		test(`${name}: grow with plays times slots, while the chart does not`, () => {
			const [small, large] = [chart(1000, 50), chart(1000, 400)];
			expect(large.length / small.length).toBeLessThan(1.01);
			const [a, b] = [small, large].map((t) =>
				again(writtenMeasures(parseChart(t), { left: Number.POSITIVE_INFINITY })),
			);
			expect((b as number) / (a as number)).toBeGreaterThan(7);
		});

	for (const [name, chart] of Object.entries(SHAPES))
		test(`${name}: past the limit, the export refuses, saying what to do`, () => {
			const r = exportMusicXml(chart(2000, 1000));
			expect(r.ok).toBe(false);
			if (r.ok) return;
			expect(r.tooLarge).toBe(true);
			expect(r.diagnostics.map((d) => d.message)).toEqual([
				"the chart would write more than 250,000 notes, words and syllables again in MusicXML (bars its repeats, replays and jumps write out, and bars a % copies): play its busiest bars fewer times, copy fewer dense bars, or export one part",
			]);
		});

	test("the finding's chart, 40 KB, is refused at once", () => {
		const start = performance.now();
		const r = exportMusicXml(SHAPES["a Fine before the first bar"](20_000, 5_000));
		expect(r.ok).toBe(false);
		// Refused before a single event is built; the old export ran out of memory.
		expect(performance.now() - start).toBeLessThan(5_000);
	});

	test("at the limit a chart is written out; one slot past it, refused", () => {
		const chart = SHAPES["a Fine before the first bar"];
		// 101 plays of ten C chords in 4/4: 100 plays again, each 55: one for the measure,
		// four for its beats, and five for each chord (one, its symbol's three notes, its slash).
		expect(() => writtenMeasures(parseChart(chart(10, 101)), { left: 5500 })).not.toThrow();
		expect(() => writtenMeasures(parseChart(chart(10, 102)), { left: 5500 })).toThrow();
		expect(MAX_WRITTEN_OUT).toBe(250_000);
	});

	test("syllables count: a lyric row under a replayed bar", () => {
		const row = Array.from({ length: 600 }, () => "la").join(" ");
		const text = `## A\n|: C :|\nlyrics: | ${row} |\n${"## B\n| D |\n## A\n".repeat(2)}`;
		// No note sings them: the lyric staff writes them, and is charged for them.
		const staff = (left: number) => () =>
			lyricPartXml(parseChart(text), "P2", false, undefined, { left });
		expect(staff(10_000)).toThrow();
		expect(staff(15_000)).not.toThrow();
	});
});
