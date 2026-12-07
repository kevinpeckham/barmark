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
	test("the system carries its fit step, bars, rows, widest bar and its count's width, as a plain row does", () => {
		const system = doc(WIDE).querySelector(".bm-system");
		expect(system?.getAttribute("data-fit")).toBe("48");
		const p = props(system);
		expect(Object.keys(p)).toEqual(["--bm-c", "--bm-parts", "--bm-w", "--bm-g", "--bm-u"]);
		expect(p["--bm-c"]).toBe(4);
		expect(p["--bm-parts"]).toBe(2);
		expect(p["--bm-w"]).toBeGreaterThan(10);
		// No repeat count, so no room kept for one.
		expect(p["--bm-g"]).toBe(0);
		const counted = doc(
			"part: Gtr = Guitar\npart: Pno = Piano\nGtr |: C | D :| x2\nPno | E | F |\n",
		);
		expect(props(counted.querySelector(".bm-system"))["--bm-g"]).toBe(1.56);
	});

	test("with wrap off, a system says what it said before: every cell, the widest of them, the fit's allowance", () => {
		const text =
			"part: Gtr = Guitar\npart: Pno = Piano\nGtr |: C | D | ... | D.C. :| x2\nPno | E | F | ... | D.C. |\n";
		const system = doc(text, { wrap: false }).querySelector(".bm-system");
		expect(system?.getAttribute("style")).toBe("--bm-c:4;--bm-parts:2;--bm-w:4.68;--bm-g:5");
		expect(system?.querySelectorAll("[style*='--bm-r']")).toHaveLength(0);
	});

	test("a system's widest is a bar's or a cell's after its last bar, whichever is wider: where those cells flow they share its columns", () => {
		const line = "| C | F | ... | D.C. al Fine | x2";
		const system = props(
			doc(
				`# T\npart: Gtr = Guitar\npart: Bs = Bass\n## I\n| C | Fine |\n## A\nGtr ${line}\nBs ${line}\n`,
			).querySelector(".bm-system"),
		);
		const row = props(
			doc(`# T\n## I\n| C | Fine |\n## A\n${line}\n`).querySelectorAll(".bm-grid>.bm-row")[1] ??
				null,
		);
		expect(row["--bm-w"]).toBe(4.68);
		expect(system["--bm-w"]).toBeGreaterThan(4.68);
		expect(system["--bm-w"]).toBeLessThan(system["--bm-h"]);
	});

	test("a row and a system say their bars' summed width up to the last bar (`--bm-u`), the system's by its columns' widest", () => {
		const text =
			"part: Gtr = Guitar\npart: Pno = Piano\n| C | F | G | Am | ... |\nGtr | C | Ebmaj7(#11) Abmaj7 | ... |\nPno | Ebmaj7(#11) Abmaj7 | F | ... |\n";
		const html = doc(text);
		const row = props(html.querySelector(".bm-grid>.bm-row"));
		expect(row["--bm-u"]).toBe(18.72);
		const system = props(html.querySelector(".bm-system"));
		expect(system["--bm-u"]).toBe(2 * system["--bm-w"]);
		expect(props(doc(text, { wrap: false }).querySelector(".bm-system"))["--bm-u"]).toBeUndefined();
	});

	test("cells after the system's last bar: their count and width, the last bar's width, and each cell's place after it", () => {
		const text =
			"part: Gtr = Guitar\npart: Pno = Piano\nGtr | C | D | ... | D.C. |\nPno | E | F | ... | D.C. |\n";
		const system = doc(text).querySelector(".bm-system");
		const p = props(system);
		expect(Object.keys(p)).toEqual([
			"--bm-c",
			"--bm-parts",
			"--bm-w",
			"--bm-g",
			"--bm-u",
			"--bm-e",
			"--bm-h",
			"--bm-wl",
		]);
		expect([p["--bm-c"], p["--bm-e"]]).toEqual([2, 2]);
		expect(p["--bm-h"]).toBeGreaterThan(2);
		for (const row of system?.querySelectorAll(":scope>.bm-part-row") ?? [])
			expect(
				[...row.querySelectorAll(":scope>.bm-bar")].map(
					(c) => c.getAttribute("style")?.match(/--bm-r:(\d+)/)?.[1] ?? null,
				),
			).toEqual([null, "0", "1", "2"]);
	});

	test("each part row its place, each cell its index; nothing else in the system has a style", () => {
		const system = doc(MORNING_SONG).querySelector(".bm-system");
		const rows = [...(system?.querySelectorAll(":scope>.bm-part-row") ?? [])];
		// Each then its label and its first row's cells their numbers, which wrapped lines show (wrap-lines.test.ts).
		const first = (el: Element) => el.getAttribute("style")?.split(";")[0];
		expect(rows.map(first)).toEqual(["--bm-p:0", "--bm-p:1"]);
		for (const row of rows)
			expect([...row.querySelectorAll(":scope>.bm-bar")].map(first)).toEqual([
				"--bm-i:0",
				"--bm-i:1",
				"--bm-i:2",
				"--bm-i:3",
			]);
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
			...(system?.querySelectorAll(".bm-part-row")[1]?.querySelectorAll(":scope>.bm-bar") ?? []),
		];
		expect(cells.map((c) => c.getAttribute("style"))).toEqual([
			"--bm-i:0",
			"--bm-i:1",
			"--bm-i:2;--bm-r:0",
			"--bm-i:3;--bm-r:1",
		]);
		// The segno is shared among the lines as a bar is; the jump after the last bar follows it.
		expect([props(system)["--bm-c"], props(system)["--bm-e"]]).toEqual([3, 1]);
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
				// Its plain rows carry their own sizes and their cells' indexes (wrap-lines.test.ts).
				expect(html).not.toMatch(/--bm-(p|parts|lb):/);
				expect(html).not.toContain(`class="bm-system"`);
				expect(renderChartUnwrapped(text, { ...options, wrap: false })).not.toMatch(
					/--bm-(i|p|c|parts|w|g|b|lb):/,
				);
			}
	});
});

