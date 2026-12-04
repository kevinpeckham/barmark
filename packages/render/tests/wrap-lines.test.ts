import { describe, expect, test } from "bun:test";
import { parseHTML } from "linkedom";
import { type RenderOptions, renderChartUnwrapped } from "../src/index.js";
import { MORNING_SONG } from "./morning-song.js";

// A wrapped line shows its first bar's number, and in a system every part's
// label (styles.ts, SYSTEM_WRAP_CSS). The markup only gains what the
// stylesheet reads: on a plain row its cells, widest cell and allowance (as a
// system has), on each of its cells its index, on each bar the number it is
// spoken by (`--bm-b`, a CSS string), and on a system's part row its label
// (`--bm-lb`). Nothing is added with `wrap: false`.

const doc = (text: string, options: RenderOptions = {}) =>
	parseHTML(`<html><body>${renderChartUnwrapped(text, options)}</body></html>`).document;

const styleOf = (el: Element | null | undefined) => el?.getAttribute("style") ?? null;
const cellsOf = (row: Element | null | undefined) => [
	...(row?.querySelectorAll(":scope>.bm-bar") ?? []),
];

describe("a plain row's wrap attributes", () => {
	test("the row carries its cells, widest cell and allowance; each cell its index and number", () => {
		const row = doc("| C | F | G | Am7(b5)/G D7(b9)/F# |").querySelector(".bm-grid>.bm-row");
		const style = styleOf(row) ?? "";
		expect(style).toMatch(/^--bm-c:4;--bm-w:[\d.]+;--bm-g:5$/);
		expect(Number(style.match(/--bm-w:([\d.]+)/)?.[1])).toBeGreaterThan(8);
		expect(cellsOf(row).map(styleOf)).toEqual([
			'--bm-i:0;--bm-b:"1"',
			'--bm-i:1;--bm-b:"2"',
			'--bm-i:2;--bm-b:"3"',
			'--bm-i:3;--bm-b:"4"',
		]);
	});

	test("each bar's number is the one it is spoken by, page-numbered, not its index", () => {
		const html = doc("## A\n| C | D |\n| E | F | Segno | G | % | D.S. |");
		const row = html.querySelectorAll(".bm-grid>.bm-row")[1];
		const cells = cellsOf(row);
		expect(cells.map(styleOf)).toEqual([
			'--bm-i:0;--bm-b:"3"',
			'--bm-i:1;--bm-b:"4"',
			// A cell between bars shows the number of the bar after it; at the row's end, none.
			'--bm-i:2;--bm-b:"5"',
			'--bm-i:3;--bm-b:"5"',
			'--bm-i:4;--bm-b:"6"',
			"--bm-i:5",
		]);
		for (const cell of cells.filter(
			(c) => c.classList.contains("bm-bar") && !c.matches(".bm-direction"),
		))
			expect(cell.querySelector(".bm-sr")?.textContent).toContain(
				`bar ${styleOf(cell)?.match(/"(\d+)"/)?.[1]}`,
			);
	});

	test("a pickup shows no number, as its gutter shows none", () => {
		const rows = doc("time: 4/4\n| [1/4] G | C |\n| D | G |").querySelectorAll(".bm-grid>.bm-row");
		expect(cellsOf(rows[0]).map(styleOf)).toEqual(["--bm-i:0", '--bm-i:1;--bm-b:"1"']);
	});

	test("with played numbers each bar carries its own played numbers, as the gutter writes them", () => {
		const row = doc("## A x3\n| C | F | G | Am |", { barNumbers: "played" }).querySelector(
			".bm-grid>.bm-row",
		);
		expect(cellsOf(row).map(styleOf)).toEqual([
			'--bm-i:0;--bm-b:"1 · 5 · 9"',
			'--bm-i:1;--bm-b:"2 · 6 · 10"',
			'--bm-i:2;--bm-b:"3 · 7 · 11"',
			'--bm-i:3;--bm-b:"4 · 8 · 12"',
		]);
		expect(row?.querySelector(".bm-bar-number")?.textContent).toBe("1 · 5 · 9");
	});

	test("with bar numbers off no cell carries a number", () => {
		const html = renderChartUnwrapped("| C | F | G | Am |", { barNumbers: false });
		expect(html).toContain("--bm-i:3");
		expect(html).not.toContain("--bm-b:");
	});

	test("with wrap off nothing is added to a plain row or its cells", () => {
		const html = renderChartUnwrapped("## A\n| C | F | G | Am |\n| C | D.S. |", { wrap: false });
		expect(html).not.toMatch(/--bm-(i|c|w|g|b|lb):/);
		expect(html).not.toMatch(/<div class="bm-row"[^>]* style=/);
	});
});

describe("a system's labels and numbers", () => {
	test("each part row carries its label; only the first drawn row's cells carry numbers", () => {
		const system = doc(MORNING_SONG).querySelector(".bm-system");
		const rows = [...(system?.querySelectorAll(":scope>.bm-part-row") ?? [])];
		expect(rows.map(styleOf)).toEqual(['--bm-p:0;--bm-lb:"Gtr"', '--bm-p:1;--bm-lb:"Pno"']);
		expect(cellsOf(rows[0]).map(styleOf)).toEqual([
			'--bm-i:0;--bm-b:"5"',
			'--bm-i:1;--bm-b:"6"',
			'--bm-i:2;--bm-b:"7"',
			'--bm-i:3;--bm-b:"8"',
		]);
		expect(cellsOf(rows[1]).map(styleOf)).toEqual(["--bm-i:0", "--bm-i:1", "--bm-i:2", "--bm-i:3"]);
	});

	test("with bar numbers off the labels stay and no number is carried", () => {
		const system = doc(MORNING_SONG, { barNumbers: false }).querySelector(".bm-system");
		expect(styleOf(system?.querySelector(".bm-part-row"))).toBe('--bm-p:0;--bm-lb:"Gtr"');
		expect(system?.innerHTML).not.toContain("--bm-b:");
	});

	test("a label is a CSS string, its quotes and backslashes escaped", () => {
		const text = "part: G't\"r = Guitar\npart: B\\s = Bass\nG't\"r | C |\nB\\s | {C2} |\n";
		const rows = [...doc(text).querySelectorAll(".bm-part-row")];
		expect(rows.map(styleOf)).toEqual(['--bm-p:0;--bm-lb:"G\'t\\"r"', '--bm-p:1;--bm-lb:"B\\\\s"']);
	});

	test("with wrap off a system carries no label and no number", () => {
		const html = renderChartUnwrapped(MORNING_SONG, { wrap: false });
		expect(html).toContain("--bm-p:0");
		expect(html).not.toMatch(/--bm-(b|lb):/);
	});
});
