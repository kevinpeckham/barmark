/**
 * Bars written out again (a chart in play order, a repeat holding a repeat,
 * a replay) are bounded before their events are built: a 40 KB chart with
 * one dense bar under a large repeat once asked the export for about 100
 * million events (Vercel's Security Review on PR #435).
 */
import { describe, expect, test } from "bun:test";
import { parseChart } from "barmark";
import { MAX_WRITTEN_OUT, TooMuchWork } from "../src/budget.js";
import { exportMusicXml } from "../src/index.js";
import { lyricPartXml } from "../src/lyric-staff.js";
import { chargedMeasures, type Measure, writtenMeasures } from "../src/measures.js";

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
			// Just past it (about 10,000 a play again): some 10 MB if it were wrongly accepted.
			const r = exportMusicXml(chart(2000, 27));
			expect(r.ok).toBe(false);
			if (r.ok) return;
			expect(r.tooLarge).toBe(true);
			expect(r.diagnostics.map((d) => d.message)).toEqual([
				"the chart would write more than 250,000 notes, words and syllables in MusicXML beyond what it writes once (bars its repeats, replays and jumps write out, bars a % copies, bars every part plays, notes a hold carries on): play, copy or hold its busiest bars less, or export one part",
			]);
		});

	test("the finding's 40 KB bar of 20,000 chords is refused at once", () => {
		// By the charge alone: refused before a single event is built (the old export ran
		// out of memory). Played 100 times, not the finding's 5,000: a test without the
		// charge's stop then still ends in seconds.
		const parse = parseChart(SHAPES["a Fine before the first bar"](20_000, 100));
		expect(() => chargedMeasures(parse, { left: MAX_WRITTEN_OUT })).toThrow(TooMuchWork);
	});

	test("at the limit a chart is written out; one slot past it, refused", () => {
		const chart = SHAPES["a Fine before the first bar"];
		// 101 plays of ten C chords in 4/4: 100 plays again, each 55: one for the measure,
		// four for its beats, and five for each chord (one, its symbol's three notes, its slash).
		expect(() => writtenMeasures(parseChart(chart(10, 101)), { left: 5500 })).not.toThrow();
		expect(() => writtenMeasures(parseChart(chart(10, 101)), { left: 5499 })).toThrow();
		expect(() => writtenMeasures(parseChart(chart(10, 102)), { left: 5500 })).toThrow();
		expect(MAX_WRITTEN_OUT).toBe(250_000);
	});

	test("syllables count: a lyric row under a replayed bar", () => {
		const row = Array.from({ length: 600 }, () => "la").join(" ");
		const text = `## A\n|: C :|\nlyrics: | ${row} |\n${"## B\n| D |\n## A\n".repeat(2)}`;
		// No note sings them: the lyric staff writes them, and is charged for them and
		// for each token it reads (16,844 in all).
		const staff = (left: number) => () =>
			lyricPartXml(parseChart(text), "P2", false, undefined, { left });
		expect(staff(15_000)).toThrow();
		expect(staff(20_000)).not.toThrow();
	});
});
