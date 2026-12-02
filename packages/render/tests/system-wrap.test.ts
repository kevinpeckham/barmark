import { describe, expect, test } from "bun:test";
import { parseHTML } from "linkedom";
import { renderChartUnwrapped, stylesheet } from "../src/index.js";
import { SYSTEM_WRAP_CSS } from "../src/styles.js";
import { EXAMPLE } from "./fixtures.js";
import { MORNING_SONG } from "./morning-song.js";

// A system wraps as a whole on a narrow screen (styles.ts, SYSTEM_WRAP_CSS).
// Its markup only gains what the stylesheet reads: on the system its fit step
// and sizes, on each of its rows its place, on each of its cells its index.

const WIDE =
	"# Wide Parts\npart: Gtr = Guitar\npart: Pno = Piano\n## A\n" +
	"Gtr | Am7(b5)/G D7(b9)/F# | Gm7/F C7(b9)/E | F#m7(b5)/E Bbmaj7/F | G7 C6/G |\n" +
	"Pno | Cmaj9 Fmaj9 | Dm11 G13 | Ebmaj7(#11) Abmaj7 | Db9 C6/9 |\n";

const doc = (text: string, options = {}) =>
	parseHTML(`<html><body>${renderChartUnwrapped(text, options)}</body></html>`).document;

/** A `style` attribute's custom properties, as numbers. */
const props = (el: Element | null) =>
	Object.fromEntries(
		(el?.getAttribute("style") ?? "")
			.split(";")
			.filter(Boolean)
			.map((p) => {
				const [k, v] = p.split(":");
				return [k, Number(v)];
			}),
	);

describe("a system's wrap attributes", () => {
	test("the system carries its fit step, cells, rows, widest cell and allowance", () => {
		const system = doc(WIDE).querySelector(".bm-system");
		expect(system?.getAttribute("data-fit")).toBe("48");
		const p = props(system);
		expect(Object.keys(p)).toEqual(["--bm-c", "--bm-parts", "--bm-w", "--bm-g"]);
		expect(p["--bm-c"]).toBe(4);
		expect(p["--bm-parts"]).toBe(2);
		expect(p["--bm-w"]).toBeGreaterThan(10);
		expect(p["--bm-g"]).toBe(5);
	});

	test("each part row its place, each cell its index; nothing else in the system has a style", () => {
		const system = doc(MORNING_SONG).querySelector(".bm-system");
		const rows = [...(system?.querySelectorAll(":scope>.bm-part-row") ?? [])];
		expect(rows.map((r) => r.getAttribute("style"))).toEqual(["--bm-p:0", "--bm-p:1"]);
		for (const row of rows)
			expect(
				[...row.querySelectorAll(":scope>.bm-bar")].map((b) => b.getAttribute("style")),
			).toEqual(["--bm-i:0", "--bm-i:1", "--bm-i:2", "--bm-i:3"]);
		const styled = [...(system?.querySelectorAll("[style]") ?? [])];
		expect(styled).toHaveLength(2 + 8);
	});

	test("an unreadable part row carries its place, and counts among the rows", () => {
		const text =
			"part: Gtr = Guitar\npart: Pno = Piano\nGtr |: C | D7(b9) :| x2\nPno | {C2} | ? |\n";
		const system = doc(text).querySelector(".bm-system");
		expect(system?.querySelector(":scope>.bm-error")?.getAttribute("style")).toBe("--bm-p:1");
		expect(props(system)["--bm-parts"]).toBe(2);
	});

	test("cells between bars (a segno, a jump) are counted and indexed too", () => {
		const text =
			"part: Gtr = Guitar\npart: Pno = Piano\nGtr | Segno | C | D | D.S. |\nPno | Segno | E | F | D.S. |\n";
		const system = doc(text).querySelector(".bm-system");
		const cells = [
			...(system?.querySelector(".bm-part-row")?.querySelectorAll(":scope>.bm-bar") ?? []),
		];
		expect(cells.map((c) => c.getAttribute("style"))).toEqual(cells.map((_, i) => `--bm-i:${i}`));
		expect(cells).toHaveLength(4);
		expect(props(system)["--bm-c"]).toBe(4);
	});

	test("with columns: \"row\" a system's parts still share columns: its fit sums each column's widest", () => {
		const text =
			"part: Gtr = Guitar\npart: Pno = Piano\n## A\n" +
			"Gtr | Am7(b5)/G D7(b9)/F# | C | F#m7(b5)/E Bbmaj7/F | C | Am7(b5)/G D7(b9)/F# | C |\n" +
			"Pno | C | Ebmaj7(#11) Abmaj7 | C | Ebmaj7(#11) Abmaj7 | C | Ebmaj7(#11) Abmaj7 |\n";
		const fit = (options = {}) =>
			doc(text, options).querySelector(".bm-system")?.getAttribute("data-fit");
		expect(fit({ columns: "row" })).toBe("76");
		expect(fit()).toBe("76");
	});

	test("with shared columns every system of a section has the section's fit, its rows and plain rows counted", () => {
		const text =
			"part: Gtr = Guitar\npart: Pno = Piano\n## A\n| C | F | G | Am7(b5)/G D7(b9)/F# |\n" +
			"Gtr | Am7(b5)/G D7(b9)/F# | C |\nPno | C | C |\nGtr | C | C | C |\nPno | C | Ebmaj7(#11) Abmaj7 | C |\n";
		const fits = [...doc(text).querySelectorAll(".bm-system")].map((s) =>
			s.getAttribute("data-fit"),
		);
		// Alone, the first system needs 24; beside the plain row and the second system, 44.
		expect(fits).toEqual(["44", "44"]);
	});

	test("a chart without systems gains none of them, under any option", () => {
		for (const text of [EXAMPLE, "| C | D |\n| E |", "## A\n|: C | D |\n|1 E | F :|\n|2 G | A |\n"])
			for (const options of [{}, { barNumbers: "played" as const }, { columns: "row" as const }]) {
				const html = renderChartUnwrapped(text, options);
				expect(html).not.toMatch(/--bm-(i|p|c|parts|w|g):/);
				expect(html).not.toContain(`class="bm-system"`);
			}
	});
});

describe("the system wrap's rules", () => {
	test("are the stylesheet's very end, gated on subgrid, mod() and round()", () => {
		expect(stylesheet.endsWith(SYSTEM_WRAP_CSS)).toBe(true);
		expect(
			SYSTEM_WRAP_CSS.startsWith(
				"@supports (grid-template-columns:subgrid) and (order:mod(3,2)) and (order:round(down,3.5,1)){",
			),
		).toBe(true);
		expect(SYSTEM_WRAP_CSS.endsWith("}")).toBe(true);
	});

	test("select only systems, and only where the chart wraps", () => {
		const body = SYSTEM_WRAP_CSS.slice(SYSTEM_WRAP_CSS.indexOf("{") + 1, -1);
		const selectors = [...body.replace(/@container[^{]*\{/g, "").matchAll(/(?:^|[{}])([^{}@]+)\{/g)]
			.map((m) => m[1] ?? "")
			.flatMap((s) => s.split(/,(?![^(]*\))/));
		expect(selectors.length).toBeGreaterThan(10);
		for (const selector of selectors) {
			expect(selector).toContain(".bm-system");
			if (selector !== ".bm-system") expect(selector).toContain(':not([data-wrap="off"])');
		}
	});
});
