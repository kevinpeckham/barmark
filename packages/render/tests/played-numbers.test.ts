import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseHTML } from "linkedom";
import { layoutChart, renderChart, renderChartUnwrapped } from "../src/index.js";
import type { BlockItem, CellModel, ChartModel, PlayedNumber } from "../src/types.js";

type Row = Extract<BlockItem, { kind: "row" }>;
const PLAYED = { barNumbers: "played" } as const;

const said = (passes: PlayedNumber[] | undefined) =>
	(passes ?? []).map((p) => `${p.approximate ? "~" : ""}${p.bar}`).join(" ");

/** Each row's played numbers (its first bar's, a pass each), a system's first row standing for it. */
const rowsOf = (m: ChartModel): Row[] =>
	m.blocks.flatMap((b) =>
		b.items.flatMap((i): Row[] => {
			if (i.kind === "row") return [i];
			if (i.kind !== "system") return [];
			const lead = i.rows.find((p) => p.row.kind === "row")?.row;
			return lead?.kind === "row" ? [lead] : [];
		}),
	);
const rows = (text: string) => rowsOf(layoutChart(text, PLAYED)).map((r) => said(r.playedNumbers));
/** Each bar's own played numbers, row by row. */
const bars = (text: string) =>
	rowsOf(layoutChart(text, PLAYED)).map((r) =>
		r.cells
			.filter((c): c is Extract<CellModel, { kind: "slots" }> => c.kind === "slots")
			.map((c) => said(c.playedNumbers)),
	);

const LEAD_SHEET = `key: G

## A
|: G | D |
|1 Em | C :|
|2 Em | D |
| Segno |
| Am | D7 |
| To Coda | G | D.S. al Coda |
| Coda |
| C | G |`;

