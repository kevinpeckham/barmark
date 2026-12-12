import { describe, expect, test } from "bun:test";
import { parseHTML } from "linkedom";
import {
	drawnWithin,
	loadErrorContent,
	MAX_DRAWN,
	type RenderOptions,
	shadowContent,
} from "../src/html.js";
import { layoutChart, renderChart, renderChartUnwrapped } from "../src/index.js";
import { layoutWithin, MAX_LAID, weightOf } from "../src/model.js";
import type { RowItem, SectionBlock } from "../src/types.js";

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

/** Syllables a slot holds, by section, row and verse: the 2/4 replay places verse 2 apart (pinned from main). */
const SUNG_PLACING = [
	[[[0, 1, 1, 0]], [[1, 1, 1, 0]]],
	[[[0, 1, 1, 0]], [[1, 1, 1, 0]]],
	[[[0, 1, 1, 0]], [[1, 1, 0, 1]]],
];
/** Syllables a beat holds in a lyric row on no melody, by section: the 2/4 replay is in eighths. */
const BEATS_PLACING = [[[[1, 1, 1, 0]]], [[[1, 1, 1, 0]]], [[[1, 0, 0, 1, 0, 0, 1, 0]]]];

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

	test("weighs each kind of line by what it holds", () => {
		const weights = (text: string) => layoutChart(text).blocks.map(weightOf);
		// A section and its heading's characters; a line of text and its characters.
		expect(weights("## Verse\n")).toEqual([10]);
		expect(weights("## A\nsoftly\n")).toEqual([13]);
		// A row, its cells and their slots; each verse line again under each cell.
		expect(weights("## A\n| C D | E |\n")).toEqual([8]);
		expect(weights("## A\n| C D | E |\nlyrics 1: | a b | c |\nlyrics 2: | d e | f |\n")).toEqual([
			12,
		]);
		// A line with an error, and its source's characters.
		expect(weights("## A\n| C | | D |\n")).toEqual([14]);
		// A system: each part's label and name, and its row.
		expect(weights("part: G = Guitar\npart: P = Piano\n## A\nG | C | D |\nP | E |\n")).toEqual([
			28,
		]);
		expect(weights("## A\nkey: D\n| C |\n")).toEqual([6]);
	});

	test("a replay holds its section's syllables once, shared with the section it plays again", () => {
		// 16,000 syllables replayed 9,999 times (98 KB) were 3.6 s and 2.3 GB, each replay placing them again.
		const lyric = layoutChart(`## A\n| C |\nlyrics: | ${"la ".repeat(50)}|\n## A\n`);
		const rowOf = (b: number) => lyric.blocks[b]?.items[0] as RowItem;
		expect(rowOf(1).lyrics?.[0]?.cells[0]).toBe(rowOf(0).lyrics?.[0]?.cells[0] as never);
		const sung = layoutChart(
			"part: V = Voice, instrument: voice\n## A\nV | {C4}:la {D4}:lo |\n## A\n",
		);
		const sungOf = (b: number) => sung.blocks[b]?.items[0] as RowItem;
		expect(sungOf(1).verses?.[0]?.cells[0]).toBe(sungOf(0).verses?.[0]?.cells[0] as never);
	});

	test("a replay in another meter places its syllables for that meter", () => {
		// The placing is shared only within one bar length: each replay here is in a new meter.
		const sung =
			"part: V = Voice, instrument: voice, lines: Mel Low, sings: Mel\n## C\nV.Mel | {A3} {D4}:Shen- {D4}:la {F4} |\nlyrics 2: | I_got Shen- |\ntime: 6/8\n## C\ntime: 2/4\n## C x2\n";
		const beats =
			"part: G = Guitar\n## C\nG | F G |\nlyrics 2: | I_got Shen- |\ntime: 6/8\n## C\ntime: 2/4\n## C x2\n";
		const placing = (text: string, field: "verses" | "lyrics", options = {}) =>
			layoutChart(text, options).blocks.map((b) =>
				b.items.flatMap((i) => {
					const row = i.kind === "system" ? i.rows.at(-1)?.row : i;
					return row?.kind === "row"
						? (row[field] ?? []).map((v) => v.cells.map((c) => c.map((x) => x.length)))
						: [];
				}),
			);
		expect(placing(sung, "verses")).toEqual(SUNG_PLACING);
		expect(placing(beats, "lyrics", { melody: false })).toEqual(BEATS_PLACING);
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

	test("stops at the first line past it inside a section", () => {
		// One section of 1,000 text lines: past a 1,000-character stand-in, the rest are never read.
		const text = `## A\n${"x\n".repeat(1000)}`;
		const model = layoutChart(text);
		const block = model.blocks[0] as SectionBlock;
		let read = 0;
		const items = block.items.map((i) => ({
			...i,
			get text() {
				read++;
				return (i as { text: string }).text;
			},
		}));
		expect(drawnWithin({ ...model, blocks: [{ ...block, items } as never] }, text, {}, 1_000)).toBe(
			"",
		);
		expect(read).toBeLessThan(100);
	});

	test("counts a section with no lines by its heading and frame", () => {
		// Built by hand: a section the parser lays out always has a line.
		const text = "## A\n| C |\n";
		const model = layoutChart(text);
		const one = model.blocks[0] as SectionBlock;
		const read = new Set<number>();
		const blocks = Array.from({ length: 1000 }, (_, i) => ({
			...one,
			heading: `Section ${i}`,
			get items() {
				read.add(i);
				return [];
			},
		}));
		expect(drawnWithin({ ...model, blocks }, text, {}, 1_000)).toBe("");
		expect(read.size).toBeLessThan(20);
	});

	test("counts the header, the diagram strip and the diagnostics too", () => {
		const text = `# ${"t".repeat(500)}\ncomposer: ${"c".repeat(500)}\n| C | G | ? |\n`;
		const options = { chordDiagrams: "guitar", diagnostics: true } as const;
		const model = layoutChart(text, options);
		const whole = drawnWithin(model, text, options);
		expect(whole).toContain("bm-diagrams");
		expect(drawnWithin(model, text, options, whole.length)).toBe(whole);
		expect(drawnWithin(model, text, options, whole.length - 1)).toBe("");
	});

	test("stops inside a bar of many slots", () => {
		// One bar of 450,000 slots (900 KB) drew all its slots before it was counted.
		const text = `| ${"C ".repeat(10000)}|\n`;
		const model = layoutChart(text);
		const block = model.blocks[0] as SectionBlock;
		const row = block.items[0] as RowItem;
		let read = 0;
		const cells = row.cells.map((c) =>
			c.kind === "slots"
				? {
						...c,
						slots: c.slots.map((s) =>
							s.kind === "chord"
								? {
										...s,
										chord: new Proxy(s.chord, {
											get: (t, k) => {
												if (k === "parts") read++;
												return t[k as keyof typeof t];
											},
										}),
									}
								: s,
						),
					}
				: c,
		);
		const draw = (options: RenderOptions, limit?: number) =>
			drawnWithin(
				{ ...model, blocks: [{ ...block, items: [{ ...row, cells }] }] },
				text,
				options,
				limit,
			);
		// With chord notes, each chord's notes too, made before the slots.
		for (const options of [{}, { chordNotes: true }]) {
			read = 0;
			draw(options);
			const whole = read;
			read = 0;
			expect(draw(options, 5_000)).toBe("");
			// What came before the drawing reads each chord as often as the drawing does.
			expect(read).toBeLessThan(whole * 0.6);
		}
	});

	test("stops at the first bar past it in a line of many bars", () => {
		// A line of fermatas: each a bar with no slots, counted as a whole.
		const text = `| C | ${"... | ".repeat(2000)}\n`;
		const model = layoutChart(text);
		const block = model.blocks[0] as SectionBlock;
		const row = block.items[0] as RowItem;
		let read = 0;
		const cells = row.cells.map((c) =>
			c.kind === "fermata"
				? new Proxy(c, {
						get: (t, k) => {
							if (k === "kind") read++;
							return t[k as keyof typeof t];
						},
					})
				: c,
		);
		const draw = (limit?: number) =>
			drawnWithin(
				{ ...model, blocks: [{ ...block, items: [{ ...row, cells }] }] },
				text,
				{},
				limit,
			);
		draw();
		const whole = read;
		read = 0;
		expect(draw(5_000)).toBe("");
		expect(read).toBeLessThan(whole * 0.5);
	});

	test("a note set and many `%` after it stop at the first bar past it", () => {
		// A note set of 1,000 notes then 5,000 `%` (23 KB) drew the whole line first: 4.0 s and 839 MB.
		const text = `| {${"C4 ".repeat(200)}} | ${Array.from({ length: 500 }, () => "%").join(" | ")} |\n`;
		const model = layoutChart(text);
		const block = model.blocks[0] as SectionBlock;
		const row = block.items[0] as RowItem;
		let read = 0;
		const proxied = new Map<object, object>();
		const counted = (s: object & { kind: string; chord?: object }) => {
			if (s.kind !== "chord" || !s.chord) return s;
			const chord = s.chord;
			if (!proxied.has(s))
				proxied.set(s, {
					...s,
					chord: new Proxy(chord, {
						get: (t, k) => {
							if (k === "canonical") read++;
							return t[k as keyof typeof t];
						},
					}),
				});
			return proxied.get(s);
		};
		const cells = row.cells.map((c) =>
			c.kind === "slots" ? { ...c, slots: c.slots.map(counted) } : c,
		);
		const draw = (limit?: number) =>
			drawnWithin(
				{ ...model, blocks: [{ ...block, items: [{ ...row, cells } as never] }] },
				text,
				{},
				limit,
			);
		draw();
		const whole = read;
		read = 0;
		expect(draw(50_000)).toBe("");
		expect(read).toBeLessThan(whole * 0.6);
	});

	test("a row beside a far wider one is refused before its filler is made", () => {
		// 8,400 bars on one line, then 5,600 lines of one bar (67 KB): the filler ran out of memory.
		const text = "## A\n| C | D |\n| C |\n";
		const model = layoutChart(text);
		const block = { ...(model.blocks[0] as SectionBlock), columns: 1e9 };
		expect(drawnWithin({ ...model, blocks: [block] }, text, {})).toBe("");
		// Fewer gaps than characters left, but more than fit once each is drawn: 2.45 billion characters.
		const gaps = { ...(model.blocks[0] as SectionBlock), columns: 50_000_001 };
		expect(drawnWithin({ ...model, blocks: [gaps] }, text, {})).toBe("");
		const wide = `## A\n| ${"C | ".repeat(4000)}\n${"| C |\n".repeat(8000)}`;
		expect(renderChartUnwrapped(wide)).toContain(MESSAGE);
	});

	test("an error inside the drawing that is not the budget's still reaches the caller", () => {
		const model = layoutChart("| C | D |\n");
		const row = model.blocks[0]?.items[0] as RowItem;
		const broken = {
			...model,
			blocks: [{ ...(model.blocks[0] as SectionBlock), items: [{ ...row, cells: [null] }] }],
		};
		expect(() => drawnWithin(broken as never, "| C | D |\n", {})).toThrow(TypeError);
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
