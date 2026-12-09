/**
 * What the work budget charges is what the export builds (Vercel's Security
 * Review, finding 58): a note set's pitches, a voicing's, a group's members',
 * a hold's, words, syllables and text by their length, and a bar a `%`
 * copies, not one unit a slot. A few kilobytes of chart once wrote hundreds
 * of megabytes of MusicXML.
 */
import { describe, expect, test } from "bun:test";
import { extractPart, parseChart } from "barmark";
import { exportMusicXml } from "../src/index.js";
import { lyricPartXml } from "../src/lyric-staff.js";
import { writtenMeasures } from "../src/measures.js";

const NAMES = ["C", "D", "E", "F", "G", "A", "B"];
/** A note set of `k` pitches. */
const set = (k: number) =>
	`{${Array.from({ length: k }, (_, i) => `${NAMES[i % 7]}${2 + (i % 4)}`).join(" ")}}`;
const rep = (s: string, k: number, sep = " ") => Array.from({ length: k }, () => s).join(sep);

/** A bar line played `p` times in play order: a Fine before the first bar and a D.C. al Fine. */
const inPlayOrder = (bar: string, p: number, after = "") =>
	`| Fine |\n| ${bar} | x${p}\n${after}| D | D.C. al Fine |\n`;

const BIG = 1e12;
/** What a parse's measures charge the work budget. */
function charge(parse: ReturnType<typeof parseChart>): number {
	const work = { left: BIG };
	writtenMeasures(parse, work);
	return BIG - work.left;
}
const chargeOf = (text: string) => charge(parseChart(text));

describe("the work budget charges what a measure writes", () => {
	test("a note set's pitches, each", () => {
		// Played three times: twice again, 200 pitches each time.
		expect(chargeOf(inPlayOrder(set(200), 3))).toBeGreaterThanOrEqual(2 * 200);
	});

	test("a group's members' pitches", () => {
		expect(chargeOf(inPlayOrder(`${set(100)}_${set(100)}`, 3))).toBeGreaterThanOrEqual(2 * 200);
	});

	test("a voiced chord in a piano part: its voicing's notes", () => {
		const voiced = rep("Cmaj7{E3 G3 B3 E4 G4 B4}", 50);
		const text = `part: P = Piano, instrument: piano\nP | Fine |\nP | ${voiced} | x3\nP | D | D.C. al Fine |\n`;
		const part = extractPart(text, "P");
		if (!part) throw new Error("no part");
		// Twice again, fifty chords of six notes each: their notes over both staves.
		expect(charge(part)).toBeGreaterThanOrEqual(2 * 50 * 6);
	});

	test("a hold of a note set: the notes it sounds again", () => {
		expect(chargeOf(inPlayOrder(`${set(200)} | /`, 3))).toBeGreaterThanOrEqual(2 * 2 * 200);
	});

	test("a hold of a note set, even in bars written once: the notes it sounds again", () => {
		expect(chargeOf(`| ${set(200)} | / | / |\n`)).toBeGreaterThanOrEqual(2 * 200);
	});

	test("a note set written in tied values: its notes in each", () => {
		// Five quarters: a whole note tied to a quarter, 200 notes each, twice again.
		expect(chargeOf(`time: 5/4\n${inPlayOrder(set(200), 3)}`)).toBeGreaterThanOrEqual(2 * 2 * 200);
	});

	test("a long word: its length", () => {
		expect(chargeOf(inPlayOrder(`"${"a".repeat(1000)}" C`, 3))).toBeGreaterThanOrEqual(2 * 1000);
	});

	test("a long syllable sung on a note: its length", () => {
		expect(chargeOf(inPlayOrder(`{G4}:${"a".repeat(1000)}`, 3))).toBeGreaterThanOrEqual(2 * 1000);
	});

	test("a long syllable on a lyric staff: its length there, not in the part, which writes none", () => {
		const row = `lyrics: | ${"a".repeat(1000)} |\n`;
		const text = `## A\n|: C :|\n${row}${"## B\n| D |\n## A\n".repeat(2)}`;
		const work = { left: BIG };
		lyricPartXml(parseChart(text), "P2", false, undefined, work);
		expect(BIG - work.left).toBeGreaterThanOrEqual(2 * 1000);
		expect(chargeOf(text)).toBeLessThan(1000);
	});

	test("a heading written again: its length", () => {
		// Two replays write the heading over bar 1 again.
		const h = `## ${"H".repeat(1000)}\n`;
		const text = `${h}| C |\n## B\n| D |\n${h}${h}`;
		expect(chargeOf(text)).toBeGreaterThanOrEqual(2 * 1000);
	});

	test("a rehearsal mark written again: its length", () => {
		const text = `| Fine |\n| @${"R".repeat(60)} | C | x3\n| D | D.C. al Fine |\n`;
		expect(chargeOf(text)).toBeGreaterThanOrEqual(2 * 60);
	});

	test("a lyric staff: every verse's onsets in a bar written again", () => {
		const rows = [1, 2, 3].map((v) => `lyrics ${v}: | ${rep("la", 300)} |\n`).join("");
		const text = inPlayOrder("C", 3, rows);
		const work = { left: BIG };
		lyricPartXml(parseChart(text), "P2", false, undefined, work);
		// Beyond what its measures charge every part: twice again, three verses of 300 onsets.
		expect(BIG - work.left - chargeOf(text)).toBeGreaterThanOrEqual(2 * 3 * 300);
	});
});

describe("a bar a `%` copies is charged, even written once", () => {
	test("each `%` pays for the dense bar it copies", () => {
		expect(chargeOf(`| ${set(200)} |${" % |".repeat(5)}\n`)).toBeGreaterThanOrEqual(5 * 200);
	});

	test("the bar it copies, written once, is not", () => {
		expect(chargeOf(`| ${set(200)} | C |\n`)).toBe(0);
	});
});

describe("full size, refused before anything large is built", () => {
	const MESSAGE =
		"the chart would write more than 250,000 notes, words and syllables again in MusicXML (bars its repeats, replays and jumps write out, and bars a % copies): play its busiest bars fewer times, copy fewer dense bars, or export one part";

	test("the finding's chart: 10,000 pitches played 5,000 times in play order", () => {
		const start = performance.now();
		const r = exportMusicXml(inPlayOrder(set(10_000), 5_000));
		expect(performance.now() - start).toBeLessThan(5_000);
		expect(r.ok).toBe(false);
		if (r.ok) return;
		expect(r.tooLarge).toBe(true);
		expect(r.diagnostics.map((d) => d.message)).toEqual([MESSAGE]);
	});

	test("a note set of 1,000 pitches copied by 5,000 `%`", () => {
		const start = performance.now();
		const r = exportMusicXml(`| ${set(1000)} |${" % |".repeat(5000)}\n`);
		expect(performance.now() - start).toBeLessThan(5_000);
		expect(r.ok).toBe(false);
		if (r.ok) return;
		expect(r.tooLarge).toBe(true);
		expect(r.diagnostics.map((d) => d.message)).toEqual([MESSAGE]);
	});

	test("a chart that writes itself once is exported, however dense", () => {
		const r = exportMusicXml(`| ${set(5000)} |\n`);
		expect(r.ok).toBe(true);
	});
});
