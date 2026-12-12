/** Numbers in an untrusted file that once sized the import's work or output: each is read at what it can mean. */
import { describe, expect, test } from "bun:test";
import { MAX_LINES, parseChart } from "barmark";
import { growth, TIMING_TIMEOUT } from "../../../../test-support/growth.js";
import { readHarmony } from "../../src/import/chords.js";
import { parseXml } from "../../src/import/tree.js";
import { importMusicXml } from "../../src/index.js";
import { attributes, measure, measuresOf, note, read, xml } from "./helpers.js";

const CONCERT = { chromatic: 0, octave: 0, diatonic: null };
const harmonyNode = (inner: string) => {
	const node = parseXml(`<harmony>${inner}</harmony>`);
	if (!node) throw new Error("bad xml");
	return node;
};
const root = (alter: string) =>
	`<root><root-step>C</root-step><root-alter>${alter}</root-alter></root>`;
const bass = (alter: string) =>
	`<bass><bass-step>E</bass-step><bass-alter>${alter}</bass-alter></bass>`;
const degree = (alter: string) =>
	`<degree><degree-value>9</degree-value><degree-alter>${alter}</degree-alter><degree-type>add</degree-type></degree>`;
const HUGE = "100000000";

describe("an alteration no name can carry", () => {
	test("a root's is read as a chord barmark can't read, with no name built", () => {
		expect(readHarmony(harmonyNode(`${root(HUGE)}<kind>major</kind>`), CONCERT)).toEqual({
			slot: "?",
			original: null,
		});
		expect(
			readHarmony(harmonyNode(`${root(`-${HUGE}`)}<kind text="7">dominant</kind>`), CONCERT),
		).toEqual({ slot: "?", original: "7" });
		expect(readHarmony(harmonyNode(`${root("1e400")}<kind>major</kind>`), CONCERT).slot).toBe("?");
	});
	test("a bass's likewise", () => {
		expect(
			readHarmony(harmonyNode(`${root("0")}<kind>major</kind>${bass(HUGE)}`), CONCERT),
		).toEqual({ slot: "?", original: null });
	});
	test("a degree's: no named chord fits", () => {
		expect(
			readHarmony(harmonyNode(`${root("0")}<kind>major</kind>${degree(HUGE)}`), CONCERT),
		).toEqual({ slot: "?", original: "C" });
	});
	test("up to three sharps or flats, rounded, read as before", () => {
		const slot = (alter: string) =>
			readHarmony(harmonyNode(`${root(alter)}<kind>major</kind>`), CONCERT);
		expect(slot("1.4")).toEqual({ slot: "C#", original: null });
		expect(slot("-0")).toEqual({ slot: "C", original: null });
		expect(slot("-1")).toEqual({ slot: "Cb", original: null });
		expect(slot("2")).toEqual({ slot: "?", original: "C##" });
		expect(slot("-3")).toEqual({ slot: "?", original: "Cbbb" });
	});
	test("a transposition with a huge diatonic step builds no long name", () => {
		const chord = readHarmony(harmonyNode(`${root("0")}<kind>major</kind>`), {
			chromatic: 2,
			octave: 0,
			diatonic: 10_000_000,
		});
		expect(chord.slot).toBe("?");
		expect((chord.original ?? "").length).toBeLessThan(10);
	});
	test("a whole import stays the size of its file", () => {
		const body = (inner: string) =>
			xml`${measure(1, attributes("<divisions>1</divisions>") + inner + note("C", 4, 4))}`;
		for (const inner of [
			`<harmony>${root(HUGE)}<kind>major</kind></harmony>`,
			`<harmony>${root("0")}<kind>major</kind>${bass(HUGE)}</harmony>`,
			`<harmony>${root("0")}<kind>major</kind>${degree(HUGE)}</harmony>`,
			`<attributes><key><fifths>${HUGE}</fifths></key></attributes><harmony>${root("0")}<kind>major</kind></harmony>`,
			`<attributes><transpose><diatonic>${HUGE}</diatonic><chromatic>2</chromatic></transpose></attributes><harmony>${root("0")}<kind>major</kind></harmony>`,
		]) {
			const r = importMusicXml(body(inner));
			expect(r.text.length).toBeLessThan(400);
			expect(r.diagnostics.every((d) => d.severity === "warning")).toBe(true);
		}
	});
});