describe("played numbers: each row's first bar, a number a pass (the model)", () => {
	test("a |: :| row, then a plain row", () => {
		// Play order: C F C F G.
		expect(rows("|: C | F :|\n| G |")).toEqual(["1 3", "5"]);
		expect(bars("|: C | F :|\n| G |")).toEqual([["1 3", "2 4"], ["5"]]);
	});
	test("x 3 and x 8", () => {
		expect(rows("| C | F | x3\n| G |")).toEqual(["1 3 5", "7"]);
		expect(rows("| C | x8\n| G |")).toEqual(["1 2 3 4 5 6 7 8", "9"]);
	});
	test("first and second endings", () => {
		// C F G | C F Am | D
		expect(rows("|: C | F |\n|1 G :|\n|2 Am |\n| D |")).toEqual(["1 4", "3", "6", "7"]);
	});
	test("a D.S. al Coda: the rows it returns to, a number each pass, and the coda after it", () => {
		// G D Em C G D Em D Am D7 G (D.S.) Am D7 (Coda) C G: the return is the
		// parser's second occurrence of ## A, and its rows are drawn once.
		expect(rows(LEAD_SHEET)).toEqual(["1 5", "3", "7", "", "9 12", "11", "", "14"]);
	});
	test("a D.C. al Fine: the bars after the Fine play once", () => {
		// C F G Am (D.C.) C F G (Fine)
		const chart = "| C | F |\n| G | Fine | Am |\n| D.C. al Fine |";
		expect(rows(chart)).toEqual(["1 5", "3 7", ""]);
		expect(bars(chart)).toEqual([["1 5", "2 6"], ["3 7", "4"], []]);
	});
	test("a vamp: its own row exact, every later number approximate, a replay included", () => {
		// D A (x ...) G D A
		const chart = "## Vamp x ...\n| D | A |\n## Next\n| G |\n## Vamp";
		expect(rows(chart)).toEqual(["1", "~3", "~4"]);
		expect(bars(chart)).toEqual([["1", "2"], ["~3"], ["~4", "~5"]]);
	});
	test("a vamp on a row: the rows after it approximate", () => {
		expect(rows("| C | D | x ...\n| G |\n| A | x2")).toEqual(["1", "~3", "~4 ~5"]);
	});
	test("a row played before a vamp and again after it: only the later pass is approximate", () => {
		// C D (x ...) G (D.C.) C D G
		const chart = "| C |\n| D | x ...\n| G | D.C. |";
		expect(rows(chart)).toEqual(["1 ~4", "2 ~5", "~3 ~6"]);
	});
	test("a replayed section whose section holds a repeat", () => {
		// C F C F G | C F C F G
		const chart = "## Verse\n|: C | F :|\n## Chorus\n| G |\n## Verse\n## Chorus";
		expect(rows(chart)).toEqual(["1 3", "5", "6 8", "10"]);
	});
	test("a pickup is 0, as written, and the bar after it 1", () => {
		const chart = "time: 4/4\n| [1/4] G | C | F |";
		expect(rows(chart)).toEqual(["0"]);
		expect(bars(chart)).toEqual([["0", "1", "2"]]);
	});
	test("a pickup, then a repeat", () => {
		// G(pickup) C F C F G
		expect(rows("time: 4/4\n| [1/4] G |\n|: C | F :|\n| G |")).toEqual(["0", "1 3", "5"]);
	});
	test("a chart of two parts with a repeat: the first part's row carries the number", () => {
		const chart =
			"part: Gtr = Guitar\npart: Bs = Bass\n## A\nGtr |: G | C :|\nBs |: {G1} | {C2} :|\n| D |";
		expect(rows(chart)).toEqual(["1 3", "5"]);
	});
	test("a row no pass plays has no number: a cut replay's last row, an ending a replay skips", () => {
		expect(rows("## A\n| C |\n| F |\n## B\n| G |\n## A ->")).toEqual(["1", "2", "3", "4", ""]);
		// After the D.S. every repeat plays once, taking its last ending: the replay never reaches |1.
		const skipped = "## A\n|: C |\n|1 D :|\n|2 E |\n## B\n| Segno | G | D.S. |\n## A";
		expect(rows(skipped)).toEqual(["1 3", "2", "4", "5 6", "7", "", "8"]);
	});
	test("a bar after a jump in its row: its own numbers, not an earlier bar's", () => {
		// A B (D.S.) A (To Coda) C: the coda bar plays once, at 4.
		const coda = "| Segno | A | To Coda | B | D.S. al Coda | Coda | C |";
		expect(rows(coda)).toEqual(["1 3"]);
		expect(bars(coda)).toEqual([["1 3", "2", "4"]]);
		expect(spoken(doc(coda))).toEqual(["bar 1 and bar 3", "bar 2", "bar 4"]);
		// A B (D.S.) A B C D: C and D play once each, at 5 and 6.
		const ds = "| Segno | A | B | D.S. | C | D |";
		expect(bars(ds)).toEqual([["1 3", "2 4", "5", "6"]]);
		expect(spoken(doc(ds))).toEqual(["bar 1 and bar 3", "bar 2 and bar 4", "bar 5", "bar 6"]);
	});
	test("a vamp inside a repeated section: only the first pass is exact", () => {
		expect(rows("## A x 2\n| C |\n| D | x ...\n| E |")).toEqual(["1 ~4", "2 ~5", "~3 ~6"]);
	});
	test("a heading with x 2", () => {
		expect(bars("## A x 2\n| C | F |\n## B\n| G |")).toEqual([["1 3", "2 4"], ["5"]]);
	});
	test("three endings", () => {
		// C D C E C F G
		expect(rows("|: C |\n|1 D :|\n|2 E :|\n|3 F |\n| G |")).toEqual(["1 3 5", "2", "4", "6", "7"]);
	});
	test("a replayed pickup: the replay numbers its pickup", () => {
		// G(pickup) C F, then the replay G C.
		const chart = "time: 4/4\n## A\n| [1/4] G | C |\n## B\n| F |\n## A";
		expect(bars(chart)).toEqual([["0", "1"], ["2"], ["3", "4"]]);
	});
	test("a tacet first part: its tacet row carries the system's numbers", () => {
		const chart = "part: Gtr = Guitar\npart: Pno = Piano\n## A\nPno |: C | F :|\n| G |";
		expect(rows(chart)).toEqual(["1 3", "5"]);
		expect(gutters(doc(chart))).toEqual(["1 · 3", "", "5"]);
	});
	test("a section a jump skips, played later by a replay: none where it is written", () => {
		// C D (D.S.) C (To Coda) F, then the replay of Skip: E. Skip is never played where it is written.
		const chart =
			"## A\n| Segno | C | To Coda |\n## B\n| D | D.S. al Coda |\n## Skip\n| E |\n## Coda\n| Coda | F |\n## Skip";
		expect(rows(chart)).toEqual(["1 3", "2", "", "4", "5"]);
		expect(gutters(doc(chart))).toEqual(["1 · 3", "2", "", "4", "5"]);
		expect(spoken(doc(chart))).toEqual(["bar 1 and bar 3", "bar 2", "bar", "bar 4", "bar 5"]);
	});
	test("written mode carries no played numbers", () => {
		const model = JSON.stringify(layoutChart("| C | x ...\n| G |"));
		expect(model).not.toContain("playedNumbers");
	});
});

const EXAMPLES = join(import.meta.dir, "../../../examples");
const examples = readdirSync(EXAMPLES)
	.filter((f) => f.endsWith(".chart.md"))
	.map((f) => [f, readFileSync(join(EXAMPLES, f), "utf8")] as const);

