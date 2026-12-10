/**
 * What the work budget charges is what the export builds (Vercel's Security
 * Review, finding 58): a note set's pitches, a voicing's, a group's members',
 * a hold's, words, syllables and text by their length, and a bar a `%`
 * copies, not one unit a slot. A few kilobytes of chart once wrote hundreds
 * of megabytes of MusicXML.
 */
import { describe, expect, test } from "bun:test";
import { extractPart, parseChart } from "barmark";
import { MAX_WRITTEN_OUT, TooMuchWork, type Work } from "../src/budget.js";
import { exportMusicXml } from "../src/index.js";
import { lyricPartXml } from "../src/lyric-staff.js";
import { chargedMeasures, writtenMeasures } from "../src/measures.js";
import { exportCharge } from "../src/score.js";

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
function charge(parse: ReturnType<typeof parseChart>, work: Work = { left: BIG }): number {
	const left = work.left;
	writtenMeasures(parse, work);
	return left - work.left;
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

	test("a lyric row with no melody: its syllables in the part, which builds them, and on the lyric staff", () => {
		const row = `lyrics: | ${"a".repeat(1000)} |\n`;
		const text = `## A\n|: C :|\n${row}${"## B\n| D |\n## A\n".repeat(2)}`;
		const work = { left: BIG };
		lyricPartXml(parseChart(text), "P2", false, undefined, work);
		expect(BIG - work.left).toBeGreaterThanOrEqual(2 * 1000);
		expect(chargeOf(text)).toBeGreaterThanOrEqual(2 * 1000);
	});

	test("Vercel's finding 60: a chord bar under 10,000 syllables, played 5,000 times", () => {
		const text = inPlayOrder("C", 5000, `lyrics: | ${rep("a", 10_000)} |\n`);
		expect(() => chargedMeasures(parseChart(text), { left: MAX_WRITTEN_OUT })).toThrow(TooMuchWork);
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

	test("a lyric staff: its rhythm, every verse's onsets together, in a bar written again", () => {
		const rows = [1, 2, 3].map((v) => `lyrics ${v}: | ${rep("la", 300)} |\n`).join("");
		const text = inPlayOrder("C", 3, rows);
		const work = { left: BIG };
		lyricPartXml(parseChart(text), "P2", false, undefined, work);
		// Beyond what its measures charge every part: twice again, the three verses' 900
		// tokens read, and their 300 shared onsets, each a slash of one value.
		expect(BIG - work.left - chargeOf(text)).toBe(2 * (900 + 300 * 2));
	});

	test("a lyric staff: rows that don't align, each segment in the values it is written in", () => {
		const rows = [199, 211].map((n, v) => `lyrics ${v + 1}: | ${rep("a", n)} |\n`).join("");
		const text = `time: 32/2\n${inPlayOrder("C", 3, rows)}`;
		const work = { left: BIG };
		const xml = lyricPartXml(parseChart(text), "P2", false, undefined, work);
		// Two of the three plays are charged: at least two thirds of the staff's notes.
		const notes = xml.split("<note>").length - 1;
		expect(notes).toBeGreaterThan(3 * (199 + 211));
		expect(3 * (BIG - work.left - chargeOf(text))).toBeGreaterThanOrEqual(2 * notes);
	});
});

describe("exact charges, each term", () => {
	// Each chart plays three times in play order: the bar is charged twice.
	test("a held syllable costs one", () => {
		const held = chargeOf(inPlayOrder(`{G4}:la ${rep("{G4}:/", 99)}`, 3));
		// "la": one, its one part and its two letters; each of 99 held: one.
		expect(held - chargeOf(inPlayOrder(rep("{G4}", 100), 3))).toBe(2 * (4 + 99));
	});

	test("a rest off the beat is written in a rest's values", () => {
		// 4/4: the measure 5; C 5; its member C 5; the dotted rest from 2.5, cut at the beat: 1 + 2.
		expect(chargeOf(`time: 4/4\n${inPlayOrder("C C_--.", 3)}`)).toBe(2 * 18);
	});

	test("a group's members, each its own length and start", () => {
		// 7/8: the measure 8; the first member from 0, one value: 1 + 100; the second
		// from 1.75, off the beat, two values: 1 + 200.
		expect(chargeOf(`time: 7/8\n${inPlayOrder(`${set(100)}_${set(100)}`, 3)}`)).toBe(2 * 310);
	});

	test("a slot off the beat, from where it starts", () => {
		// 3/4: the measure 4; from 0, one value: 101; from 1.5, two: 201.
		expect(chargeOf(`time: 3/4\n${inPlayOrder(`${set(100)} ${set(100)}`, 3)}`)).toBe(2 * 306);
	});

	test("a rest ends a hold", () => {
		// The measure 5, the note set 101, the rest 2, the hold of nothing 2.
		expect(chargeOf(inPlayOrder(`${set(100)} -- /`, 3))).toBe(2 * 110);
	});

	test("a chord after a note set ends its hold", () => {
		// The measure 5, the note set 101, C 5, the hold of a chord (a slash) 2.
		expect(chargeOf(inPlayOrder(`${set(100)} C /`, 3))).toBe(2 * 113);
	});

	test("a tacet bar writes no slots and ends a hold", () => {
		// Part B's bars, written out in play order: the note set (free), its hold (free
		// but for its 100 notes), the hold again (5 + 101), B's tacet bar (free), the
		// hold twice after it, holding nothing (7 each), and the tacet bar again (5).
		const text = `part: A = X\npart: B = Y\nA | C |\nB | ${set(100)} |\nA |: D | x2\nB |: / | x2\nA | E :|\n`;
		expect(charge(extractPart(text, "B") as never)).toBe(100 + 106 + 7 + 7 + 5);
	});

	test("a tacet bar written again ends a hold too", () => {
		// Part B's bars in play order: the note set (free), again (106), B's tacet bar
		// (free), the note set twice more (106 each), the tacet bar again (5), then a
		// hold written once, holding nothing after the tacet bar: free.
		const text = `part: A = X\npart: B = Y\nA |: D | x2\nB |: ${set(100)} | x2\nA | E :|\nA | F |\nB | / |\n`;
		expect(charge(extractPart(text, "B") as never)).toBe(3 * 106 + 5);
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

describe("a bar every part plays (tutti) is free in the export's first stream only", () => {
	const parts = (n: number) =>
		Array.from({ length: n }, (_, i) => `part: P${i} = Part ${i}\n`).join("");
	const text = `${parts(3)}| ${set(200)} |\n`;
	const tutti = new Set([4]);

	test("the first part's stream writes it free; each after pays for it in full", () => {
		const work: Work = { left: BIG, tutti };
		const each = ["P0", "P1", "P2"].map((p) => charge(extractPart(text, p) as never, work));
		expect(each[0]).toBe(0);
		expect(each[1]).toBeGreaterThanOrEqual(200);
		expect(each[2]).toBe(each[1] as number);
	});

	test("a part's second line pays too, and a lyric staff never", () => {
		const lined = `part: P = Piano, lines: A B\nP.A | {C4} |\nP.B | {C3} |\n| ${set(200)} |\n`;
		const work: Work = { left: BIG, tutti: new Set([4]) };
		const a = charge(extractPart(lined, "P", "A") as never, work);
		const b = charge(extractPart(lined, "P", "B") as never, work);
		expect([a, b >= 1]).toEqual([0, true]);
		const before = work.left;
		lyricPartXml(parseChart(lined), "P2", false, undefined, work);
		expect(before - work.left).toBe(0);
	});
});

describe("full size, refused by the charge before anything is built", () => {
	const refused = (text: string) =>
		expect(() => chargedMeasures(parseChart(text), { left: MAX_WRITTEN_OUT })).toThrow(TooMuchWork);

	test("the finding's chart: 10,000 pitches played 5,000 times in play order", () =>
		refused(inPlayOrder(set(10_000), 5_000)));

	test("a note set of 1,000 pitches copied by 5,000 `%`", () =>
		refused(`| ${set(1000)} |${" % |".repeat(5000)}\n`));

	test("a bar of 10,000 notes that 26 parts play: refused in the 26th", () => {
		// Each part charged in turn, as the export does, but none built: the export
		// builds and writes the 25 parts before (about 31 MB) first.
		const text = `${Array.from({ length: 26 }, (_, i) => `part: P${i} = Part ${i}\n`).join("")}| ${set(10_000)} |\n`;
		const work: Work = { left: MAX_WRITTEN_OUT, tutti: new Set([27]) };
		const labels = Array.from({ length: 26 }, (_, i) => `P${i}`);
		const last = labels.pop() as string;
		for (const label of labels) chargedMeasures(extractPart(text, label) as never, work);
		expect(work.left).toBe(MAX_WRITTEN_OUT - 24 * (6 + 10_000));
		expect(() => chargedMeasures(extractPart(text, last) as never, work)).toThrow(TooMuchWork);
	});

	// Held notes are tied: wrongly accepted, this one would take some 540 MB, so the charge alone.
	test("a note set of 1,000 pitches held on over 260 bars", () =>
		refused(`| ${set(1000)} |${" / |".repeat(260)}\n`));

	test("a chart that writes itself once is exported, however dense", () => {
		const r = exportMusicXml(`| ${set(5000)} |\n`);
		expect(r.ok).toBe(true);
	});
});

describe("just past the limit, the export refuses, saying so", () => {
	const MESSAGE =
		"the chart would write more than 250,000 notes, words and syllables in MusicXML beyond what it writes once (bars its repeats, replays and jumps write out, bars a % copies, bars every part plays, notes a hold carries on): play, copy or hold its busiest bars less, or export one part";
	// Each writes some 30 MB if wrongly accepted: no more.
	const CHARTS: [string, string][] = [
		["played again", inPlayOrder(set(1000), 251)],
		["copied by `%`", `| ${set(1000)} |${" % |".repeat(250)}\n`],
	];
	for (const [name, text] of CHARTS)
		test(name, () => {
			const r = exportMusicXml(text);
			expect(r).toMatchObject({ ok: false, tooLarge: true });
			if (!r.ok) expect(r.diagnostics.map((d) => d.message)).toEqual([MESSAGE]);
		});
});

describe("the terms the second review's mutants showed untested", () => {
	test("every verse a measure written again carries, not the first alone", () => {
		// A bar played once sings every verse; its replay writes it again, under both.
		const verses = (rows: string) => `## A\n| C |\n${rows}## A\n`;
		const second = (n: number) =>
			chargeOf(verses(`lyrics 1: | aaaaaaaaaa |\nlyrics 2: | ${"b".repeat(n)} |\n`));
		// Each letter of the second verse's syllable: one.
		expect(second(40) - second(20)).toBe(20);
	});

	test("a hold in a bar written once, timed from where it starts: the note set's notes, not the bar's last", () => {
		expect(chargeOf(`| ${set(1000)} | / {C4} |\n`)).toBe(1000);
	});

	test("a hold that is a group's member, in a bar written once", () => {
		expect(chargeOf(`| ${set(1000)} | /_{C4} |\n`)).toBe(1000);
	});

	test("two parts: the second pays for a tutti bar, through the export", () => {
		// The measure's five (one and four beats) and the note set's slot, 1 + 200.
		expect(exportCharge(`part: A = X\npart: B = Y\n| ${set(200)} |\n`)).toBe(206);
	});

	test("three parts: each after the first pays for the tutti bar, and none for its own bars", () => {
		const text = `part: A = X\npart: B = Y\npart: C = Z\n| ${set(200)} |\nA | ${set(50)} |\nB | ${set(60)} |\nC | ${set(70)} |\n`;
		expect(exportCharge(text)).toBe(2 * 206);
	});

	test("a lyric staff's rest, in a rest's values; an off-beat segment, from where it starts", () => {
		const staff = (meter: string, row: string) => {
			const text = `time: ${meter}\n${inPlayOrder("C", 3, `lyrics: | ${row} |\n`)}`;
			const work = { left: BIG };
			lyricPartXml(parseChart(text), "P2", false, undefined, work);
			return BIG - work.left - chargeOf(text);
		};
		// Each token one, each segment one and its values, the bar charged twice. In 12/8, a third of
		// the bar is two quarters: the two slashes two values each (a dotted quarter and
		// an eighth; two quarters), the rest two (an eighth and a dotted quarter rest,
		// where a note is one half). In 3/4: a rest of one value, and a slash from the
		// middle of beat two in two (from the bar's start, one).
		expect([staff("12/8", "a a --"), staff("3/4", "-- a")]).toEqual([
			2 * (3 + 3 + 3 + 3),
			2 * (2 + 2 + 3),
		]);
	});
});

test("syllables are built after the charge: a refusal takes no longer than the charge alone", () => {
	// 10,000 syllables under a bar played 100 times: a million syllables if they were
	// built first. Refused, the whole walk takes about what the charge alone does.
	const parse = parseChart(inPlayOrder("C", 100, `lyrics: | ${rep("a", 10_000)} |\n`));
	const refusal = (f: () => unknown) => {
		let best = Number.POSITIVE_INFINITY;
		for (let k = 0; k < 3; k++) {
			const t = performance.now();
			expect(f).toThrow(TooMuchWork);
			best = Math.min(best, performance.now() - t);
		}
		return best;
	};
	const charged = refusal(() => chargedMeasures(parse, { left: MAX_WRITTEN_OUT }));
	const written = refusal(() => writtenMeasures(parse, { left: MAX_WRITTEN_OUT }));
	expect(written).toBeLessThan(5 * charged + 20);
});

describe("a lyric staff pays for every verse's tokens it reads", () => {
	const staffCharge = (text: string) => {
		const work = { left: BIG };
		lyricPartXml(parseChart(text), "P2", false, undefined, work);
		return BIG - work.left - chargeOf(text);
	};

	test("fifty verses sharing one onset: each verse's token, beside the one segment", () => {
		const rows = (n: number) =>
			Array.from({ length: n }, (_, v) => `lyrics ${v + 1}: | -- |\n`).join("");
		// The bar charged twice; each time, one more for each verse's breath.
		expect(
			staffCharge(inPlayOrder("C", 3, rows(50))) - staffCharge(inPlayOrder("C", 3, rows(1))),
		).toBe(2 * 49);
	});

	test("2,000 verses under a bar played 9,990 times: refused by the charge", () => {
		// The second review's 39 KB chart: accepted at 219,812, it took 17.5 s under Node.
		const rows = Array.from(
			{ length: 2000 },
			(_, v) => `lyrics ${v + 1}: | ${v ? "--" : "a"} |\n`,
		).join("");
		const text = `| Fine |\n## A x10\n| C | x999\n${rows}## B\n| D | D.C. al Fine |\n`;
		let threw: unknown = null;
		try {
			lyricPartXml(parseChart(text), "P2", false, undefined, { left: MAX_WRITTEN_OUT });
		} catch (e) {
			threw = e;
		}
		expect(threw).toBeInstanceOf(TooMuchWork);
	});
});
