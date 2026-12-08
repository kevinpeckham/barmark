import { describe, expect, test } from "bun:test";
import { distinctNames, sideBySide } from "../../../scripts/score-dorico-page.js";

const svg = '<div class="bms-score-page"><svg viewBox="0 0 1 1"><script>x()</script></svg></div>';

describe("sideBySide", () => {
	test("a row per entry, the PDF embedded by relative path", () => {
		const html = sideBySide([
			{ name: "one", svg, pdf: "one.pdf" },
			{ name: "two", svg, pdf: "two.pdf" },
		]);
		expect(html.match(/<section/g)?.length).toBe(2);
		expect(html).toContain('src="one.pdf"');
		expect(html).toContain('src="two.pdf"');
		expect(html).toContain("<!doctype html>");
	});

	test("names are escaped and paths encoded", () => {
		const html = sideBySide([{ name: '<b>"x"&', svg, pdf: 'a"b.pdf' }]);
		expect(html).not.toContain("<b>");
		expect(html).toContain("&lt;b&gt;&quot;x&quot;&amp;");
		expect(html).toContain('src="a%22b.pdf"');
	});

	test("a PDF path with a space and a # is URL-encoded", () => {
		const html = sideBySide([{ name: "a b", svg, pdf: "my song #1.pdf" }]);
		expect(html).toContain('src="my%20song%20%231.pdf"');
	});

	test("the SVG goes through cleanSvg", () => {
		const html = sideBySide([{ name: "one", svg, pdf: "one.pdf" }]);
		expect(html).not.toContain("<script");
		expect(html).toContain("<svg");
	});
});

describe("distinctNames", () => {
	test("charts with different names pass through", () => {
		const charts: [string, string][] = [
			["one", "a"],
			["two", "b"],
		];
		expect(distinctNames(charts)).toBe(charts);
	});

	test("two charts with one name are refused: each writes name.musicxml and name.pdf", () => {
		expect(() =>
			distinctNames([
				["amazing-grace", "a"],
				["blues", "b"],
				["amazing-grace", "c"],
			]),
		).toThrow("two charts are named amazing-grace");
	});
});
