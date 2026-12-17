/**
 * The work budget: what the sheet writes is counted before the body is
 * written, and a chart past it is refused, never written.
 */
import { describe, expect, test } from "bun:test";
import { parseChart } from "barmark";
import { limitFor, MAX_WRITTEN, workOf } from "../src/export/budget.js";
import { exportWithin } from "../src/export/index.js";
import { Losses } from "../src/export/losses.js";
import { layout, occurrences } from "../src/export/plan.js";
import { sheetOf } from "../src/export/sheet.js";
import { exportLyricsheet } from "../src/index.js";

/** One sung bar of `chords` chords, its section replayed by `replays` headings. */
const replayed = (chords: number, replays: number) =>
	`# T\n## V\n|${" C".repeat(chords)} |\nlyrics: | la |\n${"\n## V\n".repeat(replays)}`;

/** `verses` verses stacked on the first bar of a section of `bars` bars. */
function stacked(verses: number, bars: number): string {
	const sung = Array.from({ length: verses }, (_, i) => `lyrics ${i + 1}: | w${i} |\n`).join("");
	const rest = Array.from(
		{ length: Math.ceil((bars - 1) / 100) },
		(_, r) => `|${" C |".repeat(Math.min(100, bars - 1 - r * 100))}`,
	).join("\n");
	return `# T\n## V\n| C |\n${sung}${rest}\n`;
}

const refused = (r: ReturnType<typeof exportLyricsheet>) => {
	expect(r.ok).toBe(false);
	if (r.ok) return;
	expect(r.tooLarge).toBe(true);
	expect(r.diagnostics[0]?.message).toStartWith("the sheet could be longer than ");
	expect(r.diagnostics[0]?.message).toContain(
		"characters (2,000,000 and the chart's own length): it writes a section in full",
	);
	expect(r.diagnostics[0]?.severity).toBe("error");
};