describe("a staff number of any size", () => {
	const staffNote = (step: string, staff: number, voice: number, words = "") =>
		`<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>4</duration><voice>${voice}</voice><type>whole</type><staff>${staff}</staff>${words}</note>`;
	const back = "<backup><duration>4</duration></backup>";
	const chord = (step: string) =>
		`<harmony><root><root-step>${step}</root-step></root><kind>major</kind></harmony>`;
	const sung = (text: string) => `<lyric number="1"><text>${text}</text></lyric>`;
	/** Two measures: staff `a` sings, staff `b` plays, and `a` has a second voice; `declared` staves. */
	const file = (a: number, b: number, declared = "") =>
		xml`${measure(1, attributes(`<divisions>1</divisions>${declared}`) + chord("C") + staffNote("C", a, 1, sung("la")) + back + staffNote("E", b, 5) + back + staffNote("G", a, 2))}${measure(2, chord("F") + staffNote("D", a, 1, sung("lo")) + back + staffNote("A", b, 5) + back + staffNote("B", a, 2))}`;

	test("makes no line for each staff it skips", () => {
		for (const text of [file(1, 1_000_000), file(1, 2, "<staves>1000000</staves>")])
			for (const m of measuresOf(text)) expect(m.lines.length).toBeLessThanOrEqual(MAX_LINES + 1);
	});
	test("imports as main did: the line that sings, past the lines barmark keeps", () => {
		for (const text of [file(1, 6), file(1, 1_000_000), file(1, 2, "<staves>1000000</staves>")]) {
			const r = importMusicXml(text);
			expect(r.text).toBe(
				"part: T = Test\nT     | C       | F       |\nT.Mel | {C4}:la | {D4}:lo |\n",
			);
			expect(r.diagnostics.map((d) => d.message)).toEqual([
				"more than four lines with the harmony; only the line that sings kept",
			]);
		}
	});
});

describe("three sharps or flats, and four", () => {
	const SLASH =
		"<note><pitch><step>B</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><notehead>slash</notehead></note>";
	const chart = (harmony: string) =>
		importMusicXml(
			xml`${measure(1, attributes("<divisions>1</divisions>") + `<harmony>${harmony}</harmony>` + SLASH)}`,
		).text;
	test("on a root", () => {
		expect(chart(`${root("3")}<kind>major</kind>`)).toBe('| "C###" ? |\n');
		expect(chart(`${root("-3")}<kind>major</kind>`)).toBe('| "Cbbb" ? |\n');
		expect(chart(`${root("4")}<kind>major</kind>`)).toBe("| ? |\n");
		expect(chart(`${root("-4")}<kind>major</kind>`)).toBe("| ? |\n");
	});
	test("on a bass", () => {
		expect(chart(`${root("0")}<kind>major</kind>${bass("3")}`)).toBe('| "C/E###" ? |\n');
		expect(chart(`${root("0")}<kind>major</kind>${bass("4")}`)).toBe("| ? |\n");
	});
});

