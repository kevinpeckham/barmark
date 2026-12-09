/**
 * A short chart whose performance would be enormous is refused before it
 * is built: one 1,000-slot bar repeated `x400` (2 KB of chart) wrote 12.8 MB
 * of MIDI with a 1.22 GB peak. The work is charged before the performance
 * is built, so a refusal costs a fraction of a second.
 *
 * The hostile shapes run against a small limit given to `exportWithin`,
 * and are sized so that, were the charge to regress, building them would
 * cost megabytes, not gigabytes: the test fails, it does not exhaust the
 * machine. The full-size charts the review measured are only charged.
 */
import { describe, expect, spyOn, test } from "bun:test";
import { parseChart } from "barmark";
import { exportWithin } from "../src/export/index.js";
import { exportMidi } from "../src/index.js";
import { chargePerformance, MAX_PLAYED_EVENTS } from "../src/perform/budget.js";
import { timeline } from "../src/perform/perform.js";
import * as tempo from "../src/perform/tempo.js";
import { tracksOf } from "../src/perform/tracks.js";

const rep = (s: string, n: number, sep = " ") => Array.from({ length: n }, () => s).join(sep);
const slots = (n: number, slot = "C") => rep(slot, n);
const long = (n: number, ch = "a") => ch.repeat(n);
/** A syllable of `k` elided parts, each `ch`. */
const elided = (k: number, ch: string) => rep(ch, k, "~");

const message = (limit: number) =>
	`the chart would play more than ${limit.toLocaleString("en-US")} notes and events in MIDI (its repeats, replays and jumps played out, on every track): play its busiest bars fewer times, or export one part`;

/** What the export charges for `text`, without building anything. */
function charged(text: string): number {
	const parse = parseChart(text);
	const work = { left: Number.MAX_SAFE_INTEGER };
	chargePerformance(parse, timeline(parse.events).bars, tracksOf(parse), work);
	return Number.MAX_SAFE_INTEGER - work.left;
}

const SMALL = 20_000;
const RAMP = "time: 1/16, tempo: 120\n| C |\ntempo: rit. to 60\n";

/** Each charges two to ten times SMALL; unrefused, each builds a few megabytes at most. */
const HOSTILE: Record<string, string> = {
	"a 1,000-slot bar repeated": `| ${slots(1000)} | x40\n`,
	"pedal on every slot": `| ${slots(1000, "+C")} | x40\n`,
	"two parts, each a dense bar": `part: A = Piano\npart: B = Piano\nA | ${slots(500)} | x40\nB | ${slots(500)} | x40\n`,
	"a part's lines": `part: P = Piano\nP.RH | ${slots(500)} | x40\nP.LH | ${slots(500, "{C3}")} | x40\n`,
	"a long word repeated": `| C "${long(10_000)}" | x20\n`,
	"a long syllable repeated": `| {G4}:${long(10_000)} | x20\n`,
	"words of 63 euro signs": `| ${rep(`"${long(63, "€")}"`, 14)} C | x60\n`,
	"a lyric row of elided euro signs": `| C | x40\nlyrics: | ${rep(elided(63, "€"), 8)} |\n`,
	"note sets singing elided euro signs": `| ${rep(`{G4}:${elided(63, "€")}`, 8)} | x40\n`,
	"a ramp over long bars of short beats": `${RAMP}| [32/2] C | x200\n`,
	"a ramp with a fermata each pass": `${RAMP}| [32/2] C | ... | x200\n`,
	"replays of a dense section": `## A\n| ${slots(1000)} |\n${"## B\n| D |\n## A\n".repeat(40)}`,
};

/** The review's charts at full size: only charged here, since unrefused they cost gigabytes. */
const FULL: Record<string, string> = {
	x400: `| ${slots(1000)} | x400\n`,
	x10000: `| ${slots(1000)} | x10000\n`,
	"14 words of 63 euro signs x10000": `| ${rep(`"${long(63, "€")}"`, 14)} C | x10000\n`,
	"144 words of 63 euro signs x10000": `| ${rep(`"${long(63, "€")}"`, 144)} C | x10000\n`,
	"a lyric row of elided euro signs x10000": `| C | x10000\nlyrics: | ${rep(elided(63, "€"), 8)} |\n`,
	"note sets singing elided euro signs x10000": `| ${rep(`{G4}:${elided(63, "€")}`, 8)} | x10000\n`,
	"a ramp of 256 beats a bar x8700": `${RAMP}| [32/2] C | x8700\n`,
};

