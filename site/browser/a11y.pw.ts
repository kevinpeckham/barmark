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

const style = (loc: Locator, prop: "backgroundColor" | "color" | "outlineColor") =>
	loc.evaluate((el, p) => getComputedStyle(el)[p], prop);

/** The WCAG contrast of two CSS colours, resolved by the page (system colours, oklab, rgb). */
const contrast = (page: Page, a: string, b: string) =>
	page.evaluate(
		([x, y]) => {
			const canvas = document.createElement("canvas");
			canvas.width = canvas.height = 1;
			const g = canvas.getContext("2d", { willReadFrequently: true });
			if (!g) throw new Error("no canvas");
			const rgb = (c: string) => {
				g.clearRect(0, 0, 1, 1);
				g.fillStyle = c;
				g.fillRect(0, 0, 1, 1);
				return [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)];
			};
			const lum = (c: number[]) => {
				const [r, gr, bl] = c.map((v) => {
					const s = v / 255;
					return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
				});
				return 0.2126 * (r ?? 0) + 0.7152 * (gr ?? 0) + 0.0722 * (bl ?? 0);
			};
			const [hi, lo] = [lum(rgb(x)), lum(rgb(y))].sort((m, n) => n - m);
			return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
		},
		[a, b],
	);

/** The guitar diagrams' choice, and one of its options. */
const diagramGroup = (page: Page) => page.getByRole("radiogroup", { name: "Guitar diagrams" });
const diagramRadio = (page: Page, name: "Off" | "On" | "Large") =>
	diagramGroup(page).getByRole("radio", { name, exact: true });

/** Chooses an option, repeated until the page's script has run and the home page's chart has its strip. */
const chooseDiagrams = (page: Page, name: "On" | "Large") =>
	expect(async () => {
		await diagramRadio(page, name).click();
		await expect
			.poll(
				() =>
					page.evaluate(
						() =>
							!!document
								.querySelector("main barmark-score")
								?.shadowRoot?.querySelector(".bm-diagrams"),
					),
				{ timeout: 1_000 },
			)
			.toBe(true);
	}).toPass({ timeout: 15_000 });

/** Tabs (from the top of the page) until `target` has focus, so :focus-visible applies. */
async function tabTo(page: Page, target: Locator) {
	await page.locator("body").press("Home");
	for (let i = 0; i < 80; i++) {
		await page.keyboard.press("Tab");
		if (await target.evaluate((el) => el === document.activeElement)) return;
	}
	throw new Error("never reached by Tab");
}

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
		// The guitar diagrams' caption is no button: its icon is drawn in the caption's text colour.
		const caption = diagramGroup(page).locator("[data-caption]");
		const drawn = await style(caption.locator(".i-ph-guitar"), "backgroundColor");
		expect(drawn).toBe(await style(caption, "color"));
		expect(drawn).not.toBe(await systemColour(page, "Canvas"));
	});

	test("an icon in neither a link nor a button is drawn in the text colour", async ({ page }) => {
		await page.goto("/syntax");
		const glass = page.locator(".i-ph-magnifying-glass");
		const drawn = await style(glass, "backgroundColor");
		expect(drawn).toBe(await systemColour(page, "CanvasText"));
		expect(drawn).not.toBe(await systemColour(page, "Canvas"));
	});

	test("the key menu's check shows which key is chosen", async ({ page }) => {
		await page.getByRole("button", { name: /^Key:/ }).click();
		const checked = page.getByRole("menuitemradio", { checked: true });
		const check = checked.locator(".i-ph-check");
		expect(await style(check, "backgroundColor")).toBe(await style(checked, "color"));
	});
});

