import { describe, expect, test } from "bun:test";
import { exportMusicXml } from "@barmark/musicxml";
import { engraveChart, forVerovio } from "../src/engrave.js";
import { loadToolkit } from "./helpers/toolkit.js";

const HIDDEN = '<degree print-object="no"><degree-value>7</degree-value></degree>';
const SHOWN = "<degree><degree-value>9</degree-value></degree>";

describe("forVerovio", () => {
	test("drops a hidden degree and keeps a printed one", () => {
		expect(forVerovio(`<harmony>${HIDDEN}${SHOWN}${HIDDEN}</harmony>`)).toBe(
			`<harmony>${SHOWN}</harmony>`,
		);
	});

	test("leaves an opener with no closer as it is", () => {
		const xml = `<a>${HIDDEN}<degree print-object="no"><b/></a>`;
		expect(forVerovio(xml)).toBe('<a><degree print-object="no"><b/></a>');
	});

	test("takes linear time on many openers with no closer", () => {
		const xml = '<degree print-object="no">'.repeat(200_000);
		const start = performance.now();
		expect(forVerovio(xml)).toBe(xml);
		expect(performance.now() - start).toBeLessThan(500);
	});
});

/** A lyric row with no melody: the export gives it a one-line rhythm staff of slashes. */
const LYRIC_ROW =
	"# T\nkey: G, time: 3/4\n\n        | G          | C           |\nlyrics: | maz- / ing | grace / how |\n";
const AT_MIDDLE =
	"<unpitched><display-step>B</display-step><display-octave>4</display-octave></unpitched>";
const ON_LINE =
	"<unpitched><display-step>E</display-step><display-octave>4</display-octave></unpitched>";
