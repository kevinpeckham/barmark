import { describe, expect, test } from "bun:test";
import { parseHTML } from "linkedom";
import { layoutChart, renderChartUnwrapped } from "../src/index.js";
import type { BlockItem, ChartModel } from "../src/types.js";
import { EAT_ALL_THE_CLOCKS } from "./fixtures.js";

type Row = Extract<BlockItem, { kind: "row" }>;
const numbers = (m: ChartModel) =>
	m.blocks
		.flatMap((b) => b.items.filter((i): i is Row => i.kind === "row"))
		.map((r) => r.barNumber);
const docOf = (html: string) => parseHTML(`<body>${html}</body>`).document;
/** The numbers the gutter shows, row by row. */
const gutters = (html: string) =>
	[...docOf(html).querySelectorAll(".bm-bar-number")].map((g) => g.textContent ?? "");
/** What a screen reader hears of each bar, up to its slots. */
const spoken = (html: string) =>
	[...docOf(html).querySelectorAll(".bm-bar > .bm-sr")].map((s) => s.textContent?.split(":")[0]);

const PAGE = [1, 2, 6, 10, 12, 16, 20, 24, 26, 30, 34];

describe("bar numbers count the bars on the page", () => {
	test("Kevin's chart: a replayed section goes on counting", () => {
		expect(numbers(layoutChart(EAT_ALL_THE_CLOCKS))).toEqual(PAGE);
	});
	test("and the gutter shows those numbers", () => {
		expect(gutters(renderChartUnwrapped(EAT_ALL_THE_CLOCKS))).toEqual(PAGE.map(String));
	});
	test("with the numbers hidden, a screen reader still hears the page's", () => {
		const chart = "## A\n| C | D |\n## B\n| E |\n## A\n## C\n| F |\n";
		const html = renderChartUnwrapped(chart, { barNumbers: false });
		expect(gutters(html)).toEqual([]);
		expect(spoken(html)).toEqual(["bar 1", "bar 2", "bar 3", "bar 4", "bar 5", "bar 6"]);
	});
	test("a redrawn bar is spoken with its number on the page", () => {
		const said = spoken(renderChartUnwrapped(EAT_ALL_THE_CLOCKS));
		// Bars 24 and 25 are the Verse again; 26 to 33 the Chorus twice; 34 the Outro.
		expect(said.slice(23, 26)).toEqual(["bar 24", "bar 25", "bar 26"]);
		expect(said.at(-2)).toBe("bar 34");
	});
	test("a redrawn pickup is numbered on from the count, and spoken so", () => {
		const text = "time: 4/4\n## A\n| [1/4] G | C |\n## B\n| D | E |\n## A";
		expect(numbers(layoutChart(text))).toEqual([0, 2, 4]);
		const said = spoken(renderChartUnwrapped(text));
		expect(said.slice(0, 1)).toEqual(["pickup, in 1/4"]);
		expect(said.slice(4)).toEqual(["bar 4, in 1/4", "bar 5"]);
	});
	test("played numbers are as before: the written number finds each bar's passes", () => {
		const m = layoutChart(EAT_ALL_THE_CLOCKS, { barNumbers: "played" });
		const rows = m.blocks.flatMap((b) => b.items.filter((i): i is Row => i.kind === "row"));
		expect(rows.map((r) => r.playedNumbers?.[0]?.bar)).toEqual([
			1, 15, 19, 23, 29, 37, 45, 49, 55, 63, 71,
		]);
	});
	test("with no replay that plays, the numbers are as written", () => {
		expect(numbers(layoutChart("## A\n| C | D |\n## B\n| E |"))).toEqual([1, 3]);
	});
});