test.describe("A4: a chosen option shows in forced colours", () => {
	test("the view, the spelling and the guitar diagrams use Highlight when chosen", async ({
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
		const diagram = (name: "Off" | "On" | "Large") => diagramRadio(page, name).locator("xpath=..");
		expect(await style(diagram("Off"), "backgroundColor")).toBe(highlight);
		expect(await style(diagram("Large"), "backgroundColor")).not.toBe(highlight);
		await chooseDiagrams(page, "Large");
		await expect(diagramRadio(page, "Large")).toBeChecked();
		expect(await style(diagram("Large"), "backgroundColor")).toBe(highlight);
		expect(await style(diagram("Large"), "color")).toBe(highlightText);
		expect(await style(diagram("Off"), "backgroundColor")).not.toBe(highlight);
		// Left to forcing, the browser draws its Canvas backplate behind the text and hides it.
		for (const chosen of [label("Grid"), label("Names"), diagram("Large")])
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

test.describe("A4: a chosen control's focus ring shows in forced colours", () => {
	for (const colorScheme of ["light", "dark"] as const) {
		test(`${colorScheme} palette: the inset ring on a chosen option, the guitar diagrams' too`, async ({
			page,
		}) => {
			await page.emulateMedia({ forcedColors: "active", colorScheme });
			await page.goto("/");
			const canvas = await systemColour(page, "Canvas");
			// Grid, Names and Large are chosen: their ring is inset, on the Highlight fill.
			await chooseDiagrams(page, "Large");
			for (const name of ["Grid", "Names", "Large"]) {
				const radio = page.getByRole("radio", { name });
				await tabTo(page, radio);
				const label = page.locator("label", { has: radio });
				const ring = await style(label, "outlineColor");
				const fill = await style(label, "backgroundColor");
				expect({ name, ratio: await contrast(page, ring, fill) }).toEqual({
					name,
					ratio: expect.any(Number),
				});
				expect(await contrast(page, ring, fill)).toBeGreaterThanOrEqual(3);
			}
			// An unchosen option's inset ring sits on the page's Canvas.
			const regular = diagramRadio(page, "On");
			await regular.focus();
			const ring = await style(regular.locator("xpath=.."), "outlineColor");
			expect(await contrast(page, ring, canvas)).toBeGreaterThanOrEqual(3);
		});

		test(`${colorScheme} palette: a pressed category chip's ring`, async ({ page }) => {
			await page.emulateMedia({ forcedColors: "active", colorScheme });
			await page.goto("/syntax");
			const all = page.getByRole("button", { name: "All", exact: true });
			await expect(all).toHaveAttribute("aria-pressed", "true");
			await tabTo(page, all);
			const ring = await style(all, "outlineColor");
			expect(await contrast(page, ring, await systemColour(page, "Canvas"))).toBeGreaterThanOrEqual(
				3,
			);
		});
	}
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

	test("a long missing path wraps at 390 px instead of running off the page", async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 900 });
		await page.goto(`/${"a".repeat(120)}`);
		const path = page.getByRole("main").locator("code");
		await expect(path).toContainText("a".repeat(120));
		const box = await path.boundingBox();
		expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
			390,
		);
	});
});

/**
 * The boxes under `selector` whose mark disagrees with their overflow: a box
 * that scrolls sideways is a named, focusable group; one that fits is none of
 * those. [] when every box is right. Reads after the page's fonts have loaded,
 * since a font swap changes what overflows.
 */
const wrongMarks = (page: Page, selector: string) =>
	page.evaluate(async (sel) => {
		await document.fonts.ready;
		return [...document.querySelectorAll(sel)].flatMap((el, i) => {
			const overflows = el.scrollWidth > el.clientWidth + 1;
			const mark = {
				tabindex: el.getAttribute("tabindex"),
				role: el.getAttribute("role"),
				named: !!el.getAttribute("aria-label"),
			};
			const right = overflows
				? mark.tabindex === "0" && mark.role === "group" && mark.named
				: mark.tabindex === null && mark.role === null && !mark.named;
			return right ? [] : [{ i, overflows, ...mark }];
		});
	}, selector);

const overflowing = (page: Page, selector: string) =>
	page.evaluate(
		(sel) =>
			[...document.querySelectorAll(sel)].filter((el) => el.scrollWidth > el.clientWidth + 1)
				.length,
		selector,
	);

test.describe("A3: boxes that scroll sideways can be reached and are named", () => {
	test("Get Started's code windows at 390 px", async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 900 });
		await page.goto("/get-started");
		const scroll = "[data-window-scroll]";
		await expect.poll(() => wrongMarks(page, scroll)).toEqual([]);
		expect(await overflowing(page, scroll)).toBeGreaterThan(5);
		await expect(page.getByRole("group", { name: "Terminal" }).first()).toHaveAttribute(
			"tabindex",
			"0",
		);
		// Not landmarks: twenty regions would flood landmark navigation.
		await expect(page.locator(`${scroll}[role=region]`)).toHaveCount(0);
	});

	test("at 1280 px a window that fits is not a tab stop or a landmark", async ({ page }) => {
		await page.goto("/get-started");
		const scroll = "[data-window-scroll]";
		await expect.poll(() => wrongMarks(page, scroll)).toEqual([]);
		const fits = await page.evaluate(
			(sel) =>
				[...document.querySelectorAll(sel)].some((el) => el.scrollWidth <= el.clientWidth + 1),
			scroll,
		);
		expect(fits).toBe(true);
	});

	test("the marks follow the fonts when they arrive late", async ({ page }) => {
		await page.route(/\.(woff2?|otf)(\?.*)?$/, async (route) => {
			await new Promise((done) => setTimeout(done, 2500));
			await route.continue();
		});
		await page.setViewportSize({ width: 390, height: 900 });
		await page.goto("/get-started");
		await expect
			.poll(() => wrongMarks(page, "[data-window-scroll]"), { timeout: 10_000 })
			.toEqual([]);
	});

	test("the guide's examples at 320 px, named by their row", async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 900 });
		await page.goto("/syntax");
		const boxes = "pre[data-example-source], [data-rendered]";
		await expect.poll(() => wrongMarks(page, boxes)).toEqual([]);
		expect(await overflowing(page, boxes)).toBeGreaterThan(5);
		const names = await page
			.locator("pre[data-example-source][role=group]")
			.evaluateAll((all) => all.map((el) => el.getAttribute("aria-label")));
		for (const name of names) expect(name).toMatch(/^Example: [a-z][a-z0-9 ]+$/);
	});

	test("a focused box shows the site's accent ring inside its window", async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 900 });
		await page.goto("/get-started");
		const box = page.getByRole("group", { name: "Terminal" }).first();
		await expect(box).toHaveAttribute("tabindex", "0");
		await tabTo(page, box);
		const ring = await box.evaluate((el) => {
			const cs = getComputedStyle(el);
			return {
				style: cs.outlineStyle,
				width: Number.parseFloat(cs.outlineWidth),
				offset: Number.parseFloat(cs.outlineOffset),
				colour: cs.outlineColor,
			};
		});
		const accent = await style(
			page.getByRole("navigation", { name: "Site" }).getByRole("link", { name: "barmark" }),
			"color",
		);
		expect(ring).toMatchObject({ style: "solid", colour: accent });
		// The window clips what is outside it, so the ring sits inside the box.
		expect(ring.offset).toBeLessThanOrEqual(-ring.width);
	});

	test("Try It's canonical text turns into a group when a line grows, and back", async ({
		page,
	}) => {
		await page.goto(`/try?q=${encodeURIComponent("| G | C |")}`);
		const canonical = page.locator("[data-canonical]");
		await expect(canonical).not.toHaveAttribute("role", /.*/);
		await page.getByLabel("Barmark to read").fill(`| ${"Cmaj7 | ".repeat(60)}`);
		await expect(canonical).toHaveAttribute("role", "group");
		await expect(canonical).toHaveAttribute("tabindex", "0");
		await expect(canonical).toHaveAttribute("aria-label", "Canonical");
		await page.getByLabel("Barmark to read").fill("| G | C |");
		await expect(canonical).not.toHaveAttribute("role", /.*/);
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
		await expect(box(page)).toHaveAccessibleDescription(/Error on line 1/);
		// No aria-invalid: in a live editor it flips on nearly every keystroke.
		await expect(box(page)).not.toHaveAttribute("aria-invalid", /.*/);
	});

	test("a warning describes the box", async ({ page }) => {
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
		await expect(box(page)).toHaveAttribute("aria-describedby", "try-problems");
		await expect(box(page)).not.toHaveAttribute("aria-invalid", /.*/);
	});

	test("a clean chord has no description", async ({ page }) => {
		await page.goto(`/try?q=${encodeURIComponent("Cmaj7")}`);
		await expect(page.locator("#try-problems")).toHaveCount(0);
		await expect(box(page)).not.toHaveAttribute("aria-describedby", /.*/);
		await expect(box(page)).not.toHaveAttribute("aria-invalid", /.*/);
	});
});

