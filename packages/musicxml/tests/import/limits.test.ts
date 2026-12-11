/** Numbers in an untrusted file that once sized the import's work or output: each is read at what it can mean. */
import { describe, expect, test } from "bun:test";
import { MAX_LINES } from "barmark";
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
	test("more is left out, with a loss, for any size", () => {
		for (const fifths of ["13", "26", "27", "-13", "-15", "1000000000", "-1000000000"])
			expect(keyed(fifths)).toEqual({ text: "| C |\n", messages: [LEFT] });
	});
	test("an alto sax part written in Gb major (Bbb at concert pitch)", () => {
		expect(
			keyed("-6", "<transpose><diatonic>-5</diatonic><chromatic>-9</chromatic></transpose>"),
		).toEqual({ text: "| Eb |\n", messages: [LEFT] });
	});
	test("a key change to one names its measure; the key before stays", () => {
		const r = importMusicXml(
			xml`${measure(1, attributes("<divisions>1</divisions><key><fifths>1</fifths></key>") + C + SLASH)}${measure(2, attributes("<key><fifths>13</fifths></key>") + C + SLASH)}`,
		);
		expect(r.text).toBe("key: G\n| C | % |\n");
		expect(r.diagnostics.map((d) => d.message)).toEqual([
			"keys whose tonic a chart can't write left out in measure 2",
		]);
	});
});
