/**
 * Vercel's findings 7 and 9: a section sung again with new words writes
 * one row per verse per line of the section, so `verses` verses each sung
 * in one bar of an `bars`-bar replay wrote verses × bars cells, and the
 * import took time and memory to match (2,000 by 2,000, a 1 MB file,
 * past 120 s). Past what a chart can sing again (`MOST_SUNG_AGAIN`, the
 * parser's work for one part) the replay's words are left out.
 */
import { expect, test } from "bun:test";
import { MOST_SUNG_AGAIN } from "../../src/import/write.js";
import { importMusicXml } from "../../src/index.js";

const TIME =
	"<attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>";
const heading = `<direction placement="above"><direction-type><words font-weight="bold">Verse</words></direction-type></direction>`;
const chord = "<harmony><root><root-step>C</root-step></root><kind>major</kind></harmony>";
const note = (lyrics: string) =>
	`<note><pitch><step>C</step><octave>4</octave></pitch><duration>8</duration><voice>1</voice>${lyrics}</note>`;
const lyric = (v: number) =>
	`<lyric number="${v}"><syllabic>single</syllabic><text>la</text></lyric>`;

/** A `bars`-bar section sung twice under one heading: verse 1, then `verses` verses, each in one bar. */
function replay(verses: number, bars: number): string {
	const again: string[][] = Array.from({ length: bars }, () => []);
	for (let v = 1; v <= verses; v++) again[(v - 1) % bars]?.push(lyric(v));
	const ms = [
		...Array.from({ length: bars }, (_, k) => (k === 0 ? heading : "") + chord + note(lyric(1))),
		...Array.from(
			{ length: bars },
			(_, k) => (k === 0 ? heading : "") + chord + note((again[k] ?? []).join("")),
		),
	];
	const body = ms
		.map((m, k) => `<measure number="${k + 1}">${k === 0 ? TIME : ""}${m}</measure>`)
		.join("");
	return `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Voice</part-name><score-instrument id="P1-I1"><instrument-name>Voice</instrument-name><instrument-sound>voice.vocals</instrument-sound></score-instrument></score-part></part-list><part id="P1">${body}</part></score-partwise>`;
}

const rows = (text: string) => text.split("\n").filter((l) => l.startsWith("lyrics"));
const LEFT_OUT = "a replay's words left out: its section sung again past 100,000 verse-bars";

test("the bound is the parser's work for one part", () => {
	expect(MOST_SUNG_AGAIN).toBe(100_000);
});

test("a small replay keeps its rows", () => {
	const r = importMusicXml(replay(3, 3));
	expect(rows(r.text)).toEqual([
		"lyrics 1: | la | -- | -- |",
		"lyrics 2: | -- | la | -- |",
		"lyrics 3: | -- | -- | la |",
	]);
	expect(r.diagnostics).toEqual([]);
});

test("a replay one verse past the bound is sung to the first words, with a warning", () => {
	// 251 verses over a 400-bar replay: 100,400 cells, at four bars a line 25,100 rows.
	const r = importMusicXml(replay(251, 400));
	expect(rows(r.text)).toEqual([]);
	expect(r.diagnostics).toEqual([
		{
			severity: "warning",
			message: `${LEFT_OUT} in measure 401`,
			measure: "401",
			measures: ["401"],
		},
	]);
});

test("a replay at the bound keeps its rows", () => {
	// 250 verses over a 400-bar replay: 100,000 cells.
	const r = importMusicXml(replay(250, 400));
	expect(rows(r.text).length).toBe(25_000);
	expect(r.diagnostics.map((d) => d.message)).not.toContain(expect.stringContaining(LEFT_OUT));
});