test.describe("A16: typing in Try It is quiet until the reader pauses", () => {
	test("one live region, spoken once after a pause, while the reading shows at once", async ({
		page,
	}) => {
		await page.goto(`/try?q=${encodeURIComponent("| G | C |")}`);
		const box = page.getByLabel("Barmark to read");
		// In the page's main: SvelteKit's own route announcer sits outside it.
		const regions = page.locator("main :is([aria-live], [role=status], [role=alert])");
		await expect(regions).toHaveCount(1);
		const live = regions.first();
		await expect(live).toHaveText("a chart, no problems");
		// Every text the live region takes, from here on.
		await live.evaluate((el) => {
			const seen: string[] = [];
			(window as unknown as { spoken: string[] }).spoken = seen;
			new MutationObserver(() => seen.push(el.textContent?.trim() ?? "")).observe(el, {
				childList: true,
				characterData: true,
				subtree: true,
			});
		});
		// Typed over the whole text, so there is no empty box to pause on before the first key.
		await box.press("ControlOrMeta+a");
		await box.pressSequentially("| G | Cxq |", { delay: 40 });
		// Shown at once: the problem is on the page before any pause.
		await expect(page.locator("#try-problems")).toHaveText(/Error on line 1/, { timeout: 300 });
		const spoken = () => page.evaluate(() => (window as unknown as { spoken: string[] }).spoken);
		expect(await spoken()).toEqual([]);
		await expect.poll(spoken).toEqual(["a chart, 1 problem"]);
	});
});

