import { beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { EXAMPLES } from "../src/lib/examples.ts";
import {
	HEADLINE,
	LINKS,
	TAGLINE_AFTER,
	TAGLINE_BEFORE,
	TAGLINE_LINK,
	VALUE,
} from "../src/lib/site.ts";
import { ALL_PAGES, build, page } from "./built.ts";

/** The default example, Greensleeves: the one the page prerenders. */
const demo = await Bun.file(
	join(import.meta.dir, "../src/lib/examples/greensleeves.chart.md"),
).text();
let doc: Document;
beforeAll(() => {
	build();
	doc = page("index.html");
}, 120_000);

describe("the home page, prerendered", () => {
	test("leads with the headline, then Stem Shovel and what Barmark offers", () => {
		const h1 = doc.querySelector("h1");
		expect(h1?.textContent?.trim()).toBe(HEADLINE);
		const next = h1?.nextElementSibling;
		expect(next?.textContent?.replace(/\s+/g, " ").trim()).toBe(
			`${TAGLINE_BEFORE}${TAGLINE_LINK}${TAGLINE_AFTER} ${VALUE}`,
		);
		expect(next?.querySelector("a")?.getAttribute("href")).toBe(LINKS.stemShovel);
	});
	test("links to the syntax, GitHub, npm and the article", () => {
		const hrefs = [...doc.querySelectorAll("a")].map((a) => a.getAttribute("href"));
		for (const href of ["/syntax", LINKS.github, LINKS.npm, LINKS.article])
			expect(hrefs).toContain(href);
	});
	test("the source window holds the demo chart", () => {
		expect(doc.querySelector("textarea")?.textContent).toBe(demo);
	});
	test("the render window shows the chart without JavaScript", () => {
		const template = doc.querySelector("main barmark-score template[shadowrootmode=open]");
		expect(template?.innerHTML).toContain("Greensleeves");
	});
	test("the render window is a <barmark-score>, drawn for its light panel: the grid drawn, its switch on Grid, the text carried", () => {
		const score = doc.querySelector("main barmark-score");
		expect(score?.getAttribute("theme")).toBe("light");
		expect(score?.hasAttribute("view")).toBe(false);
		const shadow = score?.querySelector("template")?.innerHTML ?? "";
		expect(shadow).toContain('role="radiogroup" aria-label="View"');
		expect(shadow).toContain('data-view="grid" aria-checked="true"');
		expect(shadow).toContain('data-view="score" aria-checked="false"');
		expect(score?.querySelector('script[type="text/barmark"]')?.textContent).toBe(demo);
		expect(doc.querySelector("main barmark-chart")).toBeNull();
	});
	test("the render window leaves a lead sheet's melody out of the grid, for the score to show", () => {
		expect(doc.querySelector("main barmark-score")?.getAttribute("melody")).toBe("off");
	});
	test("the score loads the package's own lighter Verovio, from the site, and not before a reader reaches for it", () => {
		const score = doc.querySelector("main barmark-score");
		// The page raises `preload` when the reader reaches for Score, or for an example that opens in it.
		expect(score?.hasAttribute("preload")).toBe(false);
		// No CDN: the worker loads @barmark/engraver as the site's bundle serves it.
		for (const name of ["verovio-url", "verovio-integrity", "verovio-wasm-integrity"])
			expect([name, score?.hasAttribute(name)]).toEqual([name, false]);
	});
	test("no script or link on the page loads the score engine", () => {
		const urls = [...doc.querySelectorAll("script[src], link[href]")].map(
			(el) => el.getAttribute("src") ?? el.getAttribute("href") ?? "",
		);
		expect(urls.filter((u) => /worker|verovio|wasm/i.test(u))).toEqual([]);
	});
	test("the render window offers the key, named for the demo's own, Am", () => {
		const button = doc.querySelector('main button[aria-haspopup="menu"]');
		expect(button?.getAttribute("aria-label")).toBe("Key: Am");
		expect(button?.textContent?.trim()).toBe("Am");
	});
	test("the render window's chart wraps its rows rather than scrolling", () => {
		const chart = doc.querySelector("main barmark-score");
		expect(chart).not.toBeNull();
		expect(chart?.hasAttribute("wrap")).toBe(false);
		const drawn = chart?.querySelector("template")?.innerHTML ?? "";
		expect(drawn).toMatch(/<div class="bm-chart"[^>]*>/);
		expect(drawn).not.toMatch(/<div class="bm-chart"[^>]*data-wrap/);
	});
	test("the render window offers chord names, Nashville numbers and Roman numerals, names first", () => {
		const group = doc.querySelector('[role="radiogroup"][aria-label="Chord spelling"]');
		const radios = [...(group?.querySelectorAll('input[type="radio"]') ?? [])];
		expect(radios.map((r) => r.closest("label")?.textContent?.trim())).toEqual([
			"Names",
			"Nashville",
			"Roman",
		]);
		expect(radios.map((r) => r.hasAttribute("checked"))).toEqual([true, false, false]);
	});
	test("the render window's header switches Grid and Score, Grid first and checked; the chart's own switch is off", () => {
		const group = doc.querySelector('main header [role="radiogroup"][aria-label="View"]');
		const radios = [...(group?.querySelectorAll('input[type="radio"]') ?? [])];
		expect(radios.map((r) => r.closest("label")?.textContent?.trim())).toEqual(["Grid", "Score"]);
		expect(radios.map((r) => r.hasAttribute("checked"))).toEqual([true, false]);
		// It sits with the other controls, and looks as the chord spelling does.
		const spelling = doc.querySelector('[role="radiogroup"][aria-label="Chord spelling"]');
		expect(group?.parentElement).toBe(spelling?.parentElement ?? null);
		expect(group?.getAttribute("class")).toBe(
			spelling?.getAttribute("class")?.replace(" opacity-40", "") ?? "",
		);
		expect(doc.querySelector("main barmark-score")?.getAttribute("switch")).toBe("off");
	});
	test("the render window offers guitar diagrams, beside the spelling, off: the chart prerenders without them", () => {
		const groups = doc.querySelectorAll('main [role="radiogroup"][aria-label="Guitar diagrams"]');
		expect(groups).toHaveLength(1);
		const group = groups[0];
		const radios = [...(group?.querySelectorAll('input[type="radio"]') ?? [])];
		expect(radios.map((r) => r.closest("label")?.textContent?.trim())).toEqual([
			"Off",
			"On",
			"Large",
		]);
		expect(radios.map((r) => r.getAttribute("value"))).toEqual(["off", "regular", "large"]);
		expect(radios.map((r) => r.hasAttribute("checked"))).toEqual([true, false, false]);
		expect(radios.every((r) => r.getAttribute("name") === "diagrams")).toBe(true);
		expect(radios.some((r) => r.hasAttribute("disabled") || r.hasAttribute("aria-disabled"))).toBe(
			false,
		);
		// A sighted reader sees what Off, On and Large are of: the guitar, named by its tooltip,
		// and by a word for a screen with no tooltip (drawn there only: the browser suite checks);
		// both hidden from a screen reader, which hears the group's own name.
		const caption = group?.querySelector("[data-caption]");
		expect(caption?.getAttribute("aria-hidden")).toBe("true");
		expect(caption?.getAttribute("title")).toBe("Guitar diagrams");
		expect(caption?.querySelector(".i-ph-guitar")).not.toBeNull();
		expect(caption?.textContent?.trim()).toBe("Diagrams");
		expect(caption?.querySelector("[data-caption-word]")?.textContent).toBe("Diagrams");
		// No button is left of the old switch.
		expect(
			[...doc.querySelectorAll("main button")].filter((b) => /diagrams/i.test(b.textContent ?? "")),
		).toEqual([]);
		const spelling = doc.querySelector('[role="radiogroup"][aria-label="Chord spelling"]');
		expect(spelling?.parentElement?.contains(group ?? null)).toBe(true);
		const score = doc.querySelector("main barmark-score");
		expect(score?.hasAttribute("chord-diagrams")).toBe(false);
		expect(score?.querySelector("template")?.innerHTML).not.toContain(`class="bm-diagrams"`);
		expect(score?.parentElement?.classList.contains("barmark-diagrams-large")).toBe(false);
	});
	test("the view and the spelling have no caption: they look as they did", () => {
		for (const name of ["View", "Chord spelling"])
			expect(
				doc.querySelector(`[role="radiogroup"][aria-label="${name}"] [data-caption]`),
			).toBeNull();
	});
	test("has a title, canonical URL and Open Graph tags", () => {
		expect(doc.title).toBe("Barmark: plain-text chord charts");
		expect(doc.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(
			"https://www.barmark.dev/",
		);
		expect(doc.querySelector('meta[property="og:title"]')).not.toBeNull();
		expect(doc.querySelector('meta[property="og:description"]')).not.toBeNull();
		expect(doc.querySelector('meta[name="description"]')).not.toBeNull();
	});
	test("no inline styles outside the chart", () => {
		const styled = [...doc.querySelectorAll("[style]")].filter(
			(el) => !el.closest("barmark-chart, barmark-score"),
		);
		expect(styled.map((el) => el.outerHTML.slice(0, 80))).toEqual([]);
	});
});

describe("the examples", () => {
	const group = () => doc.querySelector('main [role="group"][aria-label="Examples"]');
	test("a control flips through them: Previous and Next, the title and its place", () => {
		const buttons = [...(group()?.querySelectorAll("button") ?? [])];
		expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
			"Previous example",
			"Next example",
		]);
		expect(buttons.map((b) => b.getAttribute("type"))).toEqual(["button", "button"]);
		const status = group()?.querySelector('[role="status"]');
		expect(status?.textContent?.replace(/\s+/g, " ").trim()).toBe(
			`"Greensleeves" ${1} of ${EXAMPLES.length}`,
		);
	});
	test("the default is Greensleeves, credited as public domain", () => {
		expect(EXAMPLES[0]?.id).toBe("greensleeves");
		const credit = doc.querySelector("[data-credit]")?.textContent?.replace(/\s+/g, " ");
		expect(credit).toContain("traditional English tune");
		expect(credit).toContain("public domain");
	});
});

describe("links", () => {
	test("no rel=noopener on links that open in the same tab", () => {
		for (const path of ALL_PAGES) {
			const stray = [...page(path).querySelectorAll('a[rel~="noopener"]:not([target])')];
			expect(stray.map((a) => a.getAttribute("href"))).toEqual([]);
		}
	});
});