describe("the export's limit", () => {
	for (const [name, chart] of Object.entries(HOSTILE))
		test(`${name}: refused at once, saying what to do`, () => {
			expect(charged(chart)).toBeGreaterThan(2 * SMALL);
			const start = performance.now();
			const r = exportWithin(chart, {}, SMALL);
			const ms = performance.now() - start;
			expect(r.ok).toBe(false);
			if (r.ok) return;
			expect(r.tooLarge).toBe(true);
			expect(r.diagnostics.map((d) => [d.severity, d.message])).toEqual([
				["error", message(SMALL)],
			]);
			expect(ms).toBeLessThan(1_000);
		});

	for (const [name, chart] of Object.entries(FULL))
		test(`the review's ${name} charges past the limit, quickly`, () => {
			const start = performance.now();
			expect(charged(chart)).toBeGreaterThan(MAX_PLAYED_EVENTS);
			expect(performance.now() - start).toBeLessThan(1_000);
		});

	test("exportMidi refuses with its own limit's message", () => {
		const r = exportMidi(`| ${slots(100)} | x501\n`);
		expect(r).toEqual({ ok: false, tooLarge: true, diagnostics: [expect.anything()] });
		if (!r.ok) expect(r.diagnostics[0]?.message).toBe(message(250_000));
	});

	test("the charge refuses before the tempo map is built", () => {
		// The review's 66-byte ramp: 8,700 plays of 256 tempo points each, had the map come first.
		const spy = spyOn(tempo, "tempoMap");
		try {
			const r = exportWithin(`${RAMP}| [32/2] C | x8700\n`, {}, SMALL);
			expect(r.ok).toBe(false);
			expect(spy).not.toHaveBeenCalled();
			// The spy does see the map when a chart is accepted.
			expect(exportWithin(`${RAMP}| [32/2] C |\n`, {}, SMALL).ok).toBe(true);
			expect(spy).toHaveBeenCalledTimes(1);
		} finally {
			spy.mockRestore();
		}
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

	test("the limit itself: 250,000, a dense bar just under it exports and just over is refused", () => {
		expect(MAX_PLAYED_EVENTS).toBe(250_000);
		// 100 slots of five events each a play: 500 plays is the limit exactly.
		expect(exportMidi(`| ${slots(100)} | x500\n`).ok).toBe(true);
		expect(exportMidi(`| ${slots(100)} | x501\n`).ok).toBe(false);
	});

	test("text just under the limit writes about three bytes a unit", () => {
		// 14 words of 64 units and a C (five) a bar: 901 a play, 277 plays 249,577.
		const chart = `| ${rep(`"${long(63, "€")}"`, 14)} C | x277\n`;
		expect(charged(chart)).toBe(249_577);
		const r = exportMidi(chart);
		expect(r.ok).toBe(true);
		// Each € is three bytes in the file: 14 × 277 words of 189 bytes is 733,236, the rest a few kilobytes.
		if (r.ok) expect(r.bytes.length).toBeLessThan(4 * MAX_PLAYED_EVENTS);
		if (r.ok) expect(r.bytes.length).toBeGreaterThan(733_236);
	});
});

describe("what multiplies is charged", () => {
	const one = charged("| C |\n");

	test("plays, replays, parts and lines", () => {
		expect(one).toBe(5);
		expect(charged("| C | x4\n")).toBe(4 * one);
		// Three plays of a C, and the headings "A", "B", "A": two units each.
		expect(charged("## A\n| C |\n## B\n| C |\n## A\n")).toBe(3 * one + 3 * 2);
		expect(charged("part: A = Piano\npart: B = Piano\nA | C |\nB | C |\n")).toBe(2 * one);
		const chord = "{C4 E4 G4}";
		expect(charged(`part: P = Piano\nP.RH | ${chord} |\nP.LH | ${chord} |\n`)).toBe(
			2 * charged(`part: P = Piano\nP | ${chord} |\n`),
		);
	});

	test("a melodic part's harmony track is charged for every line it plays", () => {
		// Line A: its pedal walk (2) and `C` (4) and `{C4}` (2); line B: pedal (2), two note sets (4);
		// the harmony track: pedal (2), line A (6) and line B (4). 8 + 6 + 12.
		const chart = "part: V = Voice, instrument: voice\nV.A | C {C4} |\nV.B | {D4} {E4} |\n";
		expect(charged(chart)).toBe(26);
	});

	test("a group's members each count", () => {
		expect(charged("| C_D_E |\n")).toBe(charged("| C D E |\n"));
	});

	test("a text costs one and its length, as written to the file", () => {
		expect(charged(`| C "${long(640)}" | x4\n`) - charged('| C "a" | x4\n')).toBe(4 * 639);
		// A syllable is written with a space after it when it ends its word; elided parts joined by ‿.
		expect(charged("| {G4}:la |\n")).toBe(2 + 1 + 1 + 3);
		expect(charged("| {G4}:a~b |\n")).toBe(2 + 1 + 1 + 4);
		expect(charged(`| {G4}:${long(640)} | x4\n`) - charged("| {G4}:a | x4\n")).toBe(4 * 639);
		expect(charged(`| C "${long(10, "€")}" |\n`)).toBe(one + 11);
		expect(charged("| @Bridge | C |\n")).toBe(one + 7);
		expect(charged("## Verse\n| C |\n")).toBe(one + 6);
	});

	test("a ramp's tempo points and a fermata", () => {
		// Under the rit., each of the two bars: four beats.
		const steady = charged("tempo: 120\n| C |\n| C | C |\n");
		expect(charged("tempo: 120\n| C |\ntempo: rit. to 60\n| C | C |\n")).toBe(steady + 2 * 4);
		expect(charged("tempo: 120\n| C | ... |\n")).toBe(charged("tempo: 120\n| C |\n") + 1);
	});
});