test.describe("A16: the pause is the typing's, not the summary's", () => {
	test("typing that leaves the summary as it is still waits for the keys to stop", async ({
		page,
	}) => {
		await page.goto(`/try?q=${encodeURIComponent("C")}`);
		const live = page.locator("main [aria-live]");
		await expect(live).toHaveText(/^C: /);
		await live.evaluate((el) => {
			const seen: string[] = [];
			(window as unknown as { spoken: string[] }).spoken = seen;
			new MutationObserver(() => seen.push(el.textContent?.trim() ?? "")).observe(el, {
				childList: true,
				characterData: true,
				subtree: true,
			});
		});
		const box = page.getByLabel("Barmark to read");
		// The summary changes once, here, then stays "a chart, no problems" while the words go in.
		await box.fill("| G | C |");
		await box.press("End");
		await box.pressSequentially("\nwords to sing along the way", { delay: 60 });
		const spoken = () => page.evaluate(() => (window as unknown as { spoken: string[] }).spoken);
		// About 1.7 s of keys, far past the 700 ms pause: nothing was said while they went on.
		expect(await spoken()).toEqual([]);
		await expect.poll(async () => (await spoken()).length).toBe(1);
		await page.waitForTimeout(1000);
		expect(await spoken()).toHaveLength(1);
	});
});

