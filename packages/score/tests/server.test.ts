import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { renderChart, renderChartUnwrapped } from "@barmark/render";
import { parseHTML } from "linkedom";
import { decodeCarried, renderScoreHtml } from "../src/server.js";
import { switchHtml } from "../src/switch.js";

const chart = "# Song\n\n| C | G |\n";

const parse = (html: string) => {
	const { document } = parseHTML(`<!doctype html><body>${html}`);
	const host = document.querySelector("barmark-score");
	if (!host) throw new Error("no element");
	const template = host.querySelector("template");
	if (!template) throw new Error("no template");
	const inner = parseHTML(`<!doctype html><body>${template.innerHTML}`).document;
	return { host, inner, script: host.querySelector('script[type="text/barmark"]') };
};

const attrsOf = (el: Element) =>
	Object.fromEntries([...el.attributes].map((a) => [a.name, a.value]));

describe("renderScoreHtml", () => {
	test("draws the grid and the switch with no script needed", () => {
		const { inner } = parse(renderScoreHtml(chart));
		const grid = inner.querySelector(".bms-grid");
		expect(grid?.innerHTML).toBe(renderChartUnwrapped(chart));
		expect(inner.querySelector(".bm-grid")).not.toBeNull();
		const radios = [
			...inner.querySelectorAll('[role="radiogroup"][aria-label="View"] [role="radio"]'),
		];
		expect(radios.map((r) => r.textContent)).toEqual(["Grid", "Score"]);
		expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual(["true", "false"]);
		expect(radios.map((r) => r.getAttribute("tabindex"))).toEqual([null, "-1"]);
		expect(inner.querySelector(".bms-pane")?.hasAttribute("hidden")).toBe(true);
		expect(inner.querySelector(".bms-score")).toBeNull();
	});

	test("a chart too large to draw shows render's message in the grid", () => {
		// 5,000 chords replayed 2,000 times: past @barmark/render's budget.
		const big = `# Big\n## A\n| ${"C ".repeat(5000)}|\n${"## A\n".repeat(2000)}`;
		const { inner } = parse(renderScoreHtml(big));
		expect(inner.querySelector(".bms-grid")?.innerHTML).toBe(renderChartUnwrapped(big));
		expect(inner.querySelector(".bm-error code")?.textContent).toStartWith(
			"This chart is too large to draw",
		);
		expect(inner.querySelectorAll(".bm-bar")).toHaveLength(0);
	});

	test("the server's markup hides the switch in print, as the element's does", () => {
		const style = parse(renderScoreHtml(chart)).inner.querySelector("style")?.textContent ?? "";
		expect(style).toContain("@media print{.bms-switch{display:none}}");
	});

	test('switch: false writes switch="off" on the element only', () => {
		const html = renderScoreHtml(chart, { switch: false });
		expect(html).toMatch(/^<barmark-score[^>]* switch="off">/);
		expect(html.split("<template")[1]).not.toContain("<barmark-score");
		const { host, inner } = parse(html);
		expect(host.getAttribute("switch")).toBe("off");
		expect(inner.querySelector("[switch]")).toBeNull();
		const plain = parse(renderScoreHtml(chart));
		expect(inner.body.innerHTML).toBe(plain.inner.body.innerHTML);
	});

	test("switch: true, or no option, is the default markup exactly", () => {
		const plain = renderScoreHtml(chart);
		expect(renderScoreHtml(chart, { switch: true })).toBe(plain);
		expect(parse(plain).host.hasAttribute("switch")).toBe(false);
	});

	test("switch: false with view and a grid option carries all three, and the grid is untouched", () => {
		const html = renderScoreHtml(chart, { switch: false, view: "score", barNumbers: false });
		const { host } = parse(html);
		expect(attrsOf(host)).toEqual({
			...attrsOf(parse(renderScoreHtml(chart, { view: "score", barNumbers: false })).host),
			switch: "off",
		});
		expect(host.getAttribute("view")).toBe("score");
		expect(host.getAttribute("bar-numbers")).toBe("off");
	});

	test('barNumbers: "played" is on the element, and the grid counts in play order', () => {
		const repeat = "# Song\n\n|: C | G :|\n| F |\n";
		const { host, inner } = parse(renderScoreHtml(repeat, { barNumbers: "played" }));
		expect(host.getAttribute("bar-numbers")).toBe("played");
		const grid = parseHTML(
			`<!doctype html><body><div>${renderChartUnwrapped(repeat, { barNumbers: "played" })}</div>`,
		);
		expect(inner.querySelector(".bms-grid")?.innerHTML).toBe(
			grid.document.querySelector("div")?.innerHTML,
		);
		expect([...inner.querySelectorAll(".bm-bar-number")].map((g) => g.textContent)).toEqual([
			"1 · 3",
			"5",
		]);
	});

	test("melody: false is on the element, and the grid has no melody row", () => {
		const song = `part: Vox = Voice, instrument: voice
time: 4/4

Vox       | C | G |
Vox.Mel   | {E4} / {G4} / | {D4} / / / |
lyrics 1: | la / la / | la |
`;
		const on = parse(renderScoreHtml(song));
		expect(on.host.hasAttribute("melody")).toBe(false);
		expect(on.inner.querySelectorAll(".bm-pitch").length).toBeGreaterThan(0);
		const off = parse(renderScoreHtml(song, { melody: false }));
		expect(off.host.getAttribute("melody")).toBe("off");
		expect(off.inner.querySelectorAll(".bm-pitch")).toHaveLength(0);
		expect(off.inner.querySelectorAll(".bm-syllable").length).toBeGreaterThan(0);
		// The script child carries the chart's text whole: the score view still engraves the melody.
		expect(decodeCarried(off.script?.textContent ?? "")).toBe(song);
	});

	test("the grid takes render's rehearsal letters: none beside the chart's own marks", () => {
		const own = "## Verse\n| @A | D |\n## Chorus\n| @B | G |";
		const plain = "## Verse\n| D |\n## Chorus\n| G |";
		const letters = (text: string) =>
			[
				...parse(renderScoreHtml(text, { rehearsalLetters: true })).inner.querySelectorAll(
					".bm-heading .bm-rehearsal",
				),
			].map((e) => e.textContent);
		expect(letters(own)).toEqual([]);
		expect(letters(plain)).toEqual(["A", "B"]);
	});

	test('the grid takes render\'s columns: "row" on the element and the grid, anything else shared', () => {
		const row = parse(renderScoreHtml(chart, { columns: "row" }));
		expect(row.host.getAttribute("columns")).toBe("row");
		expect(row.inner.querySelector(".bm-chart")?.getAttribute("data-columns")).toBe("row");
		expect(renderScoreHtml(chart, { columns: "shared" })).toBe(renderScoreHtml(chart));
		expect(renderScoreHtml(chart, { columns: "rows" as "row" })).toBe(renderScoreHtml(chart));
	});

	test("the grid takes render's chord diagrams: the attributes on the element and the strip in the grid", () => {
		const { host, inner } = parse(
			renderScoreHtml(chart, { chordDiagrams: "guitar", diagramHand: "left" }),
		);
		expect(host.getAttribute("chord-diagrams")).toBe("guitar");
		expect(host.getAttribute("diagram-hand")).toBe("left");
		expect(inner.querySelector(".bms-grid .bm-diagrams")).not.toBeNull();
		expect(renderScoreHtml(chart, {})).toBe(renderScoreHtml(chart));
		expect(parse(renderScoreHtml(chart)).host.hasAttribute("chord-diagrams")).toBe(false);
	});

	test("carries chart text holding </script> intact", () => {
		const text = `${chart}</script><b>\n</SCRIPT >\n<!-- x -->\na < b & "c"\n`;
		const html = renderScoreHtml(text);
		const { script } = parse(html);
		expect(script?.textContent).not.toContain("</");
		expect(decodeCarried(script?.textContent ?? "")).toBe(text);
		expect(
			decodeCarried(html.split('<script type="text/barmark">')[1]?.split("</script>")[0] ?? ""),
		).toBe(text);
	});

	test("passes the grid options through as attributes", () => {
		const options = { theme: "dark", numerals: "roman", part: "Gtr", barNumbers: false } as const;
		const { host, inner } = parse(renderScoreHtml(chart, { ...options, view: "score" }));
		const plain = parseHTML(
			`<!doctype html><body>${renderChart(chart, options)}`,
		).document.querySelector("barmark-chart");
		expect(attrsOf(host)).toEqual({ ...attrsOf(plain as Element), view: "score" });
		// The grid is what shows before any script runs, so Grid is the checked radio; the upgrade switches.
		const radios = [...inner.querySelectorAll('[role="radio"]')];
		expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual(["true", "false"]);
	});

	test("writes the font rule before the element when fontUrl is given", () => {
		const html = renderScoreHtml(chart, { fontUrl: "/f.otf" });
		expect(
			html.startsWith(renderChart(chart, { fontUrl: "/f.otf" }).split("<barmark-chart")[0] ?? "?"),
		).toBe(true);
		expect(html).toContain("/f.otf");
	});

	test("an unknown view is the grid", () => {
		const { inner } = parse(renderScoreHtml(chart, { view: "bogus" as "grid" }));
		const radios = [...inner.querySelectorAll('[role="radio"]')];
		expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual(["true", "false"]);
		expect(radios.map((r) => r.getAttribute("tabindex"))).toEqual([null, "-1"]);
	});

	test("switchHtml marks the current view", () => {
		expect(switchHtml("score")).toContain('aria-checked="true"');
	});
});

describe("the server path", () => {
	test("never imports Verovio", () => {
		const transpiler = new Bun.Transpiler({ loader: "ts" });
		const seen = new Set<string>();
		const walk = (file: string) => {
			if (seen.has(file)) return;
			seen.add(file);
			for (const { path } of transpiler.scanImports(readFileSync(file, "utf8"))) {
				expect(path === "verovio" || path.startsWith("verovio/")).toBe(false);
				if (!path.startsWith(".")) continue;
				const ts = resolve(dirname(file), path.replace(/\.js$/, ".ts"));
				expect(existsSync(ts)).toBe(true);
				walk(ts);
			}
		};
		walk(join(import.meta.dir, "../src/server.ts"));
		const names = [...seen].map((f) => f.split("/").pop());
		expect(names).not.toContain("engine.ts");
		expect(names).not.toContain("worker.ts");
		expect(names).toContain("server.ts");
	});
});
