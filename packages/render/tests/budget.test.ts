import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseHTML } from "linkedom";
import { drawnSize } from "../src/budget.js";
import { shadowContent } from "../src/html.js";
import {
	layoutChart,
	type RenderOptions,
	renderChart,
	renderChartUnwrapped,
} from "../src/index.js";
import { stylesheet } from "../src/styles.js";
import type { ChartModel, RowItem } from "../src/types.js";

// The renderer draws every replay, repeat and `%` in full, so what it writes
// is what the chart plays times what each bar draws. `budget.ts` counts that
// from the model before any markup is built and refuses past MAX_DRAWN.

const doc = (html: string) =>
	parseHTML(`<!doctype html><html><body>${html}</body></html>`).document;

/** 5,000 chords replayed 2,000 times: 20 KB, which wrote 471 million characters in 22 s. */
const REPLAYED = `# Amazing Grace\n## A\n| ${"C ".repeat(5000)}|\n${"## A\n".repeat(2000)}`;
const MESSAGE =
	"This chart is too large to draw: with each replay, repeat and % written out, it passes 60 million characters.";

describe("a chart that would draw past the budget", () => {
	test("lays out as too large, with no bars and no diagrams", () => {
		const model = layoutChart(REPLAYED, { chordDiagrams: "guitar" });
		expect(model.tooLarge).toBe(true);
		expect(model.blocks).toEqual([]);
		expect(model.diagrams).toEqual([]);
		expect(model.title).toBe("Amazing Grace");
	});

	test("draws its title and one message in the error line's style, and nothing else", () => {
		// renderChart's own markup is in a template, which linkedom leaves unparsed: it is the unwrapped markup inside one.
		const wrapped = renderChart(REPLAYED, { diagnostics: true, barNumbers: "played" });
		expect(wrapped).toContain(
			renderChartUnwrapped(REPLAYED, { diagnostics: true, barNumbers: "played" }),
		);
		for (const html of [
			renderChartUnwrapped(REPLAYED, { diagnostics: true, barNumbers: "played" }),
			shadowContent(REPLAYED),
		]) {
			expect(html.length).toBeLessThan(stylesheet.length + 2000);
			const d = doc(html);
			expect(d.querySelector(".bm-title")?.textContent).toBe("Amazing Grace");
			const errors = d.querySelectorAll(".bm-error");
			expect(errors).toHaveLength(1);
			expect(errors[0]?.getAttribute("title")).toBe(MESSAGE);
			expect(d.querySelector(".bm-error .bm-sr")?.textContent).toBe(`Error: ${MESSAGE}`);
			expect(d.querySelectorAll(".bm-bar, .bm-section, .bm-diagnostics")).toHaveLength(0);
		}
	});

	test("shortens its title as an unreadable slot's text is", () => {
		const d = doc(
			renderChartUnwrapped(`# ${"t".repeat(100)}\n${REPLAYED.slice(REPLAYED.indexOf("\n"))}`),
		);
		expect(d.querySelector(".bm-title")?.textContent).toBe(`${"t".repeat(64)}…`);
	});

	test("an untitled chart draws the message alone", () => {
		const d = doc(renderChartUnwrapped(REPLAYED.slice(REPLAYED.indexOf("\n") + 1)));
		expect(d.querySelector("header")).toBeNull();
		expect(d.querySelectorAll(".bm-error")).toHaveLength(1);
	});
});

const bars4 = "| Cmaj7 Am7 Dm7 G7 | Cmaj7 Am7 Dm7 G7 | Fmaj7 Em7 A7 D7 | Dm7 G7 C6 C6 |";
const lyric =
	"lyrics: | some-where o-ver | the rain-bow way | up high there's a | land that I heard |";

test("10,000 bars of four chords, with words and a lyric row, are drawn", () => {
	const text = `# Big\nkey: C\n## A\n${`| "softly" ${bars4.slice(2)}\n${lyric}\n`.repeat(2500)}`;
	const model = layoutChart(text, { chordDiagrams: "guitar", barNumbers: "played" });
	expect(model.tooLarge).toBeUndefined();
	expect(model.blocks[0]?.items).toHaveLength(2500);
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

test("the count stops once it passes its limit", () => {
	const row: RowItem = {
		kind: "row",
		line: 1,
		barNumber: 1,
		opens: false,
		closes: false,
		repeat: null,
		ending: null,
		cells: [{ kind: "slots", meter: null, slots: [{ kind: "hold" }], cut: false }],
	};
	const once = drawnSize({ ...model([row]) }, Number.POSITIVE_INFINITY);
	const many = model(Array.from({ length: 1_000_000 }, () => row));
	expect(drawnSize(many, 10 * once)).toBeLessThan(12 * once);
});

function model(items: RowItem[]): ChartModel {
	return {
		title: null,
		part: null,
		parts: [],
		credits: { composer: [], lyricist: [], arranger: [], copyright: [] },
		header: {},
		tempoBeat: { note: 4, dotted: false },
		blocks: [
			{ heading: null, repeat: null, form: null, rehearsal: null, columns: 1, bars: 1, items },
		],
		diagnostics: [],
		diagrams: [],
	};
}

describe("the count is never less than what is drawn", () => {
	const S = (n: number) => `&<>'`.repeat(n);
	const replays = (n: number) => "## A\n".repeat(n);
	const charts: Record<string, string> = {
		...Object.fromEntries(
			readdirSync(join(import.meta.dir, "../../../examples")).map((f) => [
				f,
				readFileSync(join(import.meta.dir, "../../../examples", f), "utf8"),
			]),
		),
		"a wide row beside narrow ones": `## A\n| ${"C | ".repeat(60)}\n${"| C |\n".repeat(60)}`,
		"words, replayed": `## A\n| "${S(200)}" C "${S(200)}" |\n| % |\n${replays(5)}`,
		"error lines, replayed": `## A\n| C | | ${S(300)} |\n| C |\n${replays(5)}`,
		"unreadable tokens, copied": `## A\n| ${"Q&<>'z ".repeat(20)}|\n| % |\n`,
		"a sung line of many verses": `part: V = Voice, instrument: voice\n## A\nV | {C4} {D4} {E4} {F4} |\n${Array.from({ length: 8 }, (_, i) => `lyrics ${i + 1}: | ${S(2)} |`).join("\n")}\n${replays(2)}`,
		"parts, marks and endings": `# ${S(9)}\npart: G = ${S(9)}\npart: P = Piano\n## A\n|: G | +<>C7(b9)/Bb {C4 E4 G4} C_D_E |\nP | D |\n|1,3 E :|\n|2 F :|\n|4 G |\n@${S(5)}\n${replays(3)}`,
	};
	const options: RenderOptions[] = [
		{},
		{
			numerals: "roman",
			chordNotes: true,
			barNumbers: "played",
			chordDiagrams: "guitar",
			diagnostics: true,
			rehearsalLetters: true,
		},
		{ wrap: false, columns: "row", melody: false, numerals: "nashville", chordNotes: true },
	];
	for (const [name, text] of Object.entries(charts))
		test(name, () => {
			for (const o of options) {
				const laid = layoutChart(text, {
					rehearsalLetters: o.rehearsalLetters ?? false,
					...(o.melody === false && { melody: false }),
					...(o.chordDiagrams && { chordDiagrams: o.chordDiagrams }),
					...(o.barNumbers === "played" && { barNumbers: "played" as const }),
				});
				const drawn = renderChart(text, o).length - stylesheet.length;
				expect(drawn).toBeLessThanOrEqual(drawnSize(laid, Number.POSITIVE_INFINITY));
			}
		});
});