describe("an ending's numbers", () => {
	const ended = (numbers: string) =>
		xml`${measure(1, attributes("<divisions>1</divisions>") + `<harmony>${root("0")}<kind>major</kind></harmony>` + note("C", 4, 4) + `<barline location="right"><ending number="${numbers}" type="start"/></barline>`)}`;
	const PAST = "ending numbers past 999 left out in measure 1";
	const numbersOf = (text: string) => read(text).score?.parts[0]?.measures[0]?.ending?.numbers;
	const messages = (text: string) => importMusicXml(text).diagnostics.map((d) => d.message);

	test("stop at 999, the most a chart's ending can number, and say so", () => {
		const range = ended("1-1000000");
		expect(numbersOf(range)).toEqual(Array.from({ length: 999 }, (_, i) => i + 1));
		expect(messages(range)).toContain(PAST);
		expect(numbersOf(ended("2, 1000, 3"))).toEqual([2, 3]);
		expect(messages(ended("2, 1000, 3"))).toContain(PAST);
	});
	test("are each read once", () => {
		expect(numbersOf(ended("1-999, 1-999, 1-999"))).toHaveLength(999);
		expect(numbersOf(ended("3, 1-3"))).toEqual([3, 1, 2]);
	});
	test("as before up to 999", () => {
		expect(numbersOf(ended("1, 2"))).toEqual([1, 2]);
		expect(numbersOf(ended("1-3"))).toEqual([1, 2, 3]);
		expect(numbersOf(ended("998-999"))).toEqual([998, 999]);
		expect(messages(ended("1-999")).some((m) => m.includes("ending numbers"))).toBe(false);
	});
});

describe("named verses", () => {
	/** One note singing `count` verses, each named, not numbered. */
	const named = (count: number) => {
		let lyrics = "";
		for (let i = 0; i < count; i++) lyrics += `<lyric name="v${i}"><text>a</text></lyric>`;
		return xml`${measure(1, attributes("<divisions>1</divisions>") + note("C", 4, 4, lyrics))}`;
	};

	test("take the next free numbers, around the whole numbers already taken", () => {
		const lyrics = (inner: string) =>
			measuresOf(
				xml`${measure(1, attributes("<divisions>1</divisions>") + note("C", 4, 4, inner))}`,
			)[0]?.lines[0]?.[0]?.lyrics.map((l) => l.verse);
		const by = (key: string, attr = "name") => `<lyric ${attr}="${key}"><text>a</text></lyric>`;
		expect(lyrics(by("2", "number") + by("a") + by("b") + by("3", "number") + by("c"))).toEqual([
			2, 1, 3, 3, 4,
		]);
	});
	test(
		"take time in proportion to their count",
		() => {
			const [small, large] = [named(1500), named(15_000)];
			expect(
				growth(
					() => read(small),
					() => read(large),
					{ balance: 10, under: 25 },
				),
			).toBeLessThan(25);
		},
		TIMING_TIMEOUT,
	);
});

