import { beforeAll, describe, expect, test } from "bun:test";
import { ROWS } from "../src/lib/guide/rows.ts";
import { page } from "./built.ts";

let doc: Document;
beforeAll(() => {
	doc = page("try.html");
}, 120_000);

describe("/try, prerendered", () => {
	test("opens on Cø, read in full", () => {
		expect(doc.querySelector("textarea")?.textContent).toBe("Cø");
		const reading = doc.querySelector("[data-reading]")?.textContent ?? "";
		expect(reading).toContain("Cm7(b5)");
		expect(reading).toContain("C minor seven flat five");
		expect(reading).toContain("C:hdim7");
	});
	test("a screen reader hears a one-line summary, not the whole reading", () => {
		expect(doc.querySelector("[data-reading]")?.getAttribute("aria-live")).toBeNull();
		const live = [...doc.querySelectorAll("[aria-live]")];
		// One live region (A16): the guide's count is shown, not spoken, so typing is not announced twice.
		expect(live.map((el) => el.textContent?.trim())).toEqual(["Cm7(b5): C minor seven flat five"]);
		expect(doc.querySelector('[role="status"]')).toBeNull();
	});
	test("the guide's count is still shown", () => {
		expect(doc.querySelector("main")?.textContent).toContain(
			`Showing ${ROWS.filter((r) => r.category === "chords").length} of ${ROWS.length}`,
		);
	});
	test("draws the chord as one bar, without a bar number", () => {
		const chart = doc.querySelector("[data-reading] barmark-chart");
		expect(chart?.getAttribute("bar-numbers")).toBe("off");
		expect(chart?.querySelector("template[shadowrootmode=open]")).not.toBeNull();
	});
	test("draws Cø's guitar diagram above its bar, with no JavaScript", () => {
		const chart = doc.querySelector("[data-reading] barmark-chart");
		expect(chart?.getAttribute("chord-diagrams")).toBe("guitar");
		const shadow = chart?.querySelector("template")?.innerHTML ?? "";
		expect(shadow).toContain('class="bm-diagrams"');
		expect(shadow.match(/part="diagram"/g)?.length).toBe(1);
		expect(shadow).toContain('aria-label="C minor seven flat five: muted, 3, 4, 3, 4, muted"');
	});
	test("a chord has no diagram choice: that is a chart's; its own diagram is the regular size", () => {
		// Kept in the bar, so the bar wraps as it does for a chart, but hidden and out of reach.
		const choice = doc.querySelector("[data-diagram-choice]");
		expect(
			choice?.querySelector('[role="radiogroup"][aria-label="Guitar diagrams"]'),
		).not.toBeNull();
		expect(choice?.classList.contains("invisible")).toBe(true);
		expect(choice?.hasAttribute("inert")).toBe(true);
		const chart = doc.querySelector("[data-reading] barmark-chart");
		expect(chart?.parentElement?.classList.contains("barmark-diagrams-large")).toBe(false);
	});
	test("shows the chords rows of the guide, and no others", () => {
		const shown = [...doc.querySelectorAll("[data-row]")]
			.filter((r) => !r.hasAttribute("hidden"))
			.map((r) => r.getAttribute("data-row"));
		expect(shown.sort()).toEqual(
			ROWS.filter((r) => r.category === "chords")
				.map((r) => r.id)
				.sort(),
		);
	});
	test("offers the example chips", () => {
		const chips = [...doc.querySelectorAll("[data-example]")].map((b) => b.textContent?.trim());
		expect(chips).toEqual(["Cø", "C7b9/E", "{C E G}", "C:maj7", "| D | % | x2", "Gtr + Pno"]);
	});
});

describe("the nav", () => {
	test("links to Try It, after Syntax Guide", () => {
		const links = [...page("index.html").querySelectorAll("nav a")].map((a) => [
			a.getAttribute("href"),
			a.textContent?.trim(),
		]);
		const syntax = links.findIndex(([href]) => href === "/syntax");
		expect(links[syntax]).toEqual(["/syntax", "Syntax Guide"]);
		expect(links[syntax + 1]).toEqual(["/try", "Try It"]);
	});
});