/** A selector list's selectors: split at its commas outside any parentheses. */
function topLevel(list: string): string[] {
	const out = [""];
	let depth = 0;
	for (const c of list) {
		depth += c === "(" ? 1 : c === ")" ? -1 : 0;
		if (c === "," && depth === 0) out.push("");
		else out[out.length - 1] += c;
	}
	return out;
}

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

	test("a repeat start's double line is said again after the gate's block, for every browser", () => {
		// The fit step's plain bar line outweighs the sign's own rule; an older browser's flexible wrap needs this too.
		const rule =
			'.bm-chart:not([data-wrap="off"]) .bm-row>div.bm-bar[data-repeat-start]{border-left-style:double;border-left-width:.25em}';
		// After the two braces that close the last container rule and the gate.
		expect(SYSTEM_WRAP_CSS.endsWith(`}}${rule}`)).toBe(true);
	});

	test("select only systems, plain rows and what a bar draws, and only where the chart wraps; elsewhere they only set custom properties", () => {
		const body = SYSTEM_WRAP_CSS.slice(SYSTEM_WRAP_CSS.indexOf("{") + 1, -1);
		const rules = [
			...body.replace(/@container[^{]*\{/g, "").matchAll(/(?:^|[{}])([^{}@]+)\{([^{}]*)\}/g),
		];
		expect(rules.length).toBeGreaterThan(10);
		let drawing = 0;
		for (const [, selectorList = "", declarations = ""] of rules) {
			// The chart's gutter width and the grid's room: custom properties only, which nothing reads outside these rules.
			if (declarations.split(";").every((d) => d.startsWith("--bm-"))) continue;
			for (const selector of topLevel(selectorList)) {
				drawing++;
				expect(selector).toMatch(/\.bm-system|\.bm-row|\.bm-bar-body/);
				expect(selector).toContain(':not([data-wrap="off"])');
			}
		}
		expect(drawing).toBeGreaterThan(10);
	});
});
