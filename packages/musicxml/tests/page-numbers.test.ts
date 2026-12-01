/**
 * Each measure's `text` is its bar's number on the page (grammar A.7): a
 * replayed section stands for its section written again, so its measures,
 * and every bar after it, go on from the count, as the bar grid numbers them.
 */
import { describe, expect, test } from "bun:test";
import { importMusicXml } from "../src/index.js";
import { measures, xmlOf } from "./helpers.js";
import { expected, play } from "./play.js";

const shown = (xml: string, part = "P1") =>
	measures(xml, part).map((m) => Number(/<measure [^>]*text="(\d+)"/.exec(m)?.[1]));

const upTo = (from: number, to: number) =>
	Array.from({ length: to - from + 1 }, (_, i) => from + i);

const SONG = [
	"## Verse",
	"| C | F | G | C |",
	"## Chorus",
	"| Am | F | C | G |",
	"## Verse",
	"## Outro",
	"| C | C |",
].join("\n");

describe("a measure's text is its number on the page", () => {
	test("a replayed section and the bars after it go on from the count", () => {
		expect(shown(xmlOf(SONG))).toEqual(upTo(1, 14));
	});

	test("the import reads the replay back as a replay", () => {
		const back = importMusicXml(xmlOf(SONG)).text;
		expect(back).toBe(
			"## Verse\n| C | F | G | C |\n\n## Chorus\n| Am | F | C | G |\n\n## Verse\n## Outro\n| C | % |\n",
		);
	});

	test("with a pickup, the replay's pickup is counted too", () => {
		const text = SONG.replace("| C | F | G | C |", "| [1/4] G | C | F | G |");
		const xml = xmlOf(`time: 4/4\n${text}`);
		expect(shown(xml)).toEqual(upTo(0, 13));
		// Only the chart's own pickup is one: the replay's is an ordinary measure.
		expect(xml.match(/implicit="yes"/g)?.length).toBe(1);
	});

	test("a replay of a section that repeats writes its passes out, each bar one number", () => {
		const text = "## A\n|: C | D :|\n## B\n| E |\n## A\n## C\n| F |";
		expect(shown(xmlOf(text))).toEqual([1, 2, 3, 4, 5, 4, 5, 6]);
		expect(play(xmlOf(text))).toEqual(expected(text));
	});

	test("a jump after a replay, the chart written out in play order", () => {
		const text = "## A\n| C | D | Fine |\n## B\n| E |\n## A\n## C\n| F | D.C. al Fine |";
		expect(shown(xmlOf(text))).toEqual([1, 2, 3, 4, 5, 6, 1, 2]);
		expect(play(xmlOf(text))).toEqual(expected(text));
	});

	test("a jump after a replay, the chart in written order", () => {
		const text = "## A\n| C | D |\n## B\n| Segno | E |\n## A\n## C\n| F | D.S. |";
		expect(shown(xmlOf(text))).toEqual([1, 2, 3, 4, 5, 6]);
		expect(play(xmlOf(text))).toEqual(expected(text));
	});

	test("every part's measure at one place has the same text", () => {
		const text = [
			"part: Gtr = Guitar",
			"part: Pno = Piano",
			"## A",
			"Gtr | C | F | G | C |",
			"Pno | C | Dm | G7 | C |",
			"## B",
			"Gtr | Am | F |",
			"## A",
			"## End",
			"| C | C |",
		].join("\n");
		const xml = xmlOf(text);
		expect(shown(xml, "P1")).toEqual(upTo(1, 12));
		expect(shown(xml, "P2")).toEqual(upTo(1, 12));
	});

	test("with no replay, the text is the written number", () => {
		expect(shown(xmlOf("## A x2\n| C | D |\n## B\n| E |"))).toEqual([1, 2, 3]);
	});
});
