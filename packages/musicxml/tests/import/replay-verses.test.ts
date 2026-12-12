/**
 * Vercel's findings 7 and 9: every verse a system or a replay sings gets
 * a row with a cell in each of its bars, so `verses` verses each sung in
 * one bar of a `bars`-bar replay (or a `bars`-bar ending, one system
 * however long) wrote verses × bars cells, and the import took time and
 * memory to match (2,000 by 2,000 in a 1 MB file, past 120 s). The rows
 * now hold at most `lyricCellsFor(streams)` cells in all, what barmark
 * reads back, and the verses past it are left out with a warning.
 */
import { expect, test } from "bun:test";
import { MAX_EXPANDED_BARS, parseChart } from "barmark";
import { workFor } from "../../../barmark/src/chart/expand.js";
import { lyricCellsFor } from "../../src/import/write.js";
import { importMusicXml } from "../../src/index.js";

const TIME =
	"<attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>";
const heading = `<direction placement="above"><direction-type><words font-weight="bold">Verse</words></direction-type></direction>`;
const chord = "<harmony><root><root-step>C</root-step></root><kind>major</kind></harmony>";
const note = (lyrics: string) =>
	`<note><pitch><step>C</step><octave>4</octave></pitch><duration>8</duration><voice>1</voice>${lyrics}</note>`;
const slash =
	"<note><pitch><step>B</step><octave>4</octave></pitch><duration>8</duration><voice>1</voice><notehead>slash</notehead></note>";
const lyric = (v: number) =>
	`<lyric number="${v}"><syllabic>single</syllabic><text>la</text></lyric>`;

/** A voice (and, with `guitar`, a guitar part of chords) over `ms`, the voice's measures. */
function score(ms: string[], guitar: boolean): string {
	const part = (id: string, inner: (m: string, k: number) => string) =>
		`<part id="${id}">${ms.map((m, k) => `<measure number="${k + 1}">${k === 0 ? TIME : ""}${inner(m, k)}</measure>`).join("")}</part>`;
	const list = `<score-part id="P1"><part-name>Voice</part-name><score-instrument id="P1-I1"><instrument-name>Voice</instrument-name><instrument-sound>voice.vocals</instrument-sound></score-instrument></score-part>${guitar ? '<score-part id="P2"><part-name>Guitar</part-name></score-part>' : ""}`;
	const gtr = guitar
		? part("P2", (m) =>
				m.includes("<barline") ? m.replace(/<note>.*<\/note>/, slash) : chord + slash,
			)
		: "";
	return `<?xml version="1.0"?><score-partwise version="4.0"><part-list>${list}</part-list>${part("P1", (m) => m)}${gtr}</score-partwise>`;
}

/** Verse `v` of `verses` in bar `(v - 1) % bars`. */
function spread(verses: number, bars: number): string[][] {
	const out: string[][] = Array.from({ length: bars }, () => []);
	for (let v = 1; v <= verses; v++) out[(v - 1) % bars]?.push(lyric(v));
	return out;
}

/** A `bars`-bar section sung twice under one heading: verse 1, then `verses` verses, each in one bar. */
function replay(verses: number, bars: number, guitar = false): string {
	const again = spread(verses, bars);
	return score(
		[
			...Array.from({ length: bars }, (_, k) => (k === 0 ? heading : "") + chord + note(lyric(1))),
			...Array.from(
				{ length: bars },
				(_, k) => (k === 0 ? heading : "") + chord + note((again[k] ?? []).join("")),
			),
		],
		guitar,
	);
}

/** One bar, then a first ending of `bars` bars singing `verses` verses, each in one bar, then a second. */
function ending(verses: number, bars: number): string {
	const sung = spread(verses, bars);
	const ms = [
		`<barline location="left"><repeat direction="forward"/></barline>${chord}${note(lyric(1))}`,
	];
	for (let k = 0; k < bars; k++)
		ms.push(
			(k === 0 ? `<barline location="left"><ending number="1" type="start"/></barline>` : "") +
				chord +
				note((sung[k] ?? []).join("")) +
				(k === bars - 1
					? `<barline location="right"><ending number="1" type="stop"/><repeat direction="backward"/></barline>`
					: ""),
		);
	ms.push(
		`<barline location="left"><ending number="2" type="start"/></barline>${chord}${note(lyric(1))}<barline location="right"><ending number="2" type="discontinue"/></barline>`,
	);
	return score(ms, false);
}

const rows = (text: string) => text.split("\n").filter((l) => l.startsWith("lyrics"));
const REPLAY = (most: string, measure: string) => ({
	severity: "warning" as const,
	message: `a replay's verses past ${most} lyric cells left out: with none, it sings its section's first words in measure ${measure}`,
	measure,
	measures: [measure],
});

test("the bound is what the parser leaves a stream for verses: six units of each bar's ten", () => {
	for (let streams = 1; streams <= 40; streams++) {
		const bars = Math.max(1, Math.floor(MAX_EXPANDED_BARS / streams));
		expect(lyricCellsFor(streams)).toBe(workFor(streams) - 4 * bars);
	}
	expect([1, 2, 3].map(lyricCellsFor)).toEqual([60_000, 30_000, 19_998]);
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

// A singer with chords and a melody is two streams (30,000 cells); with a guitar, three (19,998).
for (const [name, guitar, bars, most, shown] of [
	["a singer", false, 400, 30_000, "30,000"],
	["a singer and a guitar", true, 198, 19_998, "19,998"],
] as const) {
	const verses = most / bars;
	test(`${name}: a replay at the bound reads back with no diagnostics`, () => {
		const r = importMusicXml(replay(verses, bars, guitar));
		expect(r.diagnostics).toEqual([]);
		expect(rows(r.text).length).toBe(verses * Math.ceil(bars / 4));
		expect(parseChart(r.text).diagnostics).toEqual([]);
	});
	test(`${name}: one verse past the bound, the last verse is left out, with a warning`, () => {
		const r = importMusicXml(replay(verses + 1, bars, guitar));
		const written = rows(r.text);
		expect(written.length).toBe(verses * Math.ceil(bars / 4));
		expect(written.some((l) => l.startsWith(`lyrics ${verses + 1}:`))).toBe(false);
		expect(r.diagnostics).toEqual([REPLAY(shown, String(bars + 1))]);
	});
}

test("a long ending keeps the lowest verses that fit, and leaves the rest out", () => {
	// 400 verses over a 200-bar ending ask for 80,000 cells; 30,000 fit: verses 2 to 151 (verse 1 is on the notes).
	const r = importMusicXml(ending(400, 200));
	const written = rows(r.text);
	expect(written.length).toBe(150);
	expect(written[0]?.startsWith("lyrics 2:")).toBe(true);
	expect(written.at(-1)?.startsWith("lyrics 151:")).toBe(true);
	expect(r.diagnostics.map((d) => d.message)).toContain(
		"verses past 30,000 lyric cells left out, not sung in measure 2",
	);
});
