/**
 * Accessibility repairs from the 2026-12-07 audit (ids A1–A15), checked in Chromium:
 * forced colours by computed style, the rest by roles, names and tab stops.
 */
import { expect, type Locator, type Page, test } from "@playwright/test";

/** A system colour as the browser resolves it now, e.g. "Highlight" → "rgb(…)". */
const systemColour = (page: Page, colour: string) =>
	page.evaluate((c) => {
		const probe = document.createElement("div");
		probe.style.backgroundColor = c;
		document.body.append(probe);
		const resolved = getComputedStyle(probe).backgroundColor;
		probe.remove();
		return resolved;
	}, colour);

const style = (loc: Locator, prop: "backgroundColor" | "color") =>
	loc.evaluate((el, p) => getComputedStyle(el)[p], prop);

test.describe("A1: icons stay visible in forced colours", () => {
	test.beforeEach(async ({ page }) => {
		await page.emulateMedia({ forcedColors: "active" });
		await page.goto("/");
	});

	test("the example controls' icons are drawn in their control's text colour", async ({ page }) => {
		const buttons = [
			page.getByRole("button", { name: "Previous example" }),
			page.getByRole("button", { name: "Next example" }),
			page.getByRole("button", { name: /^Key:/ }),
			page.getByRole("button", { name: "Guitar diagrams" }),
		];
		for (const button of buttons) {
			const icon = button.locator('[class*="i-ph-"]').first();
			const drawn = await style(icon, "backgroundColor");
			const text = await style(button, "color");
			const ground = await systemColour(page, "Canvas");
			expect({ icon: await button.getAttribute("aria-label"), drawn }).toEqual({
				icon: await button.getAttribute("aria-label"),
				drawn: text,
			});
			expect(drawn).not.toBe(ground);
		}
	});

	test("the key menu's check shows which key is chosen", async ({ page }) => {
		await page.getByRole("button", { name: /^Key:/ }).click();
		const checked = page.getByRole("menuitemradio", { checked: true });
		const check = checked.locator(".i-ph-check");
		expect(await style(check, "backgroundColor")).toBe(await style(checked, "color"));
	});
});

test.describe("A4: a chosen option shows in forced colours", () => {
	test("the view, the spelling and the guitar switch use Highlight when chosen", async ({
		page,
	}) => {
		await page.emulateMedia({ forcedColors: "active" });
		await page.goto("/");
		const highlight = await systemColour(page, "Highlight");
		const highlightText = await systemColour(page, "HighlightText");
		const label = (name: string) =>
			page.locator("label", { has: page.getByRole("radio", { name }) });
		expect(await style(label("Grid"), "backgroundColor")).toBe(highlight);
		expect(await style(label("Grid"), "color")).toBe(highlightText);
		expect(await style(label("Score"), "backgroundColor")).not.toBe(highlight);
		expect(await style(label("Names"), "backgroundColor")).toBe(highlight);
		expect(await style(label("Roman"), "backgroundColor")).not.toBe(highlight);
		const diagrams = page.getByRole("button", { name: "Guitar diagrams" });
		expect(await style(diagrams, "backgroundColor")).not.toBe(highlight);
		await diagrams.click();
		await expect(diagrams).toHaveAttribute("aria-pressed", "true");
		expect(await style(diagrams, "backgroundColor")).toBe(highlight);
		expect(await style(diagrams, "color")).toBe(highlightText);
		expect(await style(diagrams.locator(".i-ph-guitar"), "backgroundColor")).toBe(highlightText);
		// Left to forcing, the browser draws its Canvas backplate behind the text and hides it.
		for (const chosen of [label("Grid"), label("Names"), diagrams])
			expect(await chosen.evaluate((el) => getComputedStyle(el).forcedColorAdjust)).toBe("none");
	});

	test("the guide's chosen category uses Highlight", async ({ page }) => {
		await page.emulateMedia({ forcedColors: "active" });
		await page.goto("/syntax");
		const highlight = await systemColour(page, "Highlight");
		const all = page.getByRole("button", { name: "All", exact: true });
		await expect(all).toHaveAttribute("aria-pressed", "true");
		expect(await style(all, "backgroundColor")).toBe(highlight);
		expect(await style(page.getByRole("button", { name: "chords" }), "backgroundColor")).not.toBe(
			highlight,
		);
	});

	test("without forced colours nothing changes: the chosen view is the accent", async ({
		page,
	}) => {
		await page.goto("/");
		const grid = page.locator("label", { has: page.getByRole("radio", { name: "Grid" }) });
		const accent = page.getByRole("link", { name: "Read the syntax" });
		expect(await style(grid, "backgroundColor")).toBe(await style(accent, "backgroundColor"));
	});
});

test.describe("A2: the error page", () => {
	test("a missing page has a title, a main landmark and a way home", async ({ page }) => {
		const response = await page.goto("/no-such-page");
		expect(response?.status()).toBe(404);
		await expect(page).toHaveTitle(/not found/i);
		const main = page.getByRole("main");
		await expect(main).toHaveCount(1);
		await expect(main.getByRole("heading", { level: 1 })).toHaveText(/not found/i);
		await expect(main.getByRole("link", { name: /home/i })).toHaveAttribute("href", "/");
		await expect(page.getByRole("navigation", { name: "Site" })).toBeVisible();
	});
});

