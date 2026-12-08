/** Import's round trips (spec 9): generator-form charts come back exactly, and every chart sounds the same by ear. */
import { describe, expect, test } from "bun:test";
import { parseChart, printChart } from "barmark";
import { AT_A_GLANCE } from "../../barmark/tests/chart/fixtures.js";
import { corpus } from "../../musicxml/tests/charts.js";
import { GENERATOR_FORM } from "./helpers/charts.js";
import { byEar, throughMidi } from "./helpers/voted.js";

describe("round trip", () => {
	test("generator-form charts come back exactly", () => {
		for (const [name, chart] of GENERATOR_FORM) {
			expect(printChart(chart), name).toBe(chart);
			expect(throughMidi(chart), name).toBe(chart);
		}
	});

	test("text lines in the file change nothing the import writes", () => {
		const bare = "## Verse\n| C | G |\n\n## Chorus\n| D |\n\n## Verse\n";
		const texts =
			"A slow one.\n## Verse\nsoftly\n| C | G |\nend\n\n## Chorus\n| D |\n\n## Verse\n@home\n";
		expect(throughMidi(texts)).toBe(throughMidi(bare));
	});

	// The import drops hidden characters before it looks for a karaoke header's `@`,
	// so a text line whose `@` follows one is a header to it too.
	test.each([
		["a zero-width space", "\u200b"],
		["a bidi embedding", "\u202a"],
		["a control character", "\u0001"],
	])("a text line whose @ follows %s is no karaoke header", (_name, hidden) => {
		expect(throughMidi(`${hidden}@home\n| C | G |\nfoot text\n`)).toBe(throughMidi("| C | G |\n"));
	});

	test("an escaped text line whose @ follows a byte order mark is no karaoke header: a UTF-8 reader drops the mark", () => {
		expect(throughMidi("\\\ufeff@home\n| C | G |\nfoot text\n")).toBe(throughMidi("| C | G |\n"));
	});

	test("every chart sounds the same on every beat", () => {
		const charts: [string, string][] = [["at a glance", AT_A_GLANCE], ...corpus()];
		const misses: string[] = [];
		let unnamed = 0;
		for (const [name, chart] of charts) {
			const ear = byEar(parseChart(chart), parseChart(throughMidi(chart)));
			misses.push(...ear.misses.slice(0, 3).map((m) => `${name}: ${m}`));
			unnamed += ear.unnamed;
		}
		console.log(`by ear: ${charts.length} charts, ${unnamed} beats written as ? and skipped`);
		expect(misses).toEqual([]);
	});
});