describe("a note a chart can't write", () => {
	const pitch = (step: string, alter: string, octave: string) =>
		`<note><pitch><step>${step}</step>${alter === "" ? "" : `<alter>${alter}</alter>`}<octave>${octave}</octave></pitch><duration>4</duration><voice>1</voice></note>`;
	const D4 = pitch("D", "", "4");
	const notes = (first: string) => {
		const r = importMusicXml(
			xml`${measure(1, attributes("<divisions>1</divisions>") + first)}${measure(2, D4)}`,
			{ part: "P1" },
		);
		return { text: r.text, messages: r.diagnostics.map((d) => d.message) };
	};
	const OUT = "notes outside the octaves a chart writes (0 to 8) left out in measure 1";

	test("up to three sharps or flats, spelled as written; past that, by its sound", () => {
		expect(notes(pitch("C", "3", "4"))).toEqual({ text: "| {C###4} | {D4} |\n", messages: [] });
		expect(notes(pitch("C", "-3", "4"))).toEqual({ text: "| {Cbbb4} | {D4} |\n", messages: [] });
		expect(notes(pitch("C", "4", "4"))).toEqual({ text: "| {E4} | {D4} |\n", messages: [] });
		expect(notes(pitch("C", "-4", "4"))).toEqual({ text: "| {G#3} | {D4} |\n", messages: [] });
	});
	test("outside octaves 0 to 8 is left out, with a loss", () => {
		for (const first of [
			pitch("C", "", "9"),
			pitch("C", "", "-1"),
			pitch("C", "60", "4"),
			pitch("C", "-60", "4"),
			pitch("C", "100000000", "4"),
		])
			expect(notes(first)).toEqual({ text: "| -- | {D4} |\n", messages: [OUT] });
	});
	test("in a rhythm, a rest where it was", () => {
		const half = (step: string, octave: string) =>
			`<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>2</duration><voice>1</voice></note>`;
		expect(notes(half("C", "9") + half("D", "4"))).toEqual({
			text: "| -- {D4} | {D4} |\n",
			messages: [OUT],
		});
	});
	test("in a sung line under chords, a rest where it was: the note before does not ring on", () => {
		const sung = (step: string, octave: string, word: string) =>
			`<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>2</duration><voice>1</voice><lyric><text>${word}</text></lyric></note>`;
		const r = importMusicXml(
			xml`${measure(1, `${attributes("<divisions>1</divisions>")}<harmony>${root("0")}<kind>major</kind></harmony>${sung("D", "4", "di")}${sung("C", "9", "la")}`)}${measure(2, sung("E", "4", "da"))}`,
		);
		// The word on the note left out has no note to start on: it is reported with the other lyric losses.
		expect(r.diagnostics.map((d) => d.message)).toEqual([
			"lyrics in Test left out (on a rest or a tied note, where no syllable starts) in measure 1",
			OUT,
		]);
		expect(r.text).toBe(
			"part: T = Test\nT     | C          | /       |\nT.Mel | {D4}:di -- | {E4}:da |\n",
		);
	});
	test("in a part of chords and slashes, the bar as the chords alone, no rest added", () => {
		const SLASH2 =
			"<note><pitch><step>B</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><notehead>slash</notehead></note>";
		const C9 =
			"<note><pitch><step>C</step><octave>9</octave></pitch><duration>2</duration><voice>1</voice></note>";
		const r = importMusicXml(
			xml`${measure(1, attributes("<divisions>1</divisions>") + `<harmony>${root("0")}<kind>major</kind></harmony>` + SLASH2 + C9)}`,
		);
		expect(r.text).toBe("| C |\n");
		expect(r.diagnostics.map((d) => d.message)).toEqual([
			"notes read as a melody and left out in measure 1",
		]);
	});
	test("alone in a chord, the others kept", () => {
		const chord = `${pitch("C", "", "4")}${pitch("E", "", "9").replace("<pitch>", "<chord/><pitch>")}`;
		expect(notes(chord)).toEqual({ text: "| {C4} | {D4} |\n", messages: [OUT] });
	});
	test("octave 8 and 0 as before", () => {
		expect(notes(pitch("B", "1", "8")).text).toBe("| {B#8} | {D4} |\n");
		expect(notes(pitch("C", "-1", "0")).text).toBe("| {Cb0} | {D4} |\n");
	});
});