describe("played numbers in the examples", () => {
	test.each(examples)("%s: no diagnostic written mode does not have", (_, text) => {
		expect(layoutChart(text, PLAYED).diagnostics).toEqual(layoutChart(text).diagnostics);
		const list = (html: string) =>
			[...parseHTML(html).document.querySelectorAll(".bm-diagnostics li")].map(
				(li) => li.textContent,
			);
		expect(list(renderChartUnwrapped(text, { ...PLAYED, diagnostics: true }))).toEqual(
			list(renderChartUnwrapped(text, { diagnostics: true })),
		);
	});
	test("written mode never writes the played attribute, its gutter width or a played number", () => {
		for (const [, text] of examples)
			for (const barNumbers of [undefined, true, false]) {
				// The markup: the stylesheet names the played attribute for the wrapped lines' gutter.
				const html = renderChartUnwrapped(text, barNumbers === undefined ? {} : { barNumbers });
				expect(html).not.toContain('="played"');
				expect(html).not.toContain("--bm-played");
				const gutters = [
					...parseHTML(
						renderChartUnwrapped(text, barNumbers === undefined ? {} : { barNumbers }),
					).document.querySelectorAll(".bm-bar-number"),
				].map((g) => (g.lastChild?.nodeType === 3 ? g.lastChild.textContent : ""));
				for (const g of gutters) expect(g).toMatch(/^\d*$/);
			}
	});
});

const doc = (text: string, options = {}) =>
	parseHTML(`<body>${renderChartUnwrapped(text, { ...PLAYED, ...options })}</body>`).document;
/** The text after any part label in each gutter. */
const gutters = (d: Document) =>
	[...d.querySelectorAll(".bm-bar-number")].map((g) =>
		g.lastChild?.nodeType === 3 ? (g.lastChild.textContent ?? "") : "",
	);
/** What a screen reader hears for each bar, before the colon. */
const spoken = (d: Document) =>
	[...d.querySelectorAll('.bm-bar[part="bar"] > .bm-sr')].map((s) => s.textContent?.split(":")[0]);

describe("played numbers in the gutter", () => {
	test('barNumbers: "off" hides them as false does; an untyped falsy value as on main', () => {
		const hidden = renderChart("| C | F |", { barNumbers: false });
		expect(renderChart("| C | F |", { barNumbers: "off" })).toBe(hidden);
		for (const value of [0, ""])
			expect(renderChart("| C | F |", { barNumbers: value as never })).toBe(hidden);
		// None given, or null, is the default: written numbers.
		const shown = renderChart("| C | F |");
		for (const value of [undefined, null])
			expect(renderChart("| C | F |", { barNumbers: value as never })).toBe(shown);
	});
	test("the chart and the element say the mode", () => {
		const html = renderChart("| C |", PLAYED);
		expect(html).toStartWith('<barmark-chart bar-numbers="played">');
		expect(doc("| C |").querySelector(".bm-chart")?.getAttribute("data-bar-numbers")).toBe(
			"played",
		);
	});
	test("once, twice, three times: each pass's number, a middle dot between", () => {
		expect(gutters(doc("|: C | F :|\n| G |"))).toEqual(["1 · 3", "5"]);
		expect(gutters(doc("| C | F | x3\n| G |"))).toEqual(["1 · 3 · 5", "7"]);
	});
	test("four times or more: the first and the last, an ellipsis between", () => {
		expect(gutters(doc("| C | x4\n| G |"))).toEqual(["1 … 4", "5"]);
		expect(gutters(doc("| C | x8\n| G |"))).toEqual(["1 … 8", "9"]);
	});
	test("after a vamp, a tilde", () => {
		const chart = "## Vamp x ...\n| D | A |\n## Next\n| G |\n## Vamp";
		expect(gutters(doc(chart))).toEqual(["1", "~3", "~4"]);
		expect(gutters(doc("| C |\n| D | x ...\n| G | D.C. |"))).toEqual([
			"1 · ~4",
			"2 · ~5",
			"~3 · ~6",
		]);
	});
	test("no number on a row no pass plays, nor on a pickup's first pass", () => {
		expect(gutters(doc("## A\n| C |\n| F |\n## B\n| G |\n## A ->"))).toEqual([
			"1",
			"2",
			"3",
			"4",
			"",
		]);
		expect(gutters(doc("time: 4/4\n| [1/4] G |\n|: C | F :|\n| G |"))).toEqual(["", "1 · 3", "5"]);
	});
	test("a pickup row played again shows its later passes", () => {
		// Inside |: :|: G(pickup) C G C F.
		expect(gutters(doc("time: 4/4\n|: [1/4] G | C :|\n| F |"))).toEqual(["2", "4"]);
		// A D.C. returns to it: G C F D G C F D.
		expect(gutters(doc("time: 4/4\n| [1/4] G | C | F |\n| D | D.C. |"))).toEqual(["4", "3 · 7"]);
		// A replay of its section: G C F G C.
		expect(gutters(doc("time: 4/4\n## A\n| [1/4] G | C |\n## B\n| F |\n## A"))).toEqual([
			"",
			"2",
			"3",
		]);
	});
	test("the D.S. al Coda: the rows it returns to, and none on rows without bars", () => {
		expect(gutters(doc(LEAD_SHEET))).toEqual(["1 · 5", "3", "7", "", "9 · 12", "11", "", "14"]);
	});
	test("in a system, the first part's row carries the number", () => {
		const chart =
			"part: Gtr = Guitar\npart: Bs = Bass\n## A\nGtr |: G | C :|\nBs |: {G1} | {C2} :|\n| D |";
		expect(gutters(doc(chart))).toEqual(["1 · 3", "", "5"]);
	});
});

