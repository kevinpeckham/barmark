/**
 * Vercel's findings 7 and 9: every verse a system or a replay sings gets
 * a row with a cell in each of its bars, so `verses` verses each sung in
 * one bar of a `bars`-bar replay (or a `bars`-bar ending, one system
 * however long) wrote verses × bars cells, and the import took time and
 * memory to match (2,000 by 2,000 in a 1 MB file, past 120 s). The rows
 * now hold at most `lyricCellsFor(streams)` cells in all, what barmark
 * reads back, and the verses past it are left out with a warning.
 */
import { describe, expect, test } from "bun:test";
import { MAX_EXPANDED_BARS, parseChart } from "barmark";
import { workFor } from "../../../barmark/src/chart/expand.js";
import { importBounded } from "../../src/import/index.js";
import { lyricCellsFor } from "../../src/import/write.js";
import { exportMusicXml, importMusicXml } from "../../src/index.js";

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
	message: `a replay's verses past ${most} lyric cells left out, not sung in measure ${measure}`,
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

const sign = (name: string, sound: string) =>
	`<direction placement="above"><direction-type><${name}/></direction-type><sound ${sound}/></direction>`;
const words = (t: string) =>
	`<direction placement="above"><direction-type><words font-weight="bold">${t}</words></direction-type></direction>`;

/**
 * The replay played again: after it a bar with a D.C. (`dc`); a segno on
 * the section, a To Coda at the replay's end, a D.S. and a coda (`ds`); or
 * a repeat played three times around both (`repeat`).
 */
function playedAgain(verses: number, bars: number, how: How): string {
	const again = spread(verses, bars);
	const first = Array.from({ length: bars }, (_, k) => firstBar(k, how));
	const second = Array.from({ length: bars }, (_, k) =>
		againBar(k, bars, how, (again[k] ?? []).join("")),
	);
	return score([...first, ...second, ...tailOf(how)], false);
}

type How = "dc" | "ds" | "repeat";

/** Bar `k` of the section, verse 1: a repeat opens on it, or the segno is on it. */
function firstBar(k: number, how: How): string {
	if (k > 0) return chord + note(lyric(1));
	const open =
		how === "repeat" ? '<barline location="left"><repeat direction="forward"/></barline>' : "";
	const segno = how === "ds" ? sign("segno", 'segno="s1"') : "";
	return open + heading + segno + chord + note(lyric(1));
}

/** Bar `k` of the replay: the To Coda, or the repeat's close, on its last. */
function againBar(k: number, bars: number, how: How, sung: string): string {
	const m = (k === 0 ? heading : "") + chord + note(sung);
	if (k < bars - 1) return m;
	if (how === "ds") return `${m}<sound tocoda="c1"/>`;
	if (how === "repeat")
		return `${m}<barline location="right"><repeat direction="backward" times="3"/></barline>`;
	return m;
}

/** What follows: a bar with the D.C., or a D.S. and the coda. */
function tailOf(how: How): string[] {
	if (how === "dc") return [`${words("Out")}${chord}${note("")}<sound dacapo="yes"/>`];
	if (how === "ds")
		return [
			`${words("Out")}${chord}${note("")}<sound dalsegno="s1"/>`,
			`${words("Coda")}${sign("coda", 'coda="c1"')}${chord}${note("")}`,
		];
	return [];
}

const SYSTEM = (most: string, measure: string) => ({
	severity: "warning" as const,
	message: `verses past ${most} lyric cells left out, not sung in ${`measure ${measure}`}`,
	measure,
	measures: [measure],
});
const WRITTEN_OUT = {
	severity: "warning" as const,
	message:
		"repeats, endings or jumps barmark can't hold as written; bars written out in played order",
};