describe("a key whose tonic a chart can't write", () => {
	const SLASH =
		"<note><pitch><step>B</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><notehead>slash</notehead></note>";
	const C = `<harmony>${root("0")}<kind>major</kind></harmony>`;
	const keyed = (key: string, transpose = "") => {
		const r = importMusicXml(
			xml`${measure(1, attributes(`<divisions>1</divisions><key><fifths>${key}</fifths></key>${transpose}`) + C + SLASH)}`,
		);
		return { text: r.text, messages: r.diagnostics.map((d) => d.message) };
	};
	const LEFT = "keys whose tonic a chart can't write left out in measure 1";

	test("one sharp or flat on the tonic, as before", () => {
		for (const [fifths, tonic] of [
			["8", "G#"],
			["9", "D#"],
			["10", "A#"],
			["11", "E#"],
			["12", "B#"],
			["-8", "Fb"],
		])
			expect(keyed(fifths as string)).toEqual({ text: `key: ${tonic}\n| C |\n`, messages: [] });
	});
	// One past is respelled as the key twelve fifths away (respell-key.test.ts); a key still past after that is left out.
	test("more than twelve fifths past is left out, with a loss, for any size", () => {
		for (const fifths of ["25", "26", "27", "-21", "-25", "1000000000", "-1000000000"])
			expect(keyed(fifths)).toEqual({ text: "| C |\n", messages: [LEFT] });
	});
	test("the writable range moves with the mode: major -8 to 12, minor -11 to 9", () => {
		expect(keyed("-8").text).toBe("key: Fb\n| C |\n");
		// Bbb major, respelled as A major. Its C (Bbb's raised second) is A major's minor third,
		// inside its harmonic chromatic scale (b2 to #4), so it keeps its name rather than B#.
		expect(keyed("-9")).toEqual({ text: "key: A\n| C |\n", messages: [] });
		expect(keyed("-21")).toEqual({ text: "| C |\n", messages: [LEFT] });
		const minor = (fifths: string) => keyed(`${fifths}</fifths><mode>minor</mode><fifths>`);
		expect(minor("9").text).toBe("key: B#m\n| C |\n");
		// F## minor, respelled as G minor: its C is G minor's fourth, so C, not Dbb.
		expect(minor("10")).toEqual({ text: "key: Gm\n| C |\n", messages: [] });
		expect(minor("22")).toEqual({ text: "| C |\n", messages: [LEFT] });
		expect(minor("-11").text).toBe("key: Fbm\n| C |\n");
		// Bbb minor, respelled as A minor: C is its own third.
		expect(minor("-12")).toEqual({ text: "key: Am\n| C |\n", messages: [] });
		expect(minor("-24")).toEqual({ text: "| C |\n", messages: [LEFT] });
	});
	test("an alto sax part written in Gb major (Bbb at concert pitch), respelled as A major", () => {
		// Its written C, Gb major's raised fourth, sounds Eb in Bbb major: in A major, the same raised fourth is D#.
		expect(
			keyed("-6", "<transpose><diatonic>-5</diatonic><chromatic>-9</chromatic></transpose>"),
		).toEqual({ text: "key: A\n| D# |\n", messages: [] });
	});
	test("no loss where an earlier part's key is the one the chart writes", () => {
		const part = (id: string, attrs: string) =>
			`<part id="${id}"><measure number="1"><attributes><divisions>1</divisions>${attrs}</attributes>${C}${SLASH}</measure></part>`;
		const two = (first: string, second: string) =>
			`<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part><score-part id="P2"><part-name>Alto Sax</part-name></score-part></part-list>${part("P1", first)}${part("P2", second)}</score-partwise>`;
		// An alto sax written with 18 flats sounds 21 flats: past one sharp or flat even respelled.
		const ALTO =
			"<key><fifths>-18</fifths></key><transpose><diatonic>-5</diatonic><chromatic>-9</chromatic></transpose>";
		const behind = importMusicXml(two("<key><fifths>3</fifths></key>", ALTO));
		expect(behind.text.startsWith("part: P = Piano\npart: AS = Alto Sax\nkey: A\n")).toBe(true);
		expect(behind.diagnostics.map((d) => d.message)).toEqual([]);
		// The alto's key would be the chart's, but the alto is not imported: nothing the reader asked for is lost.
		const other = importMusicXml(two(ALTO, ""), { part: "P2" });
		expect(other.diagnostics.map((d) => d.message)).toEqual([]);
		const first = importMusicXml(two(ALTO, "<key><fifths>3</fifths></key>"));
		expect(first.text.includes("key: A\n")).toBe(true);
		expect(first.diagnostics.map((d) => d.message)).toEqual([LEFT]);
	});
	test("a key change to one names its measure; the key before stays", () => {
		const r = importMusicXml(
			xml`${measure(1, attributes("<divisions>1</divisions><key><fifths>1</fifths></key>") + C + SLASH)}${measure(2, attributes("<key><fifths>26</fifths></key>") + C + SLASH)}`,
		);
		expect(r.text).toBe("key: G\n| C | % |\n");
		expect(r.diagnostics.map((d) => d.message)).toEqual([
			"keys whose tonic a chart can't write left out in measure 2",
		]);
	});
});