describe("played numbers aloud", () => {
	test("once, as written numbers are said", () => {
		expect(spoken(doc("| C | F |"))).toEqual(["bar 1", "bar 2"]);
	});
	test("each bar its own: twice, three times, four or more", () => {
		expect(spoken(doc("|: C | F | G | A :|"))).toEqual([
			"bar 1 and bar 5",
			"bar 2 and bar 6",
			"bar 3 and bar 7",
			"bar 4 and bar 8",
		]);
		expect(spoken(doc("| C | F | x3"))).toEqual(["bars 1, 3 and 5", "bars 2, 4 and 6"]);
		expect(spoken(doc("| C | x8"))).toEqual(["bars 1 to 8, 8 times"]);
	});
	test("after a vamp, about", () => {
		expect(spoken(doc("## Vamp x ...\n| D |\n## Next\n| G |"))).toEqual(["bar 1", "about bar 2"]);
		expect(spoken(doc("| C |\n| D | x ...\n| G | D.C. |"))).toEqual([
			"bar 1 and about bar 4",
			"bar 2 and about bar 5",
			"about bars 3 and 6",
		]);
		expect(spoken(doc("| C | x ...\n| D | x3\n| E | x4\n| F | x2"))).toEqual([
			"bar 1",
			"about bars 2, 3 and 4",
			"about bars 5 to 8, 4 times",
			"about bars 9 and 10",
		]);
	});
	test("a bar no pass plays says no number; a pickup is the pickup", () => {
		expect(spoken(doc("## A\n| C | F |\n## B\n| G |\n## A ->"))).toEqual([
			"bar 1",
			"bar 2",
			"bar 3",
			"bar 4",
			"bar",
		]);
		expect(spoken(doc("time: 4/4\n|: [1/4] G | C :|\n| F |"))).toEqual([
			"pickup, then bar 2, in 1/4",
			"bar 1 and bar 3",
			"bar 4",
		]);
	});
	test("a tacet bar says its played numbers", () => {
		const html = renderChartUnwrapped(
			"part: Gtr = Guitar\npart: Pno = Piano\n\n## Verse\nGtr |: G | C :|\n",
			PLAYED,
		);
		expect(html).toContain("bar 1 and bar 3: tacet");
		expect(html).toContain("bar 2 and bar 4: tacet");
	});
});

describe("played numbers with the other options", () => {
	const MORNING = examples.find(([f]) => f === "morning-song.chart.md")?.[1] ?? "";
	// Intro 1–4; the Verse's systems 5–8 and 9–12 (the piano's rows unnumbered); the Chorus 13–16, 17–20.
	const NUMBERS = ["1", "5", "", "9", "", "13 · 17"];
	test("the several-part example", () => {
		expect(gutters(doc(MORNING))).toEqual(NUMBERS);
	});
	test.each([
		["rehearsal letters", { rehearsalLetters: true }],
		["numerals", { numerals: "roman" }],
		["columns by row", { columns: "row" }],
		["no wrap", { wrap: false }],
		["guitar diagrams", { chordDiagrams: "guitar" }],
		["no melody", { melody: false }],
	] as const)("%s: the same numbers", (_, options) => {
		expect(gutters(doc(MORNING, options))).toEqual(NUMBERS);
	});
	test("show-part: the part's own rows, numbered in play order", () => {
		expect(gutters(doc(MORNING, { part: "Gtr" }))).toEqual(["1", "5", "9", "13 · 17"]);
	});
});