const ledgers = (svg: string) => svg.match(/class="ledgerLines/g)?.length ?? 0;

describe("forVerovio: a rhythm staff's slash sits on its line", () => {
	test("the export writes a lyric row's slashes at the middle of a five-line staff", () => {
		// The rewrite below matches this text exactly: if the export changes it, this fails first.
		const exported = exportMusicXml(LYRIC_ROW);
		expect(exported.ok && exported.xml.split(AT_MIDDLE).length - 1).toBe(4);
	});

	test("moves each one to the line Verovio draws for a one-line staff", () => {
		const note = (at: string) => `<note>${at}<duration>2</duration></note>`;
		expect(forVerovio(note(AT_MIDDLE) + note(AT_MIDDLE))).toBe(note(ON_LINE) + note(ON_LINE));
	});

	test("leaves a pitched B4 and any other unpitched position alone", () => {
		const pitched = "<note><pitch><step>B</step><octave>4</octave></pitch></note>";
		const other =
			"<note><unpitched><display-step>C</display-step><display-octave>5</display-octave></unpitched></note>";
		expect(forVerovio(pitched + other)).toBe(pitched + other);
	});

	test("engraved, a lyric row has no ledger lines; read as exported, Verovio draws them", async () => {
		const vrv = await loadToolkit();
		const exported = exportMusicXml(LYRIC_ROW);
		if (!exported.ok) throw new Error("the lyric row did not export");
		// The fault this guards: Verovio puts a one-line staff's line where a treble staff has E4.
		expect(vrv.loadData(exported.xml)).toBeTruthy();
		expect(ledgers(vrv.renderToSVG(1))).toBeGreaterThan(0);
		const engraved = engraveChart(vrv, LYRIC_ROW, { width: 800 });
		if (!engraved.ok) throw new Error(engraved.reason);
		expect(ledgers(engraved.svg)).toBe(0);
	});
});

describe("forVerovio: a measure is numbered as the page numbers it", () => {
	test("a measure's number becomes its text, the bar's number on the page", () => {
		expect(forVerovio('<measure number="27" text="1"><note/></measure>')).toBe(
			'<measure number="1" text="1"><note/></measure>',
		);
	});

	test("a pickup keeps its implicit mark, and every measure of every part is renumbered", () => {
		const xml =
			'<part id="P1"><measure number="1" implicit="yes" text="0"/><measure number="2" text="1"/></part>' +
			'<part id="P2"><measure number="1" implicit="yes" text="0"/><measure number="2" text="1"/></part>';
		expect(forVerovio(xml)).toBe(
			'<part id="P1"><measure number="0" implicit="yes" text="0"/><measure number="1" text="1"/></part>' +
				'<part id="P2"><measure number="0" implicit="yes" text="0"/><measure number="1" text="1"/></part>',
		);
	});

	test("attributes are read in order: a value that looks like one is not taken for it", () => {
		// A text holding ` number="`, single quotes, text before number, and other attributes.
		expect(forVerovio('<measure text="x number=" number="5" width="90">')).toBe(
			'<measure text="x number=" number="x number=" width="90">',
		);
		expect(forVerovio("<measure number='9' text='3'>")).toBe("<measure number='3' text='3'>");
		expect(forVerovio('<measure non-controlling="no" number="9" text="3">')).toBe(
			'<measure non-controlling="no" number="3" text="3">',
		);
	});

	test("what is not a measure with a number in its text is left as it is", () => {
		for (const xml of [
			'<measure number="5"><note/></measure>',
			'<measure number="6" text=""/>',
			'<measure number="6" text="  "/>',
			'<measure foo-number="2" text="1">',
			"<measure>",
			'<measure-style number="1"><slash type="start"/></measure-style>',
			'<measure-numbering text="2">system</measure-numbering>',
			'<measure number="5" text=1>',
			'<measure number="5" stray text="1">',
		])
			expect(forVerovio(xml)).toBe(xml);
	});

	test("hostile input costs linear time and comes back as it went in", () => {
		const shapes = [
			// Openers that never close.
			'<measure number="1" text="'.repeat(50_000),
			// A closer inside every value: each tag ends at once, unread.
			'<measure number="1" text=">'.repeat(50_000),
			// One enormous tag of many pairs.
			`<measure ${'width="1" '.repeat(100_000)}>`,
		];
		const started = performance.now();
		for (const xml of shapes) expect(forVerovio(xml)).toBe(xml);
		// Linear work on three megabytes is a few milliseconds; a rescan per opener is minutes.
		expect(performance.now() - started).toBeLessThan(5_000);
	});

	// The numbers Verovio prints: one at the start of each system after the first, and none
	// where the system's first measure is numbered 0 or 1, which it never prints.
	const printed = (svg: string) =>
		[...svg.matchAll(/class="mNum[^"]*"[^>]*>[\s\S]*?<\/text>/g)].map((m) =>
			Number(
				m[0]
					.replace(/<[^>]+>/g, "")
					.replace(/^[^>]*>/, "")
					.trim(),
			),
		);
	// How many staves each drawn measure has.
	const staves = (svg: string) =>
		svg
			.split('class="measure"')
			.slice(1)
			.map((m) => (m.match(/class="staff"/g) ?? []).length);
	const engrave = async (chart: string[]) => {
		const engraved = engraveChart(await loadToolkit(), chart.join("\n"), { width: 375 });
		if (!engraved.ok) throw new Error(engraved.reason);
		return engraved;
	};

	test("a replayed section is numbered on from the count, as the grid numbers it", async () => {
		// A is bars 1 to 4, B 5 to 8, A again 9 to 12 (grammar A.7: a replay counts as its
		// section written again), and End is bars 13 and 14.
		const engraved = await engrave([
			"# Replay",
			"## A",
			"| C | F | G | C |",
			"## B",
			"| Am | Dm | G | G |",
			"## A",
			"## End",
			"| C | C |",
		]);
		// Two measures to a system, each system after the first numbered at its start.
		expect(printed(engraved.svg)).toEqual([3, 5, 7, 9, 11, 13]);
		expect(engraved.xml).toContain('<measure number="14" text="14"');
	});

	test("a repeat inside a repeated section is written out, each bar keeping its number", async () => {
		const engraved = await engrave(["# Nested", "## A x2", "|: C | F :|", "## End", "| G | G |"]);
		// A's two bars are written four times over, then End is bars 3 and 4.
		expect(engraved.xml).toContain('<measure number="8" text="2"');
		expect(engraved.xml).toContain('<measure number="10" text="4"');
		expect(Math.max(...printed(engraved.svg))).toBeLessThanOrEqual(4);
	});

	test("with several parts, every part keeps every measure where numbers repeat", async () => {
		// Verovio matches a later part's measure to the first part's by number, then prefers the
		// one at the same place; a part whose number differed there would lose its staff. A's
		// passes are written out (a repeat inside a repeated section), so 1 and 2 come four times.
		const engraved = await engrave([
			"# Two parts",
			"part: Gtr = Guitar",
			"part: Pno = Piano",
			"key: C",
			"## A x2",
			"Gtr |: C | F :|",
			"Pno |: C | Dm :|",
			"## End",
			"Gtr | G | C |",
			"Pno | G7 | C |",
		]);
		const numbers = (part: string) =>
			[
				...(engraved.xml.split(`<part id="${part}">`)[1]?.split("</part>")[0] ?? "").matchAll(
					/<measure [^>]*text="(\d+)"/g,
				),
			].map((m) => Number(m[1]));
		expect(numbers("P1")).toEqual([1, 2, 1, 2, 1, 2, 1, 2, 3, 4]);
		expect(numbers("P2")).toEqual(numbers("P1"));
		// Ten measures, the guitar's staff and the piano's in each: one, since a one-line part
		// named Piano and not declared is one staff (the owner's decision, 2026-12-02).
		expect(staves(engraved.svg)).toEqual(Array(10).fill(2));
	});
});
