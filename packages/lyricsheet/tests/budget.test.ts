/**
 * The work budget: what the sheet writes is counted before the body is
 * written, and a chart past it is refused, never written.
 */
import { describe, expect, test } from "bun:test";
import { MAX_WRITTEN } from "../src/export/budget.js";
import { exportWithin } from "../src/export/index.js";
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

	test("the count is exact: one bar of two chords in 4/4 charges nine", () => {
		// The occurrence one; the bar one, four beats and two chords; its written line one.
		const chart = "# T\n| C G |\n";
		expect(exportWithin(chart, {}, 9).ok).toBe(true);
		const r = exportWithin(chart, {}, 8);
		expect(r.ok ? null : [r.tooLarge, r.diagnostics[0]?.message.slice(0, 31)]).toEqual([
			true,
			"the sheet would write more than",
		]);
	});

	test("words, syllables, a mark, a heading and text around a line are charged with their lengths", () => {
		// Heading 1 + 5; bar 1 + 4 beats + 1 chord, word 1 + 4, mark 1 + 1, syllable 1 + 2; line 1 + text 1 + 4: 28.
		const chart = '# T\n## Verse\nNote\n| @A | "loud" C |\nlyrics: | la |\n';
		expect(exportWithin(chart, {}, 28).ok).toBe(true);
		expect(exportWithin(chart, {}, 27).ok).toBe(false);
	});

	test("a refusal keeps the chart's warnings after its own", () => {
		const r = exportLyricsheet(`${replayed(2000, 1000)}| C\n`);
		refused(r);
		if (!r.ok) expect(r.diagnostics[1]?.message).toBe("missing trailing |");
	});
});