// The parser charges a bar played again a unit for each verse it sings there, the singer's
// notes included; the import charges the same, from the file's play order, so the bound below
// is exact for these shapes but for the four units a bar the bound keeps for bars and passes.
// A singer with chords and a melody is two streams (30,000 cells); with a guitar, three (19,998).
// A replay of B bars and V verses plays once: V × B, and the section's notes B, 30,000 at 74 × 400.
for (const [name, guitar, bars, verses, shown] of [
	["a singer", false, 400, 74, "30,000"],
	["a singer and a guitar", true, 198, 100, "19,998"],
] as const) {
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

// Through a D.C. the replay plays twice and the section's notes once more: 800 V + 400, 30,000 at 37.
test("a replay played again by a D.C.: 37 verses read back, 38 and more leave verses out", () => {
	expect(importMusicXml(playedAgain(37, 400, "dc")).diagnostics).toEqual([]);
	for (const verses of [38, 40, 60, 75])
		expect(importMusicXml(playedAgain(verses, 400, "dc")).diagnostics).toEqual([
			REPLAY("30,000", "401"),
		]);
});

// Through a D.S. al Coda the second section is not a replay (the segno marks the first): its
// systems' rows, played twice, are charged each play after the first.
test("rows played again by a D.S. al Coda: at the bound read back, one verse more leaves verses out", () => {
	expect(importMusicXml(playedAgain(7497, 8, "ds")).diagnostics).toEqual([]);
	expect(importMusicXml(playedAgain(7498, 8, "ds")).diagnostics).toEqual([SYSTEM("30,000", "13")]);
});

// A repeat around the section and its replay is written out in played order: three replays.
test("a replay inside a repeat played three times: at the bound read back, one verse more leaves verses out", () => {
	expect(importMusicXml(playedAgain(99, 100, "repeat")).diagnostics).toEqual([WRITTEN_OUT]);
	expect(importMusicXml(playedAgain(100, 100, "repeat")).diagnostics).toEqual([
		WRITTEN_OUT,
		REPLAY("30,000", "101"),
	]);
});

test("a long ending keeps the lowest verses that fit, and leaves the rest out", () => {
	// 400 verses over a 200-bar ending ask for 80,000 cells; 30,000 hold the notes' verse over the 202 bars and verses 2 to 149.
	const r = importMusicXml(ending(400, 200));
	const written = rows(r.text);
	expect(written.length).toBe(148);
	expect(written[0]?.startsWith("lyrics 2:")).toBe(true);
	expect(written.at(-1)?.startsWith("lyrics 149:")).toBe(true);
	expect(r.diagnostics.map((d) => d.message)).toContain(
		"verses past 30,000 lyric cells left out, not sung in measure 2",
	);
});

const WRITTEN_TWICE =
	"# Song 263\n## C\n| Dm7 | Bb | C G | E7 |\nlyrics: | la la | la la | la la | la la |\n|: Dm7 | G7 | Fine | % |\nplay it 0\n|1 % | F | C :|\nlyrics: | la la | la la | la la |\nplay it 1\n|2 Bb | Am | E7 | Am |\n### note 2\n## A\n|: E7 | Am / / G | Am | C G | D.C. al Fine :|\n| E7 | Am / / G | Am |\n|: % | C G | Am / / G |\n| Am | D/F# | C G | Dm7 :|\nplay it 3\nplay it 4\nplay it 5\n## B\n| N.C. | D/F# |\n### note 6\nplay it 7\nplay it 8\n|: N.C. | % | N.C. |\nplay it 9\n| % | Bb | x2\nplay it 10\nplay it 11\nplay it 12\n| C G | D/F# | C :|\nlyrics: | la la | la la | la la |\n| G7 |\nplay it 13\nplay it 14\n## C\n|: % | F |\n| Bb :|\n### note 15\n## Verse x2\nplay it 16\nplay it 17\n|: Am / / G | Am | Am / / G |\n|1 G7 | N.C. | Bb :|\n|2 Am |\nlyrics: | la la |\nplay it 18\n### note 19\n| Am / / G | N.C. | Am |\n### note 20\nplay it 21\nplay it 22\n## B x3\n| Am | G7 | N.C. |\nplay it 23\nplay it 24\n|: C |\n| Bb | G7 | C :|\n";

describe("a chart written out in played order, under a bound of a few cells", () => {
	// A generated chart (seed 263) whose D.C. inside a repeat the import writes out in played
	// order, so measures 1 and 8 are written twice. `importBounded` sets the bound: the real one
	// is thousands of cells. Keyed by measure, the rows kept at one writing were read as left
	// out at the other ("importer bug: measure 1 sings 1 0 la, not nothing"), and the warning
	// named a measure once for each writing.
	const xml = (() => {
		const r = exportMusicXml(WRITTEN_TWICE);
		if (!r.ok) throw new Error("export failed");
		return r.xml;
	})();
	const WRITTEN_OUT_HERE = {
		severity: "warning" as const,
		message:
			"repeats, endings or jumps barmark can't hold as written; bars written out in played order",
	};
	test("7 cells: the rows kept are sung, with no importer bug", () => {
		expect(importBounded(xml, {}, 7).diagnostics).toEqual([
			WRITTEN_OUT_HERE,
			{
				severity: "warning",
				message: "verses past 7 lyric cells left out, not sung in 2 measures: 8, 1",
				measure: "8",
				measures: ["8", "1"],
			},
		]);
	});
	test("no cells: each measure named once", () => {
		expect(importBounded(xml, {}, 0).diagnostics).toEqual([
			WRITTEN_OUT_HERE,
			{
				severity: "warning",
				message: "verses past 0 lyric cells left out, not sung in 2 measures: 1, 8",
				measure: "1",
				measures: ["1", "8"],
			},
		]);
	});
});

const word = (v: number, text: string) =>
	`<lyric number="${v}"><syllabic>single</syllabic><text>${text}</text></lyric>`;

/**
 * Finding 62's shape: a two-bar section whose second bar sings verses 2
 * to `verses + 1`, then `replays` sections of the same name whose first
 * bar sings its own verse-1 word (or the same, with `same`) and whose
 * second sings nothing (or the section's verses again).
 */
function heavyRoot(verses: number, replays: number, same = false): string {
	const many = Array.from({ length: verses }, (_, k) => lyric(k + 2)).join("");
	const ms = [heading + chord + note(lyric(1)), chord + note(many)];
	for (let r = 0; r < replays; r++)
		ms.push(heading + chord + note(word(1, same ? "la" : `w${r}`)), chord + note(same ? many : ""));
	return score(ms, false);
}

/** How many members of Sets and Maps an import iterates: a loop over a root's verses once per replay shows here. */
function membersRead(run: () => unknown): number {
	let read = 0;
	const undo = [Set.prototype, Map.prototype].map((proto) => {
		const p = proto as unknown as {
			forEach: (...a: unknown[]) => void;
			[Symbol.iterator]: () => unknown;
			size: number;
		};
		const { forEach } = p;
		const iterate = p[Symbol.iterator];
		p[Symbol.iterator] = function (this: { size: number }) {
			read += this.size;
			return iterate.call(this);
		};
		p.forEach = function (this: { size: number }, ...args: unknown[]) {
			read += this.size;
			return forEach.apply(this, args);
		};
		return () => {
			p[Symbol.iterator] = iterate;
			p.forEach = forEach;
		};
	});
	try {
		run();
	} finally {
		for (const u of undo) u();
	}
	return read;
}

describe("replays of a root that takes the budget (finding 62)", () => {
	test("each replay with other words keeps its own row: the root is cut to make room", () => {
		// A bound of 100: ten replays reserve their verse-1 row, two cells each (20); the root's
		// notes take 2, and its verses 2 a verse: verses 2 to 40 fit. Before, the root took the
		// budget and each replay fell back to the root's rows, which cost far more.
		const r = importBounded(heavyRoot(60, 10), {}, 100);
		const written = rows(r.text);
		expect(written.filter((l) => l.startsWith("lyrics:"))).toEqual(
			Array.from({ length: 10 }, (_, k) => `lyrics: | w${k} | -- |`),
		);
		const root = written.filter((l) => !l.startsWith("lyrics:"));
		expect([root.length, root.at(-1)?.slice(0, 10)]).toEqual([39, "lyrics 40:"]);
		expect(r.diagnostics).toEqual([SYSTEM("100", "1")]);
	});

	test("replays with the root's words are paid for by the root, before it is written", () => {
		// Two replays sing the root's rows again: barmark charges each of its two bars twice for
		// each verse (4 a verse), the notes too: verses 2 to 25 fit a bound of 100 (before, 2 to 50).
		const r = importBounded(heavyRoot(60, 2, true), {}, 100);
		const written = rows(r.text);
		expect([written.length, written.at(-1)?.slice(0, 10)]).toEqual([24, "lyrics 25:"]);
		expect(r.diagnostics).toEqual([SYSTEM("100", "1")]);
	});

	test("a root's verses are read once, however many replays follow it", () => {
		const read = (replays: number) =>
			membersRead(() => importBounded(heavyRoot(2000, replays), {}, 100));
		// 500 more replays read about 220 members each (their chords, through barmark's own reading),
		// 110,000 now; reading the root's 2,000 verses once per replay read a million more.
		expect(read(1000) - read(500)).toBeLessThan(300_000);
	});

	test("a root's words are made into a key once, however many replays are compared with it", () => {
		// Each replay sings the root's first word and nothing in its second bar, so the comparison
		// reaches the root's second bar and its 4,000 verses: without the kept key that bar's words
		// were written out again for every replay (about 48,000 characters each).
		// A replay's own keys take about 2,000 characters, whatever the root holds.
		const quiet = (replays: number) => {
			const many = Array.from({ length: 4000 }, (_, k) => lyric(k + 2)).join("");
			const ms = [heading + chord + note(lyric(1)), chord + note(many)];
			for (let r = 0; r < replays; r++) ms.push(heading + chord + note(lyric(1)), chord + note(""));
			return score(ms, false);
		};
		const written = (replays: number) => {
			const { stringify } = JSON;
			let chars = 0;
			JSON.stringify = ((...args: Parameters<typeof stringify>) => {
				const text = stringify(...args);
				chars += text?.length ?? 0;
				return text;
			}) as typeof stringify;
			try {
				importMusicXml(quiet(replays));
			} finally {
				JSON.stringify = stringify;
			}
			return chars;
		};
		expect(written(400) - written(200)).toBeLessThan(200 * 5_000);
	});
});