describe("the work budget", () => {
	test("a bar of 2,000 chords sung 1,001 times (an 8 KB chart) is refused, not written", () => {
		refused(exportLyricsheet(replayed(2000, 1000), { diagrams: "guitar" }));
		refused(exportLyricsheet(replayed(2000, 1000)));
	});

	test("2,100 verses stacked on a 1,000-bar section (a 40 KB chart) are refused, not written", () => {
		refused(exportLyricsheet(stacked(2100, 1000)));
	});

	test("the count is exact: one bar of two chords in 4/4 charges 128", () => {
		// The header ({title: T}, {time: 4/4}) 23; a grid's own lines 70; the bar 3 and two for each of four
		// cells, C and G 2 each (its name and the `~` a cell joins its chords with); its row 20. The sheet is
		// 83 characters.
		const chart = "# T\n| C G |\n";
		expect(exportWithin(chart, {}, 128).ok).toBe(true);
		const r = exportWithin(chart, {}, 127);
		expect(r.ok ? null : [r.tooLarge, r.diagnostics[0]?.message.slice(0, 31)]).toEqual([
			true,
			"the sheet could be longer than ",
		]);
	});

	test("words, syllables, a mark, a heading and text around a line are charged with their lengths", () => {
		// Header 23; the verse 46 and its name twice, 10; C 3 + 1, word 4 + 4, mark 1 + 5 and the row it
		// could start 20; syllable 1 + 2 + 2; the line 2 and "Note" as a comment 4 + 12: 140.
		const chart = '# T\n## Verse\nNote\n| @A | "loud" C |\nlyrics: | la |\n';
		expect(exportWithin(chart, {}, 140).ok).toBe(true);
		expect(exportWithin(chart, {}, 139).ok).toBe(false);
	});

	test("a change is charged against the bar played before, across sections, as the writer writes it", () => {
		// B's first bar is in D, as A's last was: no change line before it. Header 23; each grid 72;
		// three bars of 13 and rows of 20; {comment: Key: D} and {key: D} once, before A's second bar.
		const chart = "# T\n## A\n| C |\nkey: D\n| D |\n\n## B\n| E |\n";
		const r = exportLyricsheet(chart);
		expect(r.ok && r.text.split("{key: D}").length).toBe(2);
		exact(chart, 23 + 2 * 72 + 3 * 33 + 18 + 9);
	});

	test("a refusal keeps the chart's warnings after its own", () => {
		const r = exportLyricsheet(`${replayed(2000, 1000)}| C\n`);
		refused(r);
		if (!r.ok) expect(r.diagnostics[1]?.message).toBe("missing trailing |");
	});

	/** The charge `exportWithin` passes at and refuses one below. */
	const exact = (chart: string, charge: number) => {
		expect(exportWithin(chart, {}, charge).ok).toBe(true);
		expect(exportWithin(chart, {}, charge - 1).ok).toBe(false);
	};

	test("text around a run of bar lines is charged once per run, as it is written", () => {
		// Header 23; the grid 70 and its name 2; three bars of 3 + 2 × 4 and C 2; each row 20; "Note" 16 once.
		exact("# T\n## V\nNote\n| C |\n| C |\n| C |\n", 210);
		exact("# T\n## V\nNote\n| C | C | C |\n", 170);
	});

	test("a hymn of 64 one-bar lines and 30 stacked verses under a 2 KB note exports", () => {
		const verses = Array.from({ length: 30 }, (_, v) => `lyrics ${v + 1}: | la${v} |\n`).join("");
		const lines = Array.from({ length: 64 }, () => `| C |\n${verses}`).join("");
		const r = exportLyricsheet(`# Hymn\n## Verse\n${"n".repeat(2000)}\n${lines}`);
		expect(r.ok).toBe(true);
	});

	test("stacked verses are charged their own words", () => {
		// Header 23; each verse: its own lines 46 and its name 2, C 4, its syllable 5, its line 2.
		exact("# T\n## V\n| C |\nlyrics 1: | la |\nlyrics 2: | lo |\n", 23 + 2 * 59);
	});

	test("a change of key, time or tempo before a line is charged with the lines it writes", () => {
		// Header 23; the grid 72; two bars of 13 and rows of 20; before the second,
		// {comment: Key: D} and {key: D} with their newlines: 18 and 9.
		exact("# T\n## V\n| C |\nkey: D\n| C |\n", 23 + 72 + 2 * 33 + 18 + 9);
	});

	test("a bar's cells are charged by the bar's own meter, as the grid writes them", () => {
		// `[2/4]` in 4/4 writes two cells: header 23, the grid 70, the bar 3 + 2 × 2 and C 2, its row 20.
		exact("# T\n| [2/4] C |\n", 122);
	});

	test("a chord is charged with its name's length, a note set with its notes'", () => {
		// Header 23, the grid 70, the bar 11, Cmaj7 5 and its `~`, its row 20.
		exact("# T\n| Cmaj7 |\n", 130);
		// {C3 E3 G3} in a grid: 1, 4 for each note (`*C,E,G`, a note at most three letters and its comma)
		// and its `~`.
		exact("# T\n| {C3 E3 G3} |\n", 138);
	});

	test("a fermata is charged 6 wherever it stands, in a grid (` | *…`) and in a lyric line (`[*…] `)", () => {
		exact("# T\n| C | G |\n", 139);
		for (const chart of [
			"# T\n| C | ... | G |\n",
			"# T\n| ... | C | G |\n",
			"# T\n| C | G | ... |\n",
		])
			exact(chart, 145);
		exact("# T\n## V\n| C | G |\nlyrics: | la | la |\n", 91);
		exact("# T\n## V\n| C | ... | G |\nlyrics: | la | la |\n", 97);
		exact("# T\n## V\n| ... | C | G |\nlyrics: | la | la |\n", 97);
	});

	test("the limit is 2,000,000 characters and the chart's own length", () => {
		expect(limitFor("# T\n| C |\n")).toBe(MAX_WRITTEN + 10);
		expect(limitFor("x".repeat(1_000_000))).toBe(3_000_000);
	});

	test("the count stops just past its limit, inside one long occurrence too", () => {
		const parse = parseChart(stacked(1, 5000));
		const sheet = sheetOf("", parse, {}, { lines: [], losses: new Losses() }, parse);
		const count = workOf(occurrences(sheet), layout(sheet), 1000);
		// One bar costs at most a few units here: past 1,000 by one bar, not the section's 30,000.
		expect(count).toBeGreaterThan(1000);
		expect(count).toBeLessThan(1020);
	});
});