test.describe("A17: a control set aside says why, in text a keyboard reaches", () => {
	/** Presses the page's Score view, repeated until the page's script has run and it is checked. */
	const pressScore = (page: Page, scope = "main") =>
		expect(async () => {
			const radio = page.locator(scope).getByRole("radio", { name: "Score" }).first();
			await radio.click();
			await expect(radio).toBeChecked({ timeout: 1_000 });
		}).toPass({ timeout: 15_000 });

	/** A control set aside: still a tab stop, marked disabled, described by its reason. */
	async function setAside(page: Page, control: Locator, reason: RegExp) {
		await expect(control).toHaveAttribute("aria-disabled", "true");
		await expect(control).not.toHaveAttribute("disabled", /.*/);
		await expect(control).toHaveAccessibleDescription(reason);
		const described = (await control.getAttribute("aria-describedby")) ?? "";
		expect(described).not.toBe("");
		// The reason is text in the page, not a title.
		await expect(page.locator(`[id="${described}"]`)).toHaveText(reason);
		await tabTo(page, control);
	}

	test("home: Guitar diagrams under Score", async ({ page }) => {
		await page.goto("/");
		await pressScore(page);
		const off = diagramRadio(page, "Off");
		await setAside(page, off, /switch to Grid/);
		for (const name of ["On", "Large"] as const)
			await expect(diagramRadio(page, name)).toHaveAccessibleDescription(/switch to Grid/);
		// It does nothing, by click or by key (force: Playwright waits for an enabled control):
		// each of these would change the choice if it were not held.
		await diagramRadio(page, "Large").click({ force: true });
		await expect(off).toBeChecked();
		await off.focus();
		await off.press("ArrowRight");
		await expect(off).toBeChecked();
		await expect(diagramRadio(page, "On")).not.toBeChecked();
		await off.press("ArrowLeft");
		await expect(off).toBeChecked();
		await expect(diagramRadio(page, "Large")).not.toBeChecked();
		// Nor is the chart asked for diagrams.
		await expect(page.locator("main barmark-score")).not.toHaveAttribute("chord-diagrams");
		// Grid brings it back, with no reason left on it.
		await page.getByRole("radio", { name: "Grid" }).click();
		await expect(off).not.toHaveAttribute("aria-disabled", /.*/);
		await expect(off).not.toHaveAttribute("aria-describedby", /.*/);
		await diagramRadio(page, "Large").click();
		await expect(diagramRadio(page, "Large")).toBeChecked();
	});

	test("home: the chord spelling under Score", async ({ page }) => {
		await page.goto("/");
		await pressScore(page);
		const spelling = page.getByRole("radiogroup", { name: "Chord spelling" });
		const names = spelling.getByRole("radio", { name: "Names" });
		await setAside(page, names, /switch to Grid/);
		await expect(spelling.getByRole("radio", { name: "Roman" })).toHaveAccessibleDescription(
			/switch to Grid/,
		);
		// The pointer gets the reason, not an option's own tooltip.
		for (const name of ["Names", "Nashville", "Roman"])
			await expect(spelling.getByRole("radio", { name }).locator("xpath=..")).not.toHaveAttribute(
				"title",
				/.*/,
			);
		// Neither a click nor an arrow key changes it.
		await spelling.getByRole("radio", { name: "Roman" }).click({ force: true });
		await expect(names).toBeChecked();
		await names.focus();
		await names.press("ArrowRight");
		await expect(names).toBeChecked();
		await page.getByRole("radio", { name: "Grid" }).click();
		await expect(names).not.toHaveAttribute("aria-disabled", /.*/);
		await spelling.getByRole("radio", { name: "Roman" }).click();
		await expect(spelling.getByRole("radio", { name: "Roman" })).toBeChecked();
	});

	/** The opacity an element is drawn at: its own times every ancestor's. */
	const drawnAt = (loc: Locator) =>
		loc.evaluate((el) => {
			let o = 1;
			for (let e: Element | null = el; e; e = e.parentElement)
				o *= Number(getComputedStyle(e).opacity);
			return o;
		});

	test("set aside, a control stays dimmed but its focus ring is at full strength", async ({
		page,
	}) => {
		await page.goto("/");
		await pressScore(page);
		// The guitar diagrams' chosen option: its ring is its label's, inset, and full strength;
		// the caption and the other options are dimmed.
		const off = diagramRadio(page, "Off");
		await tabTo(page, off);
		const chosen = off.locator("xpath=..");
		expect(await chosen.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
		expect(await drawnAt(chosen)).toBe(1);
		const group = diagramGroup(page);
		expect(await drawnAt(group.locator("[data-caption]"))).toBeLessThanOrEqual(0.4);
		expect(await drawnAt(group.getByText("On"))).toBeLessThanOrEqual(0.4);
		// An unchecked radio's ring is its label's, inset.
		const spelling = page.getByRole("radiogroup", { name: "Chord spelling" });
		await tabTo(page, spelling.getByRole("radio", { name: "Names" }));
		const roman = spelling.getByRole("radio", { name: "Roman" });
		await roman.focus();
		const label = page.locator("label", { has: page.getByRole("radio", { name: "Roman" }) });
		expect(await label.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
		expect(await drawnAt(label)).toBe(1);
		expect(await drawnAt(label.getByText("Roman"))).toBeLessThanOrEqual(0.4);
	});

	test("Try It: Guitar diagrams under Score", async ({ page }) => {
		await page.goto(`/try?q=${encodeURIComponent("| D | A |")}`);
		await pressScore(page, "[data-reading]");
		const off = diagramRadio(page, "Off");
		await setAside(page, off, /switch to Grid/);
		await diagramRadio(page, "On").click({ force: true });
		await expect(off).toBeChecked();
	});
});

test.describe("A19: a printed page is its content, dark on white", () => {
	test.beforeEach(async ({ page }) => {
		await page.emulateMedia({ media: "print" });
	});

	/** The visible elements under `selector`, by the browser's own reckoning. */
	const shown = (page: Page, selector: string) =>
		page.evaluate(
			(sel) => [...document.querySelectorAll(sel)].filter((el) => el.checkVisibility()).length,
			selector,
		);

	for (const path of ["/", "/syntax", "/get-started", "/try", "/packages/render"])
		test(`${path}: no navigation, footer or controls; the page on white`, async ({ page }) => {
			await page.goto(path);
			expect(await shown(page, 'nav[aria-label="Site"]')).toBe(0);
			expect(await shown(page, "main button, main [role=radiogroup], main input")).toBe(0);
			const body = page.locator("body");
			expect(await body.evaluate((el) => getComputedStyle(el).backgroundImage)).toBe("none");
			expect(await contrast(page, await style(body, "color"), "#fff")).toBeGreaterThanOrEqual(7);
			expect(
				await contrast(page, await style(body, "backgroundColor"), "#fff"),
			).toBeLessThanOrEqual(1.01);
			// The content stays.
			await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
		});

	test("the footer's licences and Verovio's credit print, dark and whole", async ({ page }) => {
		// The home page shows a score, engraved by the modified Verovio the footer credits.
		await page.goto("/");
		const footer = page.locator("body footer");
		await expect(footer).toBeVisible();
		for (const words of [
			"MIT",
			"CC BY 4.0",
			"scores engraved by a modified build of Verovio © Laurent Pugin and others",
			"LGPL-3.0",
		])
			await expect(footer).toContainText(words);
		expect(await footer.evaluate((el) => Number(getComputedStyle(el).opacity))).toBe(1);
		expect(await contrast(page, await style(footer, "color"), "#fff")).toBeGreaterThanOrEqual(7);
		const link = footer.getByRole("link", { name: "LGPL-3.0" });
		expect(await contrast(page, await style(link, "color"), "#fff")).toBeGreaterThanOrEqual(7);
	});

	test("a code window prints dark on white, whole, and not split across pages", async ({
		page,
	}) => {
		await page.goto("/get-started");
		const window = page.locator("section.device-window").first();
		const code = window.locator("pre");
		expect(
			await contrast(page, await style(window, "backgroundColor"), "#fff"),
		).toBeLessThanOrEqual(1.01);
		expect(await contrast(page, await style(code, "color"), "#fff")).toBeGreaterThanOrEqual(7);
		const box = page.locator("[data-window-scroll]").first();
		expect(await box.evaluate((el) => getComputedStyle(el).overflowX)).toBe("visible");
		expect(await code.evaluate((el) => getComputedStyle(el).whiteSpace)).toBe("pre-wrap");
		expect(await window.evaluate((el) => getComputedStyle(el).breakInside)).toBe("avoid");
	});

	test("the guide's accent code prints dark", async ({ page }) => {
		await page.goto("/syntax");
		const syntax = page.locator("[data-row] code.text-accent").first();
		expect(await contrast(page, await style(syntax, "color"), "#fff")).toBeGreaterThanOrEqual(7);
	});

	test("a package page's README prints dark on white: headings, code and code blocks", async ({
		page,
	}) => {
		await page.goto("/packages/render");
		const readme = page.locator(".readme");
		for (const el of [
			readme.locator("h2").first(),
			readme.locator("th").first(),
			readme.locator("p code").first(),
			readme.locator("pre code").first(),
		])
			expect(await contrast(page, await style(el, "color"), "#fff")).toBeGreaterThanOrEqual(7);
		const block = readme.locator("pre").first();
		expect(await contrast(page, await style(block, "backgroundColor"), "#fff")).toBeLessThanOrEqual(
			1.01,
		);
		expect(await block.evaluate((el) => getComputedStyle(el).whiteSpace)).toBe("pre-wrap");
		const table = readme.locator("div.readme-scroll").first();
		expect(await table.evaluate((el) => getComputedStyle(el).overflowX)).toBe("visible");
	});

	test("the home page's section heading, accent on screen, prints dark", async ({ page }) => {
		await page.goto("/");
		const heading = page.getByRole("heading", { name: "Examples" });
		expect(await contrast(page, await style(heading, "color"), "#fff")).toBeGreaterThanOrEqual(7);
	});

	for (const path of ["/syntax", "/"])
		test(`${path}: a chart prints in the renderer's own print colours, dark on white`, async ({
			page,
		}) => {
			await page.goto(path);
			const host = page.locator("barmark-chart, barmark-score").first();
			expect(await host.evaluate((el) => getComputedStyle(el).breakInside)).toBe("avoid");
			const [ink, paper] = await host.evaluate((el) => {
				const chart = el.shadowRoot?.querySelector(".bm-chart");
				if (!chart) throw new Error("no chart");
				const cs = getComputedStyle(chart);
				return [cs.color, cs.backgroundColor];
			});
			expect(await contrast(page, ink ?? "", "#fff")).toBeGreaterThanOrEqual(7);
			// Paper: the renderer's own near-white print paper, or none (the page's white shows through).
			expect(await contrast(page, paper ?? "", "#fff")).toBeLessThanOrEqual(1.05);
		});

	test("on screen nothing changes", async ({ page }) => {
		await page.emulateMedia({ media: "screen" });
		await page.goto("/");
		await expect(page.getByRole("navigation", { name: "Site" })).toBeVisible();
		await expect(page.getByRole("button", { name: "Next example" })).toBeVisible();
	});
});