/** Every box on the page that scrolls sideways or is marked as a scrolling region. */
const boxes = (page: Page, selector: string) =>
	page.evaluate(
		(sel) =>
			[...document.querySelectorAll(sel)].map((el) => ({
				overflows: el.scrollWidth > el.clientWidth + 1,
				tabindex: el.getAttribute("tabindex"),
				role: el.getAttribute("role"),
				name: el.getAttribute("aria-label"),
			})),
		selector,
	);

/** A box that scrolls is a named, focusable region; one that does not is neither. */
function expectRegions(found: Awaited<ReturnType<typeof boxes>>) {
	for (const box of found)
		if (box.overflows) {
			expect(box).toMatchObject({ tabindex: "0", role: "region" });
			expect(box.name ?? "").not.toBe("");
		} else expect(box).toMatchObject({ tabindex: null, role: null, name: null });
}

test.describe("A3: boxes that scroll sideways can be reached and are named", () => {
	test("Get Started's code windows at 390 px", async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 900 });
		await page.goto("/get-started");
		const scroll = "[data-window-scroll]";
		await expect(page.locator(`${scroll}[role=region]`).first()).toBeAttached();
		const found = await boxes(page, scroll);
		expect(found.filter((b) => b.overflows).length).toBeGreaterThan(5);
		expectRegions(found);
		await expect(page.getByRole("region", { name: "Terminal" }).first()).toHaveAttribute(
			"tabindex",
			"0",
		);
	});

	test("at 1280 px a window that fits is not a tab stop or a landmark", async ({ page }) => {
		await page.goto("/get-started");
		await expect(page.locator("[data-window-scroll]").first()).toBeAttached();
		const found = await boxes(page, "[data-window-scroll]");
		expect(found.some((b) => !b.overflows)).toBe(true);
		expectRegions(found);
	});

	test("the guide's examples at 320 px", async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 900 });
		await page.goto("/syntax");
		await expect(page.locator("pre[data-example-source][role=region]").first()).toBeAttached();
		const found = await boxes(page, "pre[data-example-source], [data-rendered]");
		expect(found.filter((b) => b.overflows).length).toBeGreaterThan(5);
		expectRegions(found);
	});

	test("Try It's canonical text turns into a region when a line grows, and back", async ({
		page,
	}) => {
		await page.goto(`/try?q=${encodeURIComponent("| G | C |")}`);
		const canonical = page.locator("[data-canonical]");
		await expect(canonical).not.toHaveAttribute("role", "region");
		await page.getByLabel("Barmark to read").fill(`| ${"Cmaj7 | ".repeat(60)}`);
		await expect(canonical).toHaveAttribute("role", "region");
		await expect(canonical).toHaveAttribute("tabindex", "0");
		await expect(canonical).toHaveAttribute("aria-label", "Canonical");
		await page.getByLabel("Barmark to read").fill("| G | C |");
		await expect(canonical).not.toHaveAttribute("role", "region");
		await expect(canonical).not.toHaveAttribute("tabindex", /.*/);
	});
});

test.describe("A9: the Step below links are big enough to hit", () => {
	for (const width of [1280, 390])
		test(`at ${width} px each is at least 24 px tall`, async ({ page }) => {
			await page.setViewportSize({ width, height: 900 });
			await page.goto("/get-started");
			const links = page.getByRole("link", { name: "Step below" });
			expect(await links.count()).toBeGreaterThan(5);
			for (const box of await links.evaluateAll((all) =>
				all.map((a) => a.getBoundingClientRect().height),
			))
				expect(box).toBeGreaterThanOrEqual(24);
		});
});

test.describe("A15: Try It's problems are in words and describe the box", () => {
	const box = (page: Page) => page.getByLabel("Barmark to read");

	test("an error in a chart", async ({ page }) => {
		await page.goto(`/try?q=${encodeURIComponent("| G | Cxq |")}`);
		const problems = page.locator("#try-problems");
		await expect(problems).toHaveText('Error on line 1: Cxq: cannot read "xq"');
		await expect(box(page)).toHaveAttribute("aria-describedby", "try-problems");
		await expect(box(page)).toHaveAttribute("aria-invalid", "true");
		await expect(box(page)).toHaveAccessibleDescription(/Error on line 1/);
	});

	test("a warning describes the box but does not make it invalid", async ({ page }) => {
		await page.goto(`/try?q=${encodeURIComponent("## Verse 2x\n| G | C |")}`);
		await expect(page.locator("#try-problems")).toHaveText(
			"Warning on line 1: a section repeat is written x N",
		);
		await expect(box(page)).toHaveAttribute("aria-describedby", "try-problems");
		await expect(box(page)).not.toHaveAttribute("aria-invalid", /.*/);
	});

	test("a chord that cannot be read", async ({ page }) => {
		await page.goto(`/try?q=${encodeURIComponent("Cmaj7(")}`);
		await expect(page.locator("#try-problems")).toHaveText(/cannot read/);
		await expect(box(page)).toHaveAttribute("aria-invalid", "true");
	});

	test("a clean chord has no description and is valid", async ({ page }) => {
		await page.goto(`/try?q=${encodeURIComponent("Cmaj7")}`);
		await expect(page.locator("#try-problems")).toHaveCount(0);
		await expect(box(page)).not.toHaveAttribute("aria-describedby", /.*/);
		await expect(box(page)).not.toHaveAttribute("aria-invalid", /.*/);
	});
});