describe("a text line in a score of parts", () => {
	const H = `<harmony>${root("0")}<kind>major</kind></harmony>`;
	const SLASH =
		"<note><pitch><step>B</step><octave>4</octave></pitch><duration>4</duration><notehead>slash</notehead></note>";
	/** Guitar (Gtr) with the words below its staff, and Voice (Vox). */
	const score = (words: string) =>
		`<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name><part-abbreviation>Gtr</part-abbreviation></score-part><score-part id="P2"><part-name>Voice</part-name><part-abbreviation>Vox</part-abbreviation></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions></attributes><direction placement="below"><direction-type><words>${words}</words></direction-type></direction>${H}${SLASH}</measure></part><part id="P2"><measure number="1"><attributes><divisions>1</divisions></attributes>${H}${SLASH}</measure></part></score-partwise>`;
	const HEADER = "part: Gtr = Guitar\npart: Vox = Voice\n";
	const line = (words: string) => {
		const r = importMusicXml(score(words));
		expect(r.diagnostics).toEqual([]);
		expect(parseChart(r.text).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
		expect(r.text.startsWith(HEADER)).toBe(true);
		return r.text.slice(HEADER.length).split("\n")[0];
	};

	test("led by a part's label and a bar line, escaped", () => {
		expect(line("Gtr | hello")).toBe("\\Gtr | hello");
		expect(line("Vox|x")).toBe("\\Vox|x");
	});
	test("led by a part's line name, escaped", () => {
		expect(line("Gtr.Mel | x")).toBe("\\Gtr.Mel | x");
	});
	test("led by a label in another case, escaped", () => {
		expect(line("gTR | x")).toBe("\\gTR | x");
	});
	test("led by a word that is no part's label, as written", () => {
		expect(line("Bass | x")).toBe("Bass | x");
		expect(line("Gtrs | x")).toBe("Gtrs | x");
	});
	test("that reads as a part, escaped", () => {
		expect(line("part: X = Y")).toBe("\\part: X = Y");
		expect(line("part: Y")).toBe("\\part: Y");
		expect(line("part: Gtr = Z")).toBe("\\part: Gtr = Z");
		expect(line("part:")).toBe("\\part:");
	});
});

test("a row of 700 endings each numbered 1-999 is written once each, with no importer bug", () => {
	// Their highest number was found by spreading 699,300 numbers into `Math.max`: a stack overflow.
	const harmony = "<harmony><root><root-step>C</root-step></root><kind>major</kind></harmony>";
	const whole =
		"<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note>";
	const endings = Array.from(
		{ length: 700 },
		(_, i) =>
			`<barline location="left"><ending number="1-999" type="start"/></barline>${harmony}${whole}<barline location="right"><ending number="1-999" type="stop"/>${i < 699 ? '<repeat direction="backward"/>' : ""}</barline>`,
	);
	const first = `${attributes("<divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time>")}<barline location="left"><repeat direction="forward"/></barline>${harmony}${whole}`;
	const body = [first, ...endings].map((m, k) => measure(k + 1, m)).join("");
	const r = importMusicXml(
		`<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>A</part-name></score-part></part-list><part id="P1">${body}</part></score-partwise>`,
	);
	// As at 500 endings, before the stack overflowed: too long to play, so written once each.
	expect(r.diagnostics.map((d) => d.message)).toEqual([
		"notes read as a melody and left out in 701 measures: 1, 2, 3, …",
		"play order runs past 2804 bars; bars written once each, in written order",
	]);
});

test("a syllable of 700,000 elided parts imports with no importer bug", () => {
	// Its parts were pushed with a spread of 700,001 arguments: a stack overflow.
	const text = `${"a".repeat(700_000)}a`;
	const r = importMusicXml(
		`<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Voice</part-name></score-part></part-list><part id="P1">${measure(1, `${attributes("<divisions>1</divisions>")}${note("C", 4, 4, `<voice>1</voice><lyric number="1"><text>${text}</text></lyric>`)}`)}</part></score-partwise>`,
	);
	expect(r.diagnostics).toEqual([]);
});
