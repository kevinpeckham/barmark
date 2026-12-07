import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { parseHTML } from "linkedom";
import { cssString } from "../src/html.js";
import { type RenderOptions, renderChartUnwrapped } from "../src/index.js";
import { stylesheet } from "../src/styles.js";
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
		// No repeat count, nothing after the last bar: the row needs nothing beyond its bars and gutter.
		expect(style).toMatch(/^--bm-c:4;--bm-w:[\d.]+;--bm-g:0;--bm-u:[\d.]+$/);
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
			// The last bar and the cells after it say their place after it.
			'--bm-i:4;--bm-b:"6";--bm-r:0',
			"--bm-i:5;--bm-r:1",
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

describe("a plain row's own needs", () => {
	const rowStyle = (text: string, at = 0) =>
		styleOf(doc(text).querySelectorAll(".bm-grid>.bm-row")[at]) ?? "";

	test("a repeat count is reserved only on a row that has one", () => {
		expect(rowStyle("| C | F | G | Am |")).toContain("--bm-g:0");
		const counted = rowStyle("|: C | F | G | Am :| x2");
		const reserve = Number(counted.match(/--bm-g:([\d.]+)/)?.[1]);
		expect(reserve).toBeGreaterThan(1);
		expect(reserve).toBeLessThan(3);
	});

	test("the cells after the last bar are not counted as bars, and only the last line answers for them", () => {
		// Greensleeves' last row: a fermata after bar 16; no count, so nothing is kept on every line.
		expect(rowStyle("| C | G | Am E/G# | Am | ... |")).toMatch(
			/^--bm-c:4;--bm-w:[\d.]+;--bm-g:0;--bm-u:[\d.]+;--bm-e:1;--bm-h:4.68;--bm-wl:4.68$/,
		);
		// A cell between bars inside the row still counts.
		expect(rowStyle("| C | Segno | D | D.S. |")).toMatch(
			/^--bm-c:3;--bm-w:[\d.]+;--bm-g:0;--bm-u:[\d.]+;--bm-e:1;--bm-h:[\d.]+;--bm-wl:[\d.]+$/,
		);
		expect(rowStyle("| C | Segno | D |\n| E | D.S. |")).toMatch(
			/^--bm-c:3;--bm-w:[\d.]+;--bm-g:0;--bm-u:[\d.]+$/,
		);
	});
});

describe("the stylesheet", () => {
	test("every round() writes its step, as the gate tests it", () => {
		const stepless = roundCalls(stylesheet).filter((args) => {
			const strategy = ["up", "down", "nearest", "to-zero"].includes(args[0]?.trim() ?? "");
			return args.length !== (strategy ? 3 : 2);
		});
		expect(stepless).toEqual([]);
	});
});

/** Every `round()` in some CSS, as its arguments at the top level. */
function roundCalls(css: string): string[][] {
	const calls: string[][] = [];
	for (let at = css.indexOf("round("); at >= 0; at = css.indexOf("round(", at + 1))
		calls.push(argumentsOf(css.slice(at + 6)));
	return calls;
}

/** A call's arguments, from just inside its opening parenthesis: split at its own commas, up to its own closing one. */
function argumentsOf(rest: string): string[] {
	const args = [""];
	let depth = 0;
	for (const c of rest) {
		if (c === ")" && depth === 0) break;
		depth += c === "(" ? 1 : c === ")" ? -1 : 0;
		if (c === "," && depth === 0) args.push("");
		else args[args.length - 1] += c;
	}
	return args;
}

describe("with wrap off", () => {
	test("the played gutter is as wide as the widest number any wrapped line can show", () => {
		// Twelve bars played twice: the row starts at "1 · 13", but a line starting at bar 10 shows
		// "10 · 22", a digit wider, and must not run into its bars.
		const text = "## A x2\n| C | F | G | Am | C | F | G | Am | C | F | G | Am |";
		const width = (options: RenderOptions) =>
			Number(
				styleOf(doc(text, options).querySelector(".bm-chart"))?.match(
					/--bm-played-width:([\d.]+)/,
				)?.[1],
			);
		expect(width({ barNumbers: "played" })).toBe(3.63);
		// Unwrapped, only a row's first bar is numbered: as before.
		expect(width({ barNumbers: "played", wrap: false })).toBe(2.97);
	});

	test("played numbers draw byte for byte as before wrapped lines (main at 92a5da3)", () => {
		const html = renderChartUnwrapped(
			"## A x3\n| C | F | G | Am |\n| [1/4] G | C | Segno | D.S. |\n",
			{ wrap: false, barNumbers: "played" },
		);
		expect(createHash("sha256").update(html).digest("hex")).toBe(
			"9b1c3a5cfe59999c01dcb2dbdfe1f125c6f66d55918984f12d332e2f95d0bcc6",
		);
	});
});

describe("a label as a CSS string", () => {
	test("quotes and backslashes take a backslash, control characters their hex and a space", () => {
		expect(cssString('A\tB"C\\D</style>\u0000')).toBe(
			"&quot;A\\9 B\\&quot;C\\\\D&lt;/style&gt;\\0 &quot;",
		);
	});

	test("a part's label is written so", () => {
		const text =
			'part: "Q\\</style> = Two\npart: B\u0007x = One\n"Q\\</style> | D |\nB\u0007x | C |\n';
		const rows = [...doc(text).querySelectorAll(".bm-part-row")];
		expect(rows.map(styleOf)).toEqual([
			'--bm-p:0;--bm-lb:"\\"Q\\\\</style>"',
			'--bm-p:1;--bm-lb:"B\\7 x"',
		]);
	});
});
