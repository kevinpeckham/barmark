/** Numbers in an untrusted file that once sized the import's work or output: each is read at what it can mean. */
import { describe, expect, test } from "bun:test";
import { readHarmony } from "../../src/import/chords.js";
import { parseXml } from "../../src/import/tree.js";
import { importMusicXml } from "../../src/index.js";
import { attributes, measure, measuresOf, note, xml } from "./helpers.js";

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
	test("a note's pitch is spelled by its sound", () => {
		const [m] = measuresOf(
			xml`${measure(1, attributes("<divisions>1</divisions>") + note("C", 4, 4, "", 99_999_997))}`,
		);
		expect(m?.lines[0]?.[0]?.pitches).toEqual([{ name: "C#", octave: 8_333_337, root: false }]);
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
