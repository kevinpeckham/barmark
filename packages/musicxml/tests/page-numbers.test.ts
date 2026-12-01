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

	// The walk compares written numbers, never page numbers: after a replay the two differ.
	test("a repeat inside a repeat after a replay is written out in play order", () => {
		const text = "## A\n| C | F |\n## B\n| G |\n## A\n## N\n|: C | D | x2\n| E :|\n## Z\n| C |";
		expect(shown(xmlOf(text))).toEqual([1, 2, 3, 4, 5, 6, 7, 6, 7, 8, 6, 7, 6, 7, 8, 9]);
		expect(play(xmlOf(text))).toEqual(expected(text));
	});

	test("a replay holding a Fine, after an earlier replay, is written out in play order", () => {
		const text =
			"## A\n| C | F |\n## B\n| G |\n## A\n## N\n| D | Fine | E |\n## P\n| Segno | F |\n## N\n## Q\n| G | D.S. al Fine |";
		expect(shown(xmlOf(text))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 8, 9]);
		expect(play(xmlOf(text))).toEqual(expected(text));
	});

	test("a replay holding a To Coda, after an earlier replay, is written out in play order", () => {
		const text =
			"## A\n| C | F |\n## B\n| G |\n## A\n## N\n| D | To Coda | E |\n## P\n| Segno | F |\n## N\n## Q\n| G | D.S. al Coda |\n## Coda\n| Coda | A |";
		expect(shown(xmlOf(text))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 8, 9, 12]);
		expect(play(xmlOf(text))).toEqual(expected(text));
	});

	test("a bar no pass plays takes its heading's shift", () => {
		const text =
			"## A\n| C | D |\n## B\n| E | To Coda |\n## A\n## C\n| F | D.C. al Coda |\n## Dead\n| G | A |\n## Coda\n| Coda | G |";
		expect(shown(xmlOf(text))).toEqual(upTo(1, 9));
	});

	test("a section's passes written out after a replay keep its heading's shift", () => {
		const text = "## A\n| C | F |\n## B\n| G |\n## A\n## End x2\n|: G | G :|\n## Z\n| C |";
		expect(shown(xmlOf(text))).toEqual([1, 2, 3, 4, 5, 6, 7, 6, 7, 6, 7, 6, 7, 8]);
		expect(play(xmlOf(text))).toEqual(expected(text));
	});

	test("a section's passes are written out under its own shift, not the next heading's", () => {
		// The passes are written out when the next heading closes the section: a replay, with a shift of its own.
		const text = "## A\n| C | F |\n## B\n| G |\n## A\n## End x2\n|: G | G :|\n## A\n## Z\n| C |";
		expect(shown(xmlOf(text))).toEqual([1, 2, 3, 4, 5, 6, 7, 6, 7, 6, 7, 6, 7, 8, 9, 10]);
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
