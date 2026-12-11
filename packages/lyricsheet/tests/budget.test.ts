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
	expect(r.diagnostics[0]?.message).toStartWith(
		`the sheet would write more than ${MAX_WRITTEN.toLocaleString("en-US")} bars, beats, chords, words and syllables`,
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

	test("the count is exact: one bar of two chords in 4/4 charges 54", () => {
		// The occurrence 44 (its start, end and blank lines); the bar one and four beats, C and G 1 + 1 each; its written line one.
		const chart = "# T\n| C G |\n";
		expect(exportWithin(chart, {}, 54).ok).toBe(true);
		const r = exportWithin(chart, {}, 53);
		expect(r.ok ? null : [r.tooLarge, r.diagnostics[0]?.message.slice(0, 31)]).toEqual([
			true,
			"the sheet would write more than",
		]);
	});

	test("words, syllables, a mark, a heading and text around a line are charged with their lengths", () => {
		// Heading 44 + 5; bar 1 + 4 beats, C 1 + 1, word 1 + 4, mark 1 + 1, syllable 1 + 2; line 1 + text 1 + 4: 72.
		const chart = '# T\n## Verse\nNote\n| @A | "loud" C |\nlyrics: | la |\n';
		expect(exportWithin(chart, {}, 72).ok).toBe(true);
		expect(exportWithin(chart, {}, 71).ok).toBe(false);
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
		// The occurrence 44 + 1; three bars of 1 + 4 beats and C 1 + 1; each written line 1; "Note" 1 + 4 once.
		exact("# T\n## V\nNote\n| C |\n| C |\n| C |\n", 74);
		exact("# T\n## V\nNote\n| C | C | C |\n", 72);
	});

	test("a hymn of 64 one-bar lines and 30 stacked verses under a 2 KB note exports", () => {
		const verses = Array.from({ length: 30 }, (_, v) => `lyrics ${v + 1}: | la${v} |\n`).join("");
		const lines = Array.from({ length: 64 }, () => `| C |\n${verses}`).join("");
		const r = exportLyricsheet(`# Hymn\n## Verse\n${"n".repeat(2000)}\n${lines}`);
		expect(r.ok).toBe(true);
	});

	test("stacked verses are charged their own words", () => {
		// Each verse: the occurrence 44 + 1, the bar 1 + 4 and C 1 + 1, its syllable 1 + 2, its line 1.
		exact("# T\n## V\n| C |\nlyrics 1: | la |\nlyrics 2: | lo |\n", 112);
	});

	test("a change of key, time or tempo before a line is charged with the lines it writes", () => {
		// The occurrence 44 + 1; two bars of 1 + 4 and C 1 + 1, and their lines 1 each; before the second,
		// {comment: Key: D} and {key: D}: 1 + 17 and 1 + 8.
		exact("# T\n## V\n| C |\nkey: D\n| C |\n", 45 + 2 * 8 + 18 + 9);
	});

	test("a bar's cells are charged by the bar's own meter, as the grid writes them", () => {
		// `[2/4]` in 4/4 writes two cells: the bar 1 + 2, C 1 + 1, its line 1, the occurrence 44.
		exact("# T\n| [2/4] C |\n", 50);
	});

	test("a chord is charged with its name's length, a note set with its notes'", () => {
		// The occurrence 44; the bar 1 + 4 beats, Cmaj7 1 + 5; its line 1.
		exact("# T\n| Cmaj7 |\n", 56);
		// {C3 E3 G3}: 1 and 3 for each note.
		exact("# T\n| {C3 E3 G3} |\n", 60);
	});

	test("a long chart may write four times its own length: the limit is the larger", () => {
		expect(limitFor("# T\n| C |\n")).toBe(MAX_WRITTEN);
		expect(limitFor("x".repeat(1_000_000))).toBe(4_000_000);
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
