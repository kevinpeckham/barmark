import { describe, expect, test } from "bun:test";
import { diagnosticText, hasError, read } from "../src/lib/try/read.ts";
import { page } from "./built.ts";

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

	test("only an error makes the text invalid, never a warning or a partial reading", () => {
		expect(hasError(read("| G | Cxq |"))).toBe(true);
		expect(hasError(read("Cmaj7("))).toBe(true);
		expect(hasError(read("## Verse 2x\n| G | C |"))).toBe(false);
		expect(hasError(read("| G | C |"))).toBe(false);
		expect(hasError(read("C"))).toBe(false);
		expect(hasError(read("repeat"))).toBe(false);
		expect(hasError(read(""))).toBe(false);
	});
});
