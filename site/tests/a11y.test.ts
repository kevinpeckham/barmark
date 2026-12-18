import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseHTML } from "linkedom";
import { renderReadme } from "../src/lib/packages/readme.ts";
import { diagnosticText, read } from "../src/lib/try/read.ts";
import { ALL_PAGES, page } from "./built.ts";

describe("the site navigation marks the page it is on (A14)", () => {
	// A package's own page is inside Packages: that link is current, but not the page itself.
	const cases: [string, string | null, string][] = [
		["index.html", null, ""],
		["try.html", "/try", "page"],
		["syntax.html", "/syntax", "page"],
		["get-started.html", "/get-started", "page"],
		["faq.html", "/faq", "page"],
		["packages.html", "/packages", "page"],
		["packages/render.html", "/packages", "true"],
	];
	for (const [path, current, value] of cases)
		test(`${path}: aria-current="${value}" on ${current ?? "nothing"}`, () => {
			const nav = page(path).querySelector('nav[aria-label="Site"]');
			const marked = [...(nav?.querySelectorAll("[aria-current]") ?? [])].map((a) => [
				a.getAttribute("href"),
				a.getAttribute("aria-current"),
			]);
			expect(marked).toEqual(current ? [[current, value]] : []);
		}, 120_000);
});

describe("Try It says a problem's severity in words (A15)", () => {
	test("an error and a warning are told apart by their text", () => {
		const error = read("| G | Cxq |");
		const warning = read("## Verse 2x\n| G | C |");
		if (error.kind !== "chart" || warning.kind !== "chart") throw new Error("expected charts");
		expect(error.diagnostics.map(diagnosticText)).toEqual([
			'Error on line 1: Cxq: cannot read "xq"',
		]);
		expect(warning.diagnostics.map(diagnosticText)).toEqual([
			"Warning on line 1: a section repeat is written x N",
		]);
	});
});

describe("the READMEs' tables name every column (A18)", () => {
	// The repository's READMEs, as the site will render them once each package is released:
	// the package pages show the README of the version the site installs.
	for (const dir of ["render", "score"])
		test(`packages/${dir}/README.md: no empty header cell`, () => {
			const markdown = readFileSync(
				join(import.meta.dir, "../../packages", dir, "README.md"),
				"utf8",
			);
			const html = renderReadme(markdown, { name: `@barmark/${dir}`, dir, version: "0.0.0" }).html;
			const headers = [...parseHTML(`<div>${html}</div>`).document.querySelectorAll("th")];
			expect(headers.length).toBeGreaterThan(0);
			expect(headers.filter((th) => !th.textContent?.trim()).map((th) => th.outerHTML)).toEqual([]);
		});
});

describe("every chart the site prerenders shows its chords' notes", () => {
	for (const path of ALL_PAGES)
		test(path, () => {
			const charts = [...page(path).querySelectorAll("barmark-chart, barmark-score")];
			const without = charts.filter((c) => !c.hasAttribute("chord-notes")).map((c) => c.tagName);
			expect(without).toEqual([]);
		}, 120_000);
});
