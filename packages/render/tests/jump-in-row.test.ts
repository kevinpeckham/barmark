import { describe, expect, test } from "bun:test";
import { parseHTML } from "linkedom";
import { renderChartUnwrapped } from "../src/index.js";

// A pass can leave a row early (To Coda, D.S.) and a later pass go further:
// each cell still draws, and says, the bar written in it.
const doc = (text: string, options = {}) =>
	parseHTML(`<body>${renderChartUnwrapped(text, options)}</body>`).document;
/** What a screen reader hears for each bar: its number, then its chords. */
const spoken = (d: Document) =>
	[...d.querySelectorAll('.bm-bar[part="bar"] > .bm-sr')].map((s) => s.textContent?.trim());
/** The chords drawn in each bar. */
const drawn = (d: Document) =>
	[...d.querySelectorAll('.bm-bar[part="bar"]')].map((b) =>
		[...b.querySelectorAll(".bm-chord")].map((c) => c.textContent).join(" "),
	);
/** Each gutter's number, after any part label. */
const gutters = (d: Document) =>
	[...d.querySelectorAll(".bm-bar-number")].map((g) =>
		g.lastChild?.nodeType === 3 ? (g.lastChild.textContent ?? "") : "",
	);

describe("a bar after a jump in its row draws its own chord (written numbers)", () => {
	test("the coda bar after To Coda and D.S. al Coda on one row", () => {
		// Plays A B A C; C is written third.
		const d = doc("| Segno | A | To Coda | B | D.S. al Coda | Coda | C |");
		expect(drawn(d)).toEqual(["A", "B", "C"]);
		expect(spoken(d)).toEqual(["bar 1: A", "bar 2: B", "bar 3: C"]);
	});
	test("the bars after a D.S. in the middle of a row", () => {
		// Plays A B A B C D.
		const d = doc("| Segno | A | B | D.S. | C | D |");
		expect(drawn(d)).toEqual(["A", "B", "C", "D"]);
		expect(spoken(d)).toEqual(["bar 1: A", "bar 2: B", "bar 3: C", "bar 4: D"]);
	});
	test("% after the jump copies the bar written before it", () => {
		const d = doc("| Segno | A | To Coda | B | D.S. al Coda | Coda | % |");
		expect(drawn(d)).toEqual(["A", "B", "B"]);
	});
	test("a hold, a singing line and a lyric row after the jump: the bar's own", () => {
		const hold = doc("| Segno | Am | To Coda | D / | D.S. al Coda | Coda | / G |");
		expect(spoken(hold)).toEqual(["bar 1: A minor", "bar 2: D, hold", "bar 3: hold, G"]);
		// With and without a heading: the D.S. return is another occurrence of the heading's section.
		for (const heading of ["", "## A\n"]) {
			const sung = doc(
				`part: V = Voice, instrument: voice\n${heading}| Segno | {C4}:la | To Coda | {D4}:di | D.S. al Coda | Coda | {E4}:oh |`,
			);
			expect(
				[...sung.querySelectorAll(".bm-syllable")].map((s) => s.textContent),
				heading,
			).toEqual(["la", "di", "oh"]);
			const lyrics = doc(
				`${heading}| Segno | Am | To Coda | D | D.S. al Coda | Coda | G |\nlyrics: | one | two | three |`,
			);
			expect(spoken(lyrics), heading).toEqual([
				"bar 1: A minor, words “one”",
				"bar 2: D, words “two”",
				"bar 3: G, words “three”",
			]);
		}
	});
	test("a % no pass plays, on a line a pass does play: the sign, spoken as an unplayed bar", () => {
		// A B (D.S.) A (To Coda) D7: the % before the Coda is never played.
		const d = doc("| Segno | A | To Coda | B | D.S. al Coda |\n| % | Coda | D7 |");
		const bars = [...d.querySelectorAll('.bm-bar[part="bar"]')];
		expect(bars[2]?.querySelector(".bm-simile")?.textContent).toBe("%");
		expect(spoken(d)).toEqual(["bar 1: A", "bar 2: B", "bar 3:", "bar 4: D seven"]);
		// As on a line no pass plays, which main speaks the same way.
		const after = doc("## A\n| C | Fine |\n## B\n| D | D.C. al Fine |\n## C\n| E | % |");
		expect(spoken(after).at(-1)).toBe("bar:");
	});
	test("a section a jump skips, then cut and played again: each bar draws the bar written in it", () => {
		// C D (D.S.) C (To Coda) F, then Skip cut (E, G cut) and Skip again (E G). Skip is not played where it is written.
		// Each replay is numbered on down the page (barmark's grammar A.7): 6 and 7, then 8 and 9.
		const d = doc(
			"## A\n| Segno | C | To Coda |\n## B\n| D | D.S. al Coda |\n## Skip\n| E | G |\n## Coda\n| Coda | F |\n## Skip ->\n## Skip",
		);
		expect(spoken(d)).toEqual([
			"bar 1: C",
			"bar 2: D",
			"bar 3: E",
			"bar 4: G",
			"bar 5: F",
			"bar 6: E",
			"bar 7: G, cut on this pass",
			"bar 8: E",
			"bar 9: G",
		]);
	});
	test("a % no pass plays in a section a jump skips, then cut: the sign in both copies", () => {
		const d = doc(
			"## A\n| C | To Coda |\n## B\n| D | D.C. al Coda |\n## Skip\n| F | G | % |\n## Coda\n| Coda | A |\n## Skip ->",
		);
		expect([...d.querySelectorAll(".bm-simile")].map((e) => e.textContent)).toEqual(["%", "%"]);
	});
	test("a one-line system whose only line is dropped writes no bars", () => {
		// A part's fifth line is dropped (a part has at most four): the parser counts none for it, so E is 4 and F 5.
		const d = doc(
			"part: Pno = Piano\nPno.A | {C4} |\nPno.B | {C3} |\nPno.C | {C2} |\nPno.D | {C1} |\n| Segno | A | To Coda | B | D.S. al Coda |\nPno.E | {C4} | {D4} |\n| E | Coda | F |",
		);
		expect(spoken(d).slice(-2)).toEqual(["bar 4: E", "bar 5: F"]);
	});
	test("in a system, every part's row", () => {
		const d = doc(
			"part: Gtr = Guitar\npart: Bs = Bass\nGtr | Segno | A | To Coda | B | D.S. al Coda | Coda | C |\nBs | Segno | {A2} | To Coda | {B2} | D.S. al Coda | Coda | {C2} |",
		);
		expect(drawn(d).slice(0, 3)).toEqual(["A", "B", "C"]);
		expect(spoken(d).map((s) => s?.split(":")[0])).toEqual([
			"bar 1",
			"bar 2",
			"bar 3",
			"bar 1",
			"bar 2",
			"bar 3",
		]);
	});
	test("a system whose line writes a bar too many counts the bars its reference line writes", () => {
		// Bs writes three bars where Gtr writes two, so it is dropped: the system writes two (the parser
		// counts Gtr's), E is 3 and F, the bar the coda plays, 4.
		const text =
			"part: Gtr = Guitar\npart: Bs = Bass\nGtr | A | To Coda | B | D.C. al Coda |\nBs | {A1} | To Coda | {B1} | {D1} | D.C. al Coda |\nGtr | E | Coda | F |\nBs | {E1} | Coda | {F1} |";
		const d = doc(text);
		expect(gutters(d)).toEqual(["1", "3", ""]);
		expect(spoken(d).slice(2)).toEqual([
			"bar 3: E",
			"bar 4: F",
			"bar 3: note E one",
			"bar 4: note F one",
		]);
		const p = doc(text, { barNumbers: "played" });
		expect(
			spoken(p)
				.slice(2)
				.map((s) => s?.split(":")[0]),
		).toEqual(["bar", "bar 4", "bar", "bar 4"]);
	});
	test("a system of excluded lines, the first part's written second: the parser's numbers", () => {
		// The parser numbers by Gtr, the first part: its line writes two bars (Bs's three), so E is 5 and F 6.
		const d = doc(
			"part: Gtr = Guitar\npart: Bs = Bass\n| Segno | A | To Coda | B | D.S. al Coda |\nBs | {C2} :| {D2} | {E2} |\nGtr | C :| D |\n| E | Coda | F |",
		);
		expect(gutters(d)).toEqual(["1", "5"]);
		expect(drawn(d)).toEqual(["A", "B", "E", "F"]);
		expect(spoken(d)).toEqual(["bar 1: A", "bar 2: B", "bar 5: E", "bar 6: F"]);
	});
	test("a system of a dropped line, then the first part's excluded line: the parser's numbers", () => {
		// Pno.E is a fifth line, dropped; Pno.A's line, the parser's stream, writes two bars: E is 6 and F 7.
		const d = doc(
			"part: Pno = Piano\npart: Bs = Bass\n| Segno | A | To Coda | B | D.S. al Coda |\nPno.A | {C4} |\nPno.B | {C3} |\nPno.C | {C2} |\nPno.D | {C1} |\n---\nPno.E | {C4} | {D4} | {E4} |\nPno.A | {E2} :| {F2} |\n| E | Coda | F |",
		);
		expect(gutters(d).at(-1)).toBe("6");
		expect(drawn(d).slice(-2)).toEqual(["E", "F"]);
		expect(spoken(d).slice(-2)).toEqual(["bar 6: E", "bar 7: F"]);
	});
	test("a part's own view, its lines left out of a system: the parser's numbers", () => {
		// In Pno's view the first system's reference is still Gtr's line (bars 3
		// and 4), not Pno.RH's one bar, so E is 5 and F 6; main drew "6: F | F".
		const d = doc(
			"part: Gtr = Guitar\npart: Pno = Piano\n| Segno | A | To Coda | B | D.S. al Coda |\nGtr | C | D |\nPno.RH | G |\n| E | Coda | F |\nPno.RH | Am |\nPno.LH | {A2} |",
			{ part: "Pno" },
		);
		expect(gutters(d).slice(0, 2)).toEqual(["1", "5"]);
		expect(drawn(d).slice(0, 4)).toEqual(["A", "B", "E", "F"]);
		expect(spoken(d).slice(0, 4)).toEqual(["bar 1: A", "bar 2: B", "bar 5: E", "bar 6: F"]);
	});
	test("a bar no pass plays: the row and the bar keep its written number", () => {
		// A B (D.S.) A (To Coda) F: E is never played; written, it is bar 3 and F bar 4.
		const text = "| Segno | A | To Coda | B | D.S. al Coda |\n| E | Coda | F |";
		const d = doc(text);
		expect(gutters(d)).toEqual(["1", "3"]);
		expect(drawn(d)).toEqual(["A", "B", "E", "F"]);
		expect(spoken(d)).toEqual(["bar 1: A", "bar 2: B", "bar 3: E", "bar 4: F"]);
		// Played, E has no number: the row shows none.
		const p = doc(text, { barNumbers: "played" });
		expect(gutters(p)).toEqual(["1 · 3", ""]);
		expect(spoken(p).map((s) => s?.split(":")[0])).toEqual([
			"bar 1 and bar 3",
			"bar 2",
			"bar",
			"bar 4",
		]);
	});
});
