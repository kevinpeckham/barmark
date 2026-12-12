import { describe, expect, test } from "bun:test";
import { parseHTML } from "linkedom";
import { drawnWithin, loadErrorContent, MAX_DRAWN, shadowContent } from "../src/html.js";
import { layoutChart, renderChart, renderChartUnwrapped } from "../src/index.js";
import { layoutWithin, MAX_LAID, weightOf } from "../src/model.js";

// The renderer lays out and draws every replay, repeat and `%` in full. Two
// budgets bound it: the model's weight, charged as each section is laid out
// (MAX_LAID), and the markup's length, counted as each bar and line is drawn
// (MAX_DRAWN). Past either the chart's title and one message are drawn.

const doc = (html: string) =>
	parseHTML(`<!doctype html><html><body>${html}</body></html>`).document;

const MESSAGE =
	"This chart is too large to draw: with every replay, repeat and % written out, it is too long to show.";

/** 3,000 text lines replayed 3,000 times: refused by the model's budget in a fraction of a second. */
const refused = (title = "# Amazing Grace\n") =>
	`${title}## A\n${"x\n".repeat(3000)}| C |\n${"## A\n".repeat(3000)}`;

/** A line of 1,000 chords and `replays` replays of its section: each draws 47,504 characters. */
const replayed = (replays: number, title = "# Amazing Grace\n") =>
	`${title}## A\n| ${"C ".repeat(1000)}|\n${"## A\n".repeat(replays)}`;

describe("the model's budget", () => {
	// 3,000 text lines replayed 3,000 times (21 KB) laid out 9 million items: 879 MB.
	const lines = (n: number, replays: number) =>
		`## A\n${"x\n".repeat(n)}| C |\n${"## A\n".repeat(replays)}`;

	test("stops laying out once the sections laid out weigh past it", () => {
		const text = lines(100, 1000);
		const [model, weight] = layoutWithin(text, {}, 10_000);
		expect(model.tooLarge).toBe(true);
		expect(model.blocks).toEqual([]);
		// One section past the limit, not every replay: each weighs 205.
		const one = weightOf(layoutChart(lines(100, 0)).blocks[0] as never);
		expect(one).toBe(205);
		expect(weight).toBeLessThanOrEqual(10_000 + one);
	});

	test("refuses lines times replays at its real limit", () => {
		const model = layoutChart(lines(3000, 3000), { chordDiagrams: "guitar" });
		expect(model.tooLarge).toBe(true);
		expect(model.diagrams).toEqual([]);
		expect(MAX_LAID).toBe(4_000_000);
	});
});

describe("the markup's budget", () => {
	test("a chart whose markup would pass MAX_DRAWN draws only the refusal", () => {
		const html = renderChartUnwrapped(replayed(1262));
		expect(html.length).toBeLessThan(400);
		expect(doc(html).querySelector(".bm-error code")?.textContent).toBe(MESSAGE);
		expect(layoutChart(replayed(1262)).tooLarge).toBeUndefined();
	});

	test("stops drawing at the first bar past it", () => {
		// Each section's items are counted as they are read: past a 100,000-character
		// stand-in limit, the third of 1,001 sections is never drawn.
		const text = replayed(1000);
		const model = layoutChart(text);
		const read = new Set<number>();
		const blocks = model.blocks.map((b, i) => ({
			...b,
			get items() {
				read.add(i);
				return b.items;
			},
		}));
		expect(drawnWithin({ ...model, blocks }, text, {}, 100_000)).toBe("");
		expect(read.size).toBeLessThanOrEqual(3);
	});

	test("a chart just under it draws whole", () => {
		const html = renderChartUnwrapped(replayed(1261));
		expect(html.length).toBe(59_954_432);
		expect(html.length).toBeLessThanOrEqual(MAX_DRAWN);
		expect(html).not.toContain(MESSAGE);
	});
});

describe("the refusal", () => {
	test("shows its message, says it once, and draws nothing else of the chart", () => {
		const unwrapped = renderChartUnwrapped(refused(), { diagnostics: true });
		expect(renderChart(refused(), { diagnostics: true })).toContain(unwrapped);
		for (const html of [unwrapped, shadowContent(refused())]) {
			const d = doc(html);
			expect(d.querySelector(".bm-title")?.textContent).toBe("Amazing Grace");
			const error = d.querySelector(".bm-error");
			expect(error?.querySelector("code")?.textContent).toBe(MESSAGE);
			expect(error?.textContent).toBe(`Error: ${MESSAGE}`);
			expect(error?.hasAttribute("title")).toBe(false);
			expect(d.querySelectorAll(".bm-bar, .bm-section, .bm-diagnostics")).toHaveLength(0);
		}
	});

	test("shortens the title as an unreadable slot's text is", () => {
		const d = doc(renderChartUnwrapped(refused(`# ${"t".repeat(100)}\n`)));
		expect(d.querySelector(".bm-title")?.textContent).toBe(`${"t".repeat(64)}…`);
	});

	test("an untitled chart draws the message alone", () => {
		const d = doc(renderChartUnwrapped(refused("")));
		expect(d.querySelector("header")).toBeNull();
		expect(d.querySelectorAll(".bm-error")).toHaveLength(1);
	});

	test("a chart that could not be loaded shows its message the same way", () => {
		const d = doc(loadErrorContent("Could not load /x.chart.md: 404"));
		expect(d.querySelector(".bm-error code")?.textContent).toBe("Could not load /x.chart.md: 404");
		expect(d.querySelector(".bm-error")?.textContent).toBe(
			"Error: Could not load /x.chart.md: 404",
		);
	});
});

describe("a chart of 800,000 lines never throws", () => {
	// Each was a spread of every item into Math.max, past the stack.
	const text = "x\n".repeat(800_000);
	test("in layoutChart", () => {
		expect(layoutChart(text).blocks[0]?.items).toHaveLength(800_000);
	});
	test("in renderChart, a row's columns its own", () => {
		expect(renderChartUnwrapped(text, { columns: "row" })).toContain(
			`<p class="bm-text" part="text">x</p>`,
		);
	});
});
