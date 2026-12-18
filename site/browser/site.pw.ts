import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { DIAGRAMS_LARGE } from "../src/lib/diagrams.ts";
import { EXAMPLES } from "../src/lib/examples.ts";

/** The text inside the first rendered chart's shadow root on the page. */
const chartText = (page: Page, scope = "main") =>
	page.evaluate(
		(selector) =>
			document.querySelector(`${selector} :is(barmark-chart, barmark-score)`)?.shadowRoot
				?.textContent ?? "",
		scope,
	);

/** The score's SVG text in the first <barmark-score> under `scope`, "" until one is drawn. */
const scoreText = (page: Page, scope = "main") =>
	page.evaluate(
		(selector) =>
			document
				.querySelector(`${selector} barmark-score`)
				?.shadowRoot?.querySelector(".bms-score svg")?.textContent ?? "",
		scope,
	);

/** The chord symbols the score's SVG draws, in order. */
const scoreChords = (page: Page) =>
	page.evaluate(() =>
		[
			...(document
				.querySelector("main barmark-score")
				?.shadowRoot?.querySelectorAll(".bms-score g.harm") ?? []),
		].map((g) => g.textContent?.replace(/\s+/g, "") ?? ""),
	);

/**
 * The chord names the grid draws, in order: not a melody's pitch names (`.bm-pitch`), nor the
 * copies in a bar's chord-notes box (`.bm-bar-notes`).
 */
const gridChords = (page: Page) =>
	page.evaluate(() =>
		[
			...(document
				.querySelector("main :is(barmark-chart, barmark-score)")
				?.shadowRoot?.querySelectorAll(".bm-chord:not(.bm-pitch, .bm-bar-notes *)") ?? []),
		].map((c) => c.textContent ?? ""),
	);

/**
 * Each guitar diagram's spoken label in the first chart under `scope`, in the
 * strip's order; null while the chart has no strip.
 */
const diagramLabels = (page: Page, scope = "main") =>
	page.evaluate((selector) => {
		const strip = document
			.querySelector(`${selector} :is(barmark-chart, barmark-score)`)
			?.shadowRoot?.querySelector(".bm-diagrams");
		return strip
			? [...strip.querySelectorAll(".bm-diagram [role=img]")].map(
					(d) => d.getAttribute("aria-label") ?? "",
				)
			: null;
	}, scope);

type DiagramOption = "Off" | "On" | "Large";
/** The page's guitar diagrams choice (the home page's render window, Try It's reading window). */
const diagramGroup = (page: Page) => page.getByRole("radiogroup", { name: "Guitar diagrams" });
const diagramRadio = (page: Page, name: DiagramOption) =>
	diagramGroup(page).getByRole("radio", { name, exact: true });

/** Chooses an option, repeated until the page's script has run and the chart draws (or drops) its strip. */
const chooseDiagrams = (page: Page, name: DiagramOption, scope = "main") =>
	expect(async () => {
		await diagramRadio(page, name).check();
		const strip = expect.poll(() => diagramLabels(page, scope), { timeout: 1_000 });
		await (name === "Off" ? strip.toBeNull() : strip.not.toBeNull());
	}).toPass({ timeout: 15_000 });

/** The first guitar diagram's drawn box, [width, height] in pixels, in the first chart under `scope`; null without one. */
const diagramBox = (page: Page, scope = "main") =>
	page.evaluate((selector) => {
		const svg = document
			.querySelector(`${selector} :is(barmark-chart, barmark-score)`)
			?.shadowRoot?.querySelector(".bm-diagrams .bm-diagram-svg");
		if (!svg) return null;
		const r = svg.getBoundingClientRect();
		return [r.width, r.height];
	}, scope);

/** CSS colours as sRGB bytes [r, g, b, a], whatever form the browser writes them in (rgb, oklab, color()). */
const toRgba = (page: Page, colors: string[]) =>
	page.evaluate((list) => {
		const canvas = document.createElement("canvas");
		canvas.width = canvas.height = 1;
		const ctx = canvas.getContext("2d");
		if (!ctx) throw new Error("no 2d canvas");
		return list.map((color) => {
			ctx.clearRect(0, 0, 1, 1);
			ctx.fillStyle = color;
			ctx.fillRect(0, 0, 1, 1);
			return [...ctx.getImageData(0, 0, 1, 1).data];
		});
	}, colors);

/** Waits until the page's script has run: the key menu opens only then. */
const hydrated = async (page: Page) => {
	const key = page.getByRole("button", { name: /^Key: / });
	await expect(async () => {
		await key.click();
		await expect(key).toHaveAttribute("aria-expanded", "true", { timeout: 1_000 });
	}).toPass({ timeout: 15_000 });
	await page.keyboard.press("Escape");
	await expect(key).toHaveAttribute("aria-expanded", "false");
};

/**
 * Holds back the built chunk that defines <barmark-score>, as a slow
 * connection would, until the returned function releases it.
 */
async function holdScoreElement(page: Page): Promise<() => void> {
	const dir = fileURLToPath(
		new URL("../.vercel/output/static/_app/immutable/chunks", import.meta.url),
	);
	const file = readdirSync(dir).find((f) =>
		/customElements\.define\([`'"]barmark-score/.test(readFileSync(join(dir, f), "utf8")),
	);
	if (!file) throw new Error("no built chunk defines <barmark-score>");
	let release = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route(`**/_app/immutable/chunks/${file}`, async (route) => {
		await held;
		await route.continue();
	});
	return release;
}

/**
 * Holds back all of the page's own script, as a slow connection would: the
 * prerendered page is there to use first. Call before `goto`; `release` first
 * checks the hold was real (a script request was stopped, and no chart element
 * is defined yet), so a change in Kit's output paths cannot make a test pass
 * vacuously, then lets the script through.
 */
async function holdScript(page: Page): Promise<{ release: () => Promise<void> }> {
	let open = () => {};
	const held = new Promise<void>((resolve) => {
		open = resolve;
	});
	let stopped = 0;
	await page.route("**/_app/immutable/**/*.js", async (route) => {
		stopped++;
		await held;
		await route.continue();
	});
	return {
		release: async () => {
			await expect
				.poll(() => stopped, { message: "no script request was held" })
				.toBeGreaterThan(0);
			expect(
				await page.evaluate(() =>
					["barmark-chart", "barmark-score"].filter((t) => customElements.get(t) !== undefined),
				),
			).toEqual([]);
			open();
		},
	};
}

/** Waits, without touching the page, until its script has run: the chart's element is defined once the page has mounted. */
const scriptRan = (page: Page, tag: "barmark-chart" | "barmark-score") =>
	page.waitForFunction((t) => customElements.get(t) !== undefined, tag, { timeout: 15_000 });

/** Once the held element has arrived and upgraded, gives every waiting callback time to run. */
const settledElement = async (page: Page) => {
	await page.waitForFunction(() => customElements.get("barmark-score") !== undefined);
	await page.waitForTimeout(500);
};

/** The home page's example control, and the title and place it shows. */
const examples = (page: Page) => page.getByRole("group", { name: "Examples" });
const position = (page: Page) => examples(page).getByRole("status");
/** Presses Next (or Previous) and waits for the chart to show `title`; repeated until the page's script has run. */
const flip = (page: Page, to: "Next" | "Previous", title: string) =>
	expect(async () => {
		await examples(page)
			.getByRole("button", { name: `${to} example` })
			.click();
		await expect(position(page)).toContainText(title, { timeout: 1_000 });
	}).toPass({ timeout: 15_000 });

/**
 * A chart's Grid or Score radio: the page's own switch where it has one (the
 * home page's window header; the element's is then not drawn, so it is not
 * found), else the element's.
 */
const viewRadio = (page: Page, name: "Grid" | "Score", scope = "main") =>
	page
		.locator(scope)
		.getByRole("radiogroup", { name: "View" })
		.first()
		.getByRole("radio", { name });

/** Presses Score in the first chart's switch, repeated until the element has upgraded and shows it. */
const pressScore = (page: Page, scope = "main") =>
	expect(async () => {
		await viewRadio(page, "Score", scope).click();
		await expect.poll(() => scoreText(page, scope), { timeout: 15_000 }).not.toBe("");
	}).toPass({ timeout: 40_000 });

/** Presses Grid, repeated until the page's script has run and the radio is checked. */
const pressGrid = (page: Page, scope = "main") =>
	expect(async () => {
		await viewRadio(page, "Grid", scope).click();
		await expect(viewRadio(page, "Grid", scope)).toBeChecked({ timeout: 1_000 });
	}).toPass({ timeout: 15_000 });

const watchErrors = (page: Page) => {
	const errors: string[] = [];
	page.on("pageerror", (e) => errors.push(e.message));
	page.on("console", (m) => {
		if (m.type() === "error") errors.push(m.text());
	});
	return errors;
};

/**
 * Prerendered controls exist before the page's script runs; an action taken
 * that early never reaches the URL. Repeat it until the URL follows (it
 * failed on CI that way once: FINDINGS.md).
 */
const untilUrl = (page: Page, action: () => Promise<void>, url: RegExp) =>
	expect(async () => {
		await action();
		await expect(page).toHaveURL(url, { timeout: 1_000 });
	}).toPass({ timeout: 15_000 });

// Vercel serves the Analytics and Speed Insights scripts on its own
// deployments; the local preview has neither, so the tests answer them with
// empty ones.
test.beforeEach(async ({ page }) => {
	for (const path of ["**/_vercel/insights/**", "**/_vercel/speed-insights/**"])
		await page.route(path, (route) =>
			route.fulfill({ status: 200, contentType: "text/javascript", body: "" }),
		);
});

test.describe("home: the live editor", () => {
	test("typing in the source re-renders the chart", async ({ page }) => {
		const errors = watchErrors(page);
		await page.goto("/");
		const source = page.getByRole("textbox", { name: "Barmark source of the chart" });
		await source.press("ControlOrMeta+End");
		await source.pressSequentially("\n| Ebm7 |");
		await expect.poll(() => chartText(page), { timeout: 1000 }).toContain("E♭m");
		expect(errors).toEqual([]);
	});

	test("an empty source is an empty chart, without errors", async ({ page }) => {
		const errors = watchErrors(page);
		await page.goto("/");
		await page.getByRole("textbox", { name: "Barmark source of the chart" }).fill("");
		await expect.poll(() => chartText(page)).not.toContain("Greensleeves");
		expect(errors).toEqual([]);
	});

	test("markup in the source is shown as text, never run", async ({ page }) => {
		let dialog = false;
		page.on("dialog", (d) => {
			dialog = true;
			void d.dismiss();
		});
		await page.goto("/");
		await page
			.getByRole("textbox", { name: "Barmark source of the chart" })
			.fill("# <script>alert(1)</script><img src=x onerror=alert(2)>\n| D |");
		await expect.poll(() => chartText(page)).toContain("<script>alert(1)</script>");
		expect(dialog).toBe(false);
	});

	test("an edit made before the page's script runs is drawn once it does", async ({ page }) => {
		const errors = watchErrors(page);
		const { release } = await holdScript(page);
		await page.goto("/", { waitUntil: "commit" });
		const source = page.getByRole("textbox", { name: "Barmark source of the chart" });
		await source.fill("key: G\n| G | C |");
		await release();
		await hydrated(page);
		await expect(source).toHaveValue("key: G\n| G | C |");
		await expect.poll(() => gridChords(page)).toEqual(["G", "C"]);
		expect(errors).toEqual([]);
	});

	test("a selection made before the page's script runs is kept, and the focus stays: typing replaces it", async ({
		page,
	}) => {
		const errors = watchErrors(page);
		const { release } = await holdScript(page);
		await page.goto("/", { waitUntil: "commit" });
		const source = page.getByRole("textbox", { name: "Barmark source of the chart" });
		await source.selectText();
		await release();
		await scriptRan(page, "barmark-score");
		await expect(source).toBeFocused();
		await page.keyboard.insertText("| D |");
		await expect(source).toHaveValue("| D |");
		await expect.poll(() => gridChords(page)).toEqual(["D"]);
		expect(errors).toEqual([]);
	});

	/** Marks the home page's prerendered chart drawing: a redraw replaces the mark. */
	const markDrawing = (page: Page) =>
		expect
			.poll(() =>
				page.evaluate(() => {
					const drawing = document
						.querySelector("main barmark-score")
						?.shadowRoot?.querySelector(".bm-chart");
					drawing?.setAttribute("data-probe", "");
					return drawing !== null && drawing !== undefined;
				}),
			)
			.toBe(true);
	/** Whether the marked drawing is still the one shown. */
	const stillMarked = (page: Page) =>
		page.evaluate(
			() =>
				document
					.querySelector("main barmark-score")
					?.shadowRoot?.querySelector(".bm-chart[data-probe]") != null,
		);

	test("an untouched page keeps its prerendered chart, and Reset stays disabled", async ({
		page,
	}) => {
		const errors = watchErrors(page);
		const { release } = await holdScript(page);
		await page.goto("/", { waitUntil: "commit" });
		const source = page.getByRole("textbox", { name: "Barmark source of the chart" });
		await expect(source).toHaveValue(/^# Greensleeves\n/);
		await markDrawing(page);
		await release();
		await hydrated(page);
		// The element is defined, so a text given on mount has been drawn by now.
		await scriptRan(page, "barmark-score");
		await expect(page.getByRole("button", { name: "Reset" })).toBeDisabled();
		await expect(source).toHaveValue(/^# Greensleeves\n/);
		expect(await stillMarked(page)).toBe(true);
		expect(errors).toEqual([]);
	});

	test("a paste too long to preview, made before the page's script runs, is not drawn", async ({
		page,
	}) => {
		const errors = watchErrors(page);
		const { release } = await holdScript(page);
		await page.goto("/", { waitUntil: "commit" });
		const source = page.getByRole("textbox", { name: "Barmark source of the chart" });
		await markDrawing(page);
		await source.evaluate((el: HTMLTextAreaElement) => {
			el.value = "| D | G |\n".repeat(6_000);
		});
		await release();
		await expect(page.getByText(/Too long to preview here: 60,000 characters/)).toBeVisible();
		await scriptRan(page, "barmark-score");
		expect(await stillMarked(page)).toBe(true);
		await source.fill("| Em |");
		await expect(page.getByText(/Too long to preview/)).toBeHidden();
		await expect.poll(() => gridChords(page)).toEqual(["Em"]);
		expect(errors).toEqual([]);
	});

	test("typing stays responsive in a 2,000-line chart", async ({ page }) => {
		await page.goto("/");
		const source = page.getByRole("textbox", { name: "Barmark source of the chart" });
		await source.fill("| D | G |\n".repeat(2000));
		await source.press("ControlOrMeta+End");
		const start = Date.now();
		await source.pressSequentially("| Em |");
		expect(Date.now() - start).toBeLessThan(1500);
		await expect
			.poll(
				() =>
					page.evaluate(() =>
						document
							.querySelector("main :is(barmark-chart, barmark-score)")
							?.shadowRoot?.textContent?.includes("Em"),
					),
				{
					timeout: 5000,
				},
			)
			.toBe(true);
	});

	test("a 1 MB paste is not rendered, and the page stays responsive", async ({ page }) => {
		const errors = watchErrors(page);
		await page.goto("/");
		const source = page.getByRole("textbox", { name: "Barmark source of the chart" });
		const start = Date.now();
		// Playwright's fill inserts text like typing and takes minutes for 1 MB;
		// a paste lands as one value change and one input event.
		await source.evaluate((el: HTMLTextAreaElement) => {
			el.value = "| D | G |\n".repeat(100_000);
			el.dispatchEvent(new Event("input", { bubbles: true }));
		});
		await expect(page.getByText(/Too long to preview here: 1,000,000 characters/)).toBeVisible();
		expect(Date.now() - start).toBeLessThan(3000);
		await source.fill("| Em |");
		await expect(page.getByText(/Too long to preview/)).toBeHidden();
		await expect.poll(() => chartText(page)).toContain("Em");
		expect(errors).toEqual([]);
	});

	test("the chord spelling redraws the chart as numerals and back", async ({ page }) => {
		const errors = watchErrors(page);
		/** The numbered chords in the rendered chart, by their data-numeral. */
		const numerals = () =>
			page.evaluate(() => [
				...new Set(
					[
						...(document
							.querySelector("main :is(barmark-chart, barmark-score)")
							?.shadowRoot?.querySelectorAll("[data-numeral]") ?? []),
					].map((el) => el.getAttribute("data-numeral")),
				),
			]);
		await page.goto("/");
		const spelling = page.getByRole("radiogroup", { name: "Chord spelling" });
		await expect(spelling.getByRole("radio", { name: "Names" })).toBeChecked();
		expect(await numerals()).toEqual([]);
		// A choice made before the page's script runs is lost: repeat it until the chart redraws.
		await expect(async () => {
			await spelling.getByRole("radio", { name: "Nashville" }).check();
			await expect.poll(numerals, { timeout: 1_000 }).toEqual(["nashville"]);
		}).toPass({ timeout: 15_000 });
		await spelling.getByRole("radio", { name: "Roman" }).check();
		await expect.poll(numerals).toEqual(["roman"]);
		// Editing keeps the spelling.
		const source = page.getByRole("textbox", { name: "Barmark source of the chart" });
		await source.press("ControlOrMeta+End");
		await source.pressSequentially("\n| Bm7 |");
		// Bm7 in Greensleeves' A minor is ii7, the chart's only "ii".
		await expect.poll(() => chartText(page)).toContain("ii");
		expect(await numerals()).toEqual(["roman"]);
		await spelling.getByRole("radio", { name: "Names" }).check();
		await expect.poll(numerals).toEqual([]);
		await expect.poll(() => chartText(page)).toContain("Bm");
		expect(errors).toEqual([]);
	});

	test("Reset restores the demo", async ({ page }) => {
		await page.goto("/");
		const source = page.getByRole("textbox", { name: "Barmark source of the chart" });
		await source.fill("| D |");
		await page.getByRole("button", { name: "Reset" }).click();
		await expect(source).toHaveValue(/# Greensleeves/);
		await expect.poll(() => chartText(page)).toContain("Greensleeves");
	});
});

test.describe("home: the examples", () => {
	const source = (page: Page) => page.getByRole("textbox", { name: "Barmark source of the chart" });
	const titles = EXAMPLES.map((e) => e.title);
	const n = titles.length;
	let errors: string[] = [];
	test.beforeEach(({ page }) => {
		errors = watchErrors(page);
	});
	test.afterEach(() => {
		expect(errors).toEqual([]);
	});

	test("Next and Previous flip through every example, round and back", async ({ page }) => {
		await page.goto("/");
		await expect(position(page)).toHaveText(`"Greensleeves" 1 of ${n}`);
		for (const [i, title] of titles.entries()) {
			if (i > 0) await flip(page, "Next", title);
			await expect(position(page)).toHaveText(`"${title}" ${i + 1} of ${n}`);
			await expect(source(page)).toHaveValue(new RegExp(`^# ${title}\\n`));
			await expect.poll(() => chartText(page)).toContain(title);
		}
		// Past the last comes the first; before the first, the last.
		await flip(page, "Next", "Greensleeves");
		await flip(page, "Previous", titles[n - 1] ?? "");
		await flip(page, "Previous", titles[n - 2] ?? "");
		await expect.poll(() => chartText(page)).toContain(titles[n - 2] ?? "");
	});

	test("the controls work from the keyboard", async ({ page }) => {
		await page.goto("/");
		const next = examples(page).getByRole("button", { name: "Next example" });
		await expect(async () => {
			await next.focus();
			await page.keyboard.press("Enter");
			await expect(position(page)).toContainText("Amazing Grace", { timeout: 1_000 });
		}).toPass({ timeout: 15_000 });
		await page.keyboard.press("Shift+Tab");
		await expect(examples(page).getByRole("button", { name: "Previous example" })).toBeFocused();
		await page.keyboard.press("Space");
		await expect(position(page)).toContainText("Greensleeves");
	});

	test("arrow keys in the source move its caret, never the example", async ({ page }) => {
		await page.goto("/");
		await flip(page, "Next", "Amazing Grace");
		await source(page).focus();
		await page.keyboard.press("ArrowRight");
		await page.keyboard.press("ArrowLeft");
		await expect(position(page)).toContainText("Amazing Grace");
	});

	/** What the score's SVG draws: notes, syllables, ledger lines and slashes. */
	const drawnScore = (page: Page) =>
		page.locator("main barmark-score").evaluate((el) => {
			const svg = el.shadowRoot?.querySelector(".bms-pane svg");
			return {
				notes: svg?.querySelectorAll("g.note").length ?? 0,
				syllables: svg?.querySelectorAll("g.syl").length ?? 0,
				ledgers: svg?.querySelectorAll("g.ledgerLines path").length ?? -1,
				syllableText: [...(svg?.querySelectorAll("g.syl") ?? [])].map((s) => s.textContent?.trim()),
			};
		});

	test("Amazing Grace's score: the tune's notes, both verses' words under them", async ({
		page,
	}) => {
		await page.goto("/");
		// It opens in the Score view, where its melody is: no press.
		await flip(page, "Next", "Amazing Grace");
		await expect.poll(() => scoreText(page), { timeout: 15_000 }).toContain("Amazing Grace");
		await expect(viewRadio(page, "Score")).toBeChecked();
		const drawn = await drawnScore(page);
		// New Britain's 33 notes, "me" and "see" each tied into the bar after: 35 noteheads.
		expect(drawn.notes).toBe(35);
		// 28 syllables a verse, sung on the notes (a word split by a system break draws twice).
		expect(drawn.syllables).toBeGreaterThanOrEqual(56);
		expect(drawn.syllableText.slice(0, 4)).toEqual(["A", "'Twas", "maz", "grace"]);
	});

	/** What the home page's grid draws of a lead sheet, and whether its window scrolls sideways. */
	const drawnGrid = (page: Page) =>
		page.locator("main barmark-score").evaluate((el) => {
			const root = el.shadowRoot;
			const window = el.closest(".overflow-x-auto") as HTMLElement | null;
			return {
				pitches: root?.querySelectorAll(".bm-pitch").length ?? -1,
				extenders: root?.querySelectorAll(".bm-extender").length ?? -1,
				syllables: root?.querySelectorAll(".bm-syllable").length ?? 0,
				text: root?.textContent ?? "",
				melody: el.getAttribute("melody"),
				scrollWidth: window?.scrollWidth ?? -1,
				clientWidth: window?.clientWidth ?? -1,
			};
		});

	test("Amazing Grace's grid leaves its melody to the score, after edits and view switches too", async ({
		page,
	}) => {
		await page.goto("/");
		await flip(page, "Next", "Amazing Grace");
		await pressGrid(page);
		await expect.poll(() => chartText(page)).toContain("Amazing Grace");
		const grid = await drawnGrid(page);
		expect(grid.melody).toBe("off");
		expect(grid.pitches).toBe(0);
		expect(grid.text).not.toContain("Vox");
		// Both verses, 28 syllables each, under the chords.
		expect(grid.syllables).toBe(56);
		for (const w of ["maz", "grace", "wretch", "blind", "taught", "fears", "first"])
			expect(grid.text).toContain(w);
		// An edit re-renders from the text: the melody stays out.
		const source = page.getByRole("textbox", { name: "Barmark source of the chart" });
		await source.press("ControlOrMeta+End");
		await source.pressSequentially("\n| C |");
		await expect.poll(() => chartText(page)).toContain("bar 17");
		expect((await drawnGrid(page)).pitches).toBe(0);
		// The score still engraves the tune, and the grid comes back without it.
		await pressScore(page);
		const score = await drawnScore(page);
		expect(score.notes).toBeGreaterThanOrEqual(35);
		expect(score.syllables).toBeGreaterThanOrEqual(56);
		await pressGrid(page);
		await expect.poll(async () => (await drawnGrid(page)).syllables).toBe(56);
		expect((await drawnGrid(page)).pitches).toBe(0);
	});

	test("Amazing Grace's grid fits the window at 1280, with no sideways scroll", async ({
		page,
	}) => {
		// With the melody left out, a melisma's held place (`ing_/`) draws as `ing` does: no
		// eighth-note steps and no extender, so the grid is as narrow as plain lyric rows.
		await page.goto("/");
		await flip(page, "Next", "Amazing Grace");
		await pressGrid(page);
		await expect.poll(() => chartText(page)).toContain("Amazing Grace");
		const grid = await drawnGrid(page);
		expect(grid.pitches).toBe(0);
		expect(grid.extenders).toBe(0);
		expect(grid.scrollWidth).toBeLessThanOrEqual(grid.clientWidth);
		// The score still draws the melismas: the tune's notes and both verses' syllables.
		await pressScore(page);
		const score = await drawnScore(page);
		expect(score.notes).toBe(35);
		expect(score.syllables).toBeGreaterThanOrEqual(56);
	});

	test("a lyric row with no melody: every slash sits on its line, with no ledger lines", async ({
		page,
	}) => {
		// The words engrave on a one-line staff of slashes. Drawn off that line, each slash
		// carried ledger lines that read as an unknown symbol (FINDINGS 2026-11-18). Amazing
		// Grace, which showed it, now has its melody, so the guard types its rows without it.
		await page.goto("/");
		await page
			.getByRole("textbox", { name: "Barmark source of the chart" })
			.fill(
				[
					"# Lyrics, no melody",
					"key: G, time: 3/4",
					"          | [1/4] D | G            | G / G7      | C           | G            |",
					"lyrics 1: | A-      | maz- / ing   | grace / how | sweet / the | sound / that |",
					"lyrics 2: | 'Twas   | grace / that | taught / my | heart / to  | fear / and   |",
					"",
				].join("\n"),
			);
		await expect.poll(() => chartText(page)).toContain("Lyrics, no melody");
		await pressScore(page);
		await expect.poll(() => scoreText(page), { timeout: 15_000 }).toContain("Lyrics, no melody");
		const drawn = await drawnScore(page);
		// The chords' slashes and the words' slashes, a slash for each of the 18 syllables.
		expect(drawn.notes).toBeGreaterThan(18);
		expect(drawn.syllables).toBe(18);
		expect(drawn.ledgers).toBe(0);
	});

	test("each example opens in its own view, until the reader picks one", async ({ page }) => {
		await page.goto("/");
		await expect(viewRadio(page, "Grid")).toBeChecked();
		// Amazing Grace opens in the score, where its melody is drawn; the next opens in the grid again.
		await flip(page, "Next", "Amazing Grace");
		await expect(viewRadio(page, "Score")).toBeChecked();
		await expect.poll(() => scoreText(page), { timeout: 15_000 }).toContain("Amazing Grace");
		await flip(page, "Next", "Blues in F");
		await expect(viewRadio(page, "Grid")).toBeChecked();
		await expect.poll(() => chartText(page)).toContain("Blues in F");
		await expect(
			page.locator("main barmark-score").getByRole("img", { name: "Blues in F" }),
		).toBeHidden();
		// Back to Amazing Grace: the score again.
		await flip(page, "Previous", "Amazing Grace");
		await expect(viewRadio(page, "Score")).toBeChecked();
		// The reader picks Grid there: every example then opens in the grid, Amazing Grace too.
		await pressGrid(page);
		await flip(page, "Next", "Blues in F");
		await flip(page, "Previous", "Amazing Grace");
		await expect(viewRadio(page, "Grid")).toBeChecked();
	});

	test("the window's header holds the only Grid / Score switch: the element's own is not drawn", async ({
		page,
	}) => {
		await page.goto("/");
		await page.waitForFunction(() => customElements.get("barmark-score"));
		const header = page.locator("main header").getByRole("radiogroup", { name: "View" });
		await expect(header.getByRole("radio")).toHaveCount(2);
		await expect(page.locator("main barmark-score .bms-switch")).toBeHidden();
		await expect(page.locator("main").getByRole("radiogroup", { name: "View" })).toHaveCount(1);
		// From the keyboard: an arrow moves to Score and picks it, as any radio group.
		await expect(async () => {
			await header.getByRole("radio", { name: "Grid" }).focus();
			await page.keyboard.press("ArrowRight");
			await expect(header.getByRole("radio", { name: "Score" })).toBeChecked({ timeout: 1_000 });
		}).toPass({ timeout: 15_000 });
		await expect.poll(() => scoreText(page), { timeout: 15_000 }).toContain("Greensleeves");
	});

	test("flipping keeps the Score view the reader picked, and engraves the new example", async ({
		page,
	}) => {
		await page.goto("/");
		await pressScore(page);
		await flip(page, "Previous", "Peaceful Dreams");
		await expect.poll(() => scoreText(page), { timeout: 15_000 }).toContain("Peaceful Dreams");
		await expect(viewRadio(page, "Score")).toBeChecked();
		// Power chords as the chart spells them, never as "no3".
		const chords = await scoreChords(page);
		expect(chords.slice(0, 2)).toEqual(["D7sus4", "D7sus4"]);
		expect(chords).toContain("G5(7)");
		expect(chords.filter((c) => c.includes("no3"))).toEqual([]);
		await flip(page, "Next", "Greensleeves");
		await expect.poll(() => scoreText(page), { timeout: 15_000 }).toContain("Greensleeves");
		await expect(viewRadio(page, "Score")).toBeChecked();
		await flip(page, "Next", "Amazing Grace");
		await expect.poll(() => scoreText(page), { timeout: 15_000 }).toContain("Amazing Grace");
		await expect(viewRadio(page, "Score")).toBeChecked();
		await pressGrid(page);
		await flip(page, "Next", "Blues in F");
		await expect(viewRadio(page, "Grid")).toBeChecked();
		await expect.poll(() => chartText(page)).toContain("Blues in F");
	});

	test("flipping keeps the chord spelling, and draws the new example in its own key", async ({
		page,
	}) => {
		await page.goto("/");
		const key = page.getByRole("button", { name: /^Key: / });
		await expect(key).toHaveAccessibleName("Key: Am");
		await expect(async () => {
			await key.click();
			await page.getByRole("menuitemradio", { name: "Bm", exact: true }).click({ timeout: 1_000 });
			await expect(key).toHaveAccessibleName("Key: Bm", { timeout: 1_000 });
		}).toPass({ timeout: 15_000 });
		const spelling = page.getByRole("radiogroup", { name: "Chord spelling" });
		await spelling.getByRole("radio", { name: "Roman" }).check();
		await flip(page, "Next", "Amazing Grace");
		await expect(key).toHaveAccessibleName("Key: G");
		await expect(spelling.getByRole("radio", { name: "Roman" })).toBeChecked();
	});

	test("flipping keeps the guitar diagrams, drawn for the new example's chords", async ({
		page,
	}) => {
		await page.goto("/");
		await chooseDiagrams(page, "On");
		await expect.poll(async () => (await diagramLabels(page))?.[0]).toMatch(/^A minor: /);
		await flip(page, "Next", "Amazing Grace");
		await expect(diagramRadio(page, "On")).toBeChecked();
		await expect.poll(() => chartText(page)).toContain("Amazing Grace");
		// Amazing Grace opens on its pickup, D.
		await expect.poll(async () => (await diagramLabels(page))?.[0]).toMatch(/^D: /);
	});

	test("Reset restores the example on show, not the default", async ({ page }) => {
		await page.goto("/");
		await flip(page, "Next", "Amazing Grace");
		await source(page).fill("| D |");
		await page.getByRole("button", { name: "Reset" }).click();
		await expect(source(page)).toHaveValue(/^# Amazing Grace\n/);
		await expect(position(page)).toContainText("Amazing Grace");
	});

	test("an edit stays with its example across flips, until Reset", async ({ page }) => {
		await page.goto("/");
		await flip(page, "Next", "Amazing Grace");
		await source(page).fill("# Amazing Grace, edited\n| G |");
		await flip(page, "Next", "Blues in F");
		await expect(source(page)).toHaveValue(/^# Blues in F\n/);
		await flip(page, "Previous", "Amazing Grace");
		await expect(source(page)).toHaveValue("# Amazing Grace, edited\n| G |");
		await expect.poll(() => chartText(page)).toContain("Amazing Grace, edited");
		await page.getByRole("button", { name: "Reset" }).click();
		await expect(source(page)).toHaveValue(/^# Amazing Grace\ncomposer/);
		// Reset forgets the edit: flipping away and back shows the original.
		await flip(page, "Next", "Blues in F");
		await flip(page, "Previous", "Amazing Grace");
		await expect(source(page)).toHaveValue(/^# Amazing Grace\ncomposer/);
	});

	test.describe("on a phone", () => {
		test.use({ viewport: { width: 360, height: 800 } });
		/** Whether the page itself scrolls sideways. */
		const scrolls = (page: Page) =>
			page.evaluate(
				() => document.documentElement.scrollWidth > document.documentElement.clientWidth,
			);

		test("no example scrolls the page sideways, as a grid or as a score", async ({ page }) => {
			await page.goto("/");
			for (const [i, title] of titles.entries()) {
				if (i > 0) await flip(page, "Next", title);
				await expect.poll(() => chartText(page)).toContain(title);
				expect([title, "grid", await scrolls(page)]).toEqual([title, "grid", false]);
			}
			await flip(page, "Next", titles[0] ?? "");
			// With the guitar diagrams on, the strip wraps or scrolls inside the window too.
			await chooseDiagrams(page, "On");
			for (const [i, title] of titles.entries()) {
				if (i > 0) await flip(page, "Next", title);
				await expect.poll(() => chartText(page)).toContain(title);
				expect([title, "diagrams", await scrolls(page)]).toEqual([title, "diagrams", false]);
			}
			await flip(page, "Next", titles[0] ?? "");
			await chooseDiagrams(page, "Off");
			await pressScore(page);
			for (const [i, title] of titles.entries()) {
				if (i > 0) await flip(page, "Next", title);
				await expect.poll(() => scoreText(page), { timeout: 15_000 }).toContain(title);
				expect([title, "score", await scrolls(page)]).toEqual([title, "score", false]);
			}
		});
	});
});

test.describe("home: guitar diagrams", () => {
	let errors: string[] = [];
	test.beforeEach(({ page }) => {
		errors = watchErrors(page);
	});
	test.afterEach(() => {
		expect(errors).toEqual([]);
	});

	test("On draws a diagram for each distinct chord, and Off takes them away again", async ({
		page,
	}) => {
		await page.goto("/");
		await flip(page, "Next", "Amazing Grace");
		// Amazing Grace opens in the score; the diagrams are the grid's.
		await pressGrid(page);
		await expect(diagramRadio(page, "Off")).toBeChecked();
		expect(await diagramLabels(page)).toBeNull();
		const chords = new Set(await gridChords(page));
		// Choose, and wait until the chart redraws with its strip.
		await chooseDiagrams(page, "On");
		await expect(diagramRadio(page, "On")).toBeChecked();
		const labels = (await diagramLabels(page)) ?? [];
		expect(labels).toHaveLength(chords.size);
		// In the order the chart first plays them: Amazing Grace opens on its pickup, D.
		expect(labels[0]).toMatch(/^D: /);
		// Editing keeps them, and a new chord gets its own.
		const source = page.getByRole("textbox", { name: "Barmark source of the chart" });
		await source.press("ControlOrMeta+End");
		await source.pressSequentially("\n| F#m7b5 |");
		await expect
			.poll(async () => (await diagramLabels(page))?.at(-1))
			.toMatch(/^F sharp minor seven flat five: /);
		await diagramRadio(page, "Off").check();
		await expect.poll(() => diagramLabels(page)).toBeNull();
		await expect.poll(() => chartText(page)).toContain("Amazing Grace");
	});

	test("the diagrams are the grid's: Score sets the choice aside, Grid brings it back", async ({
		page,
	}) => {
		await page.goto("/");
		await pressScore(page);
		for (const name of ["Off", "On", "Large"] as const) {
			await expect(diagramRadio(page, name)).toBeDisabled();
			// The reason describes each radio, so assistive technology reaches it (A17).
			await expect(diagramRadio(page, name)).toHaveAccessibleDescription(/switch to Grid/);
		}
		await expect(diagramGroup(page)).toHaveAttribute("title", /switch to Grid/);
		await pressGrid(page);
		await expect(diagramRadio(page, "Off")).not.toHaveAttribute("aria-describedby");
		await expect(diagramRadio(page, "Off")).toBeEnabled();
		await expect(diagramGroup(page)).not.toHaveAttribute("title");
		await chooseDiagrams(page, "On");
	});

	test("the strip wears the home page's light panel: dark strings and dots on the light ground", async ({
		page,
	}) => {
		await page.goto("/");
		await chooseDiagrams(page, "On");
		const [dot, ground] = await page.evaluate(() => {
			const score = document.querySelector("main barmark-score");
			const el = score?.shadowRoot?.querySelector(".bm-dg-dot");
			// The panel is the chart's own wrapper's parent, inside the window.
			const panel = score?.parentElement?.parentElement;
			return [
				el ? getComputedStyle(el).fill : "",
				panel ? getComputedStyle(panel).backgroundColor : "",
			];
		});
		const [dotRgba, groundRgba] = await toRgba(page, [dot ?? "", ground ?? ""]);
		// Dark on light: the dots' channels well below the middle, the panel's well above, both all but opaque.
		for (const c of dotRgba?.slice(0, 3) ?? []) expect(c).toBeLessThan(90);
		for (const c of groundRgba?.slice(0, 3) ?? []) expect(c).toBeGreaterThan(200);
		expect(dotRgba?.[3]).toBeGreaterThan(220);
		expect(groundRgba?.[3]).toBeGreaterThan(220);
	});

	test("Large, then Off, before the element arrives: the latest choice wins", async ({ page }) => {
		const release = await holdScoreElement(page);
		await page.goto("/");
		await hydrated(page);
		await diagramRadio(page, "Large").check();
		await diagramRadio(page, "Off").check();
		await expect(diagramRadio(page, "Off")).toBeChecked();
		release();
		await settledElement(page);
		const score = page.locator("main barmark-score");
		await expect(score).not.toHaveAttribute("chord-diagrams");
		await expect(score.locator("xpath=..")).not.toHaveClass(/barmark-diagrams-large/);
		expect(await diagramLabels(page)).toBeNull();
	});

	test("Nashville, then Roman, before the element arrives: the chart ends on Roman", async ({
		page,
	}) => {
		const release = await holdScoreElement(page);
		await page.goto("/");
		await hydrated(page);
		const spelling = page.getByRole("radiogroup", { name: "Chord spelling" });
		await spelling.getByRole("radio", { name: "Nashville" }).check();
		await spelling.getByRole("radio", { name: "Roman" }).check();
		release();
		await settledElement(page);
		await expect(page.locator("main barmark-score")).toHaveAttribute("numerals", "roman");
		const numerals = await page.evaluate(() => [
			...new Set(
				[
					...(document
						.querySelector("main barmark-score")
						?.shadowRoot?.querySelectorAll("[data-numeral]") ?? []),
				].map((el) => el.getAttribute("data-numeral")),
			),
		]);
		expect(numerals).toEqual(["roman"]);
	});

	test("the keyboard's focus ring shows on the chosen diagrams option and on the checked spelling", async ({
		page,
	}) => {
		await page.goto("/");
		await hydrated(page);
		/** The focused control's outline against what it sits on: visible if offset outside, or another colour. */
		const ringShows = async (el: import("@playwright/test").Locator, box = el) => {
			expect(await el.evaluate((e) => e.matches(":focus-visible"))).toBe(true);
			const ring = await box.evaluate((e) => {
				const s = getComputedStyle(e);
				return [s.outlineStyle, s.outlineOffset, s.outlineColor, s.backgroundColor];
			});
			const [style, offset, color, bg] = ring as [string, string, string, string];
			expect(style).not.toBe("none");
			const [c, b] = await toRgba(page, [color, bg]);
			return Number.parseFloat(offset) > 0 || JSON.stringify(c) !== JSON.stringify(b);
		};
		await diagramRadio(page, "Off").focus();
		await page.keyboard.press("ArrowRight");
		const regular = diagramRadio(page, "On");
		await expect(regular).toBeChecked();
		expect(await ringShows(regular, regular.locator("xpath=.."))).toBe(true);
		const names = page
			.getByRole("radiogroup", { name: "Chord spelling" })
			.getByRole("radio", { name: "Names" });
		await expect(names).toBeChecked();
		await names.focus();
		expect(await ringShows(names, names.locator("xpath=.."))).toBe(true);
	});

	test.describe("on a phone", () => {
		test.use({ viewport: { width: 390, height: 800 } });
		test("the choice wraps with the other controls, and a large strip never scrolls the page, for any example", async ({
			page,
		}) => {
			await page.goto("/");
			// Grid for every example: Amazing Grace would otherwise open in the score, which has no strip.
			await pressGrid(page);
			await chooseDiagrams(page, "Large");
			const [client] = await page.evaluate(() => [document.documentElement.clientWidth]);
			const group = await diagramGroup(page).boundingBox();
			expect((group?.x ?? 0) + (group?.width ?? 0)).toBeLessThanOrEqual(client ?? 0);
			for (const [i, example] of EXAMPLES.entries()) {
				if (i > 0) await flip(page, "Next", example.title);
				await expect.poll(() => chartText(page)).toContain(example.title);
				await expect.poll(() => diagramLabels(page)).not.toBeNull();
				await expect(diagramRadio(page, "Large")).toBeChecked();
				const [scroll, width] = await page.evaluate(() => [
					document.documentElement.scrollWidth,
					document.documentElement.clientWidth,
				]);
				expect([example.title, scroll]).toEqual([example.title, width]);
			}
		});
	});
});

test.describe("the guitar diagrams' choice", () => {
	/** Each page that offers it: where its chart is, and an edit that keeps the chart a chart. */
	const PAGES = [
		{
			name: "home",
			path: "/",
			scope: "main",
			edit: async (page: Page) => {
				const source = page.getByRole("textbox", { name: "Barmark source of the chart" });
				await source.press("ControlOrMeta+End");
				await source.pressSequentially("\n| F#m7b5 |");
			},
		},
		{
			name: "Try It",
			path: `/try?q=${encodeURIComponent("| D | A |")}`,
			scope: "[data-reading]",
			edit: async (page: Page) => {
				const box = page.getByRole("textbox", { name: "Barmark to read" });
				await box.press("ControlOrMeta+End");
				await box.pressSequentially("\n| F#m7b5 |");
			},
		},
	];
	let errors: string[] = [];
	test.beforeEach(({ page }) => {
		errors = watchErrors(page);
	});
	test.afterEach(() => {
		expect(errors).toEqual([]);
	});

	/** Waits until the first diagram is drawn at `factor` times `regular`'s size, within a pixel each way. */
	const sizedAt = (page: Page, scope: string, regular: number[], factor: number) =>
		expect
			.poll(async () => {
				const [w = 0, h = 0] = (await diagramBox(page, scope)) ?? [];
				const [rw = 0, rh = 0] = regular;
				return Math.abs(w - rw * factor) <= 1 && Math.abs(h - rh * factor) <= 1;
			})
			.toBe(true);

	for (const { name, path, scope, edit } of PAGES) {
		test(`${name}: On shows the strip, Large draws it one and a half times the size, Off removes it`, async ({
			page,
		}) => {
			await page.goto(path);
			await expect(diagramRadio(page, "Off")).toBeChecked();
			expect(await diagramLabels(page, scope)).toBeNull();
			await chooseDiagrams(page, "On", scope);
			const labels = await diagramLabels(page, scope);
			const regular = (await diagramBox(page, scope)) ?? [];
			// The renderer's own size, about 42 by 52.
			expect(regular[0]).toBeGreaterThan(30);
			await chooseDiagrams(page, "Large", scope);
			await sizedAt(page, scope, regular, DIAGRAMS_LARGE);
			// The same strip: the same chords, only larger.
			expect(await diagramLabels(page, scope)).toEqual(labels);
			await chooseDiagrams(page, "On", scope);
			await sizedAt(page, scope, regular, 1);
			await chooseDiagrams(page, "Off", scope);
			// Not kept in the link.
			if (name === "Try It") await expect(page).toHaveURL(/^[^#]*\?q=[^&]*$/);
		});

		test(`${name}: arrow keys move within the group, and Tab leaves it`, async ({ page }) => {
			await page.goto(path);
			// Once the page's script runs, a choice draws: the keys below are then the page's.
			await chooseDiagrams(page, "On", scope);
			await chooseDiagrams(page, "Off", scope);
			await diagramRadio(page, "Off").focus();
			await page.keyboard.press("ArrowRight");
			await expect(diagramRadio(page, "On")).toBeFocused();
			await expect(diagramRadio(page, "On")).toBeChecked();
			await expect.poll(() => diagramLabels(page, scope)).not.toBeNull();
			const regular = (await diagramBox(page, scope)) ?? [];
			await page.keyboard.press("ArrowRight");
			await expect(diagramRadio(page, "Large")).toBeFocused();
			await expect(diagramRadio(page, "Large")).toBeChecked();
			await sizedAt(page, scope, regular, DIAGRAMS_LARGE);
			await page.keyboard.press("ArrowLeft");
			await expect(diagramRadio(page, "On")).toBeChecked();
			await sizedAt(page, scope, regular, 1);
			await page.keyboard.press("ArrowLeft");
			await expect(diagramRadio(page, "Off")).toBeChecked();
			await expect.poll(() => diagramLabels(page, scope)).toBeNull();
			// One tab stop: Tab goes on past the group.
			await page.keyboard.press("Tab");
			expect(await diagramGroup(page).evaluate((g) => g.contains(document.activeElement))).toBe(
				false,
			);
		});

		test(`${name}: in the Score view the choice is set aside, its reason its description`, async ({
			page,
		}) => {
			await page.goto(path);
			await chooseDiagrams(page, "Large", scope);
			await pressScore(page, scope);
			for (const option of ["Off", "On", "Large"] as const) {
				const radio = diagramRadio(page, option);
				await expect(radio).toHaveAttribute("aria-disabled", "true");
				await expect(radio).not.toHaveAttribute("disabled", /.*/);
				await expect(radio).toHaveAccessibleDescription(
					"Guitar diagrams are the grid's: switch to Grid to use them",
				);
				// No tooltip of its own: the pointer gets the group's reason wherever it is.
				await expect(radio.locator("xpath=..")).not.toHaveAttribute("title", /.*/);
			}
			await expect(diagramGroup(page)).toHaveAttribute(
				"title",
				"Guitar diagrams are the grid's: switch to Grid to use them",
			);
			// Neither a click nor an arrow key changes it.
			await diagramRadio(page, "On").click({ force: true });
			await diagramRadio(page, "Large").focus();
			await page.keyboard.press("ArrowLeft");
			await expect(diagramRadio(page, "Large")).toBeChecked();
			// Grid brings it back, still Large.
			await pressGrid(page, scope);
			await expect(diagramRadio(page, "Large")).not.toHaveAttribute("aria-disabled", /.*/);
			await expect(diagramRadio(page, "Large").locator("xpath=..")).toHaveAttribute(
				"title",
				"Guitar diagrams half as large again",
			);
			await expect.poll(() => diagramLabels(page, scope)).not.toBeNull();
		});

		test(`${name}: a choice survives an edit of the chart's text`, async ({ page }) => {
			await page.goto(path);
			await chooseDiagrams(page, "On", scope);
			const regular = (await diagramBox(page, scope)) ?? [];
			await chooseDiagrams(page, "Large", scope);
			await sizedAt(page, scope, regular, DIAGRAMS_LARGE);
			await edit(page);
			await expect
				.poll(async () => (await diagramLabels(page, scope))?.at(-1))
				.toMatch(/^F sharp minor seven flat five: /);
			await expect(diagramRadio(page, "Large")).toBeChecked();
			await sizedAt(page, scope, regular, DIAGRAMS_LARGE);
		});
	}
});

test.describe("the home render window's bar", () => {
	// On main before the choice, the bar at these widths was the window's label on one row and
	// the controls on one more (71px at 1280, 1366 and 1440; 47px, all on one row, at 1920).
	for (const width of [1280, 1366, 1440, 1920])
		test(`its controls take one row at ${width} wide`, async ({ page }) => {
			await page.setViewportSize({ width, height: 900 });
			await page.goto("/");
			const tops = await page
				.locator("section.device-window", { has: page.getByRole("heading", { name: /^Rendered/ }) })
				.locator("header.window-bar [role=radiogroup], header.window-bar button")
				.evaluateAll((els) => [
					...new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))),
				]);
			expect(tops).toHaveLength(1);
		});
});

test.describe("the diagrams choice's caption", () => {
	const paths = ["/", `/try?q=${encodeURIComponent("| D | A |")}`];
	const word = (page: Page) => diagramGroup(page).locator("[data-caption-word]");

	// A pointer that hovers reads the guitar's tooltip, and the word would cost the home bar a row
	// at 1280 and 1366 wide ("the home render window's bar" holds that).
	for (const path of paths)
		test(`${path.split("?")[0]}: with a mouse, the guitar alone`, async ({ page }) => {
			await page.goto(path);
			await expect(diagramGroup(page)).toBeVisible();
			await expect(word(page)).toBeHidden();
		});

	test.describe("on a touch screen", () => {
		// No tooltip there: the guitar alone would leave Off, On and Large unnamed.
		test.use({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
		for (const path of paths)
			test(`${path.split("?")[0]}: the word beside the guitar, and the page does not scroll`, async ({
				page,
			}) => {
				await page.goto(path);
				await expect(word(page)).toBeVisible();
				await expect(word(page)).toHaveText("Diagrams");
				// Still not a screen reader's: it hears the group's name.
				expect(await word(page).evaluate((w) => w.closest("[aria-hidden=true]") !== null)).toBe(
					true,
				);
				const [scroll, client, right] = await diagramGroup(page).evaluate((g) => [
					document.documentElement.scrollWidth,
					document.documentElement.clientWidth,
					g.getBoundingClientRect().right,
				]);
				expect(scroll).toBe(client);
				expect(right).toBeLessThanOrEqual(client ?? 0);
			});
	});
});

test.describe("the diagrams choice's focus ring stays inside its window", () => {
	for (const width of [1280, 390])
		for (const path of ["/", `/try?q=${encodeURIComponent("| D | A |")}`])
			test(`${path.split("?")[0]} at ${width} wide`, async ({ page }) => {
				await page.setViewportSize({ width, height: 900 });
				await page.goto(path);
				const group = diagramGroup(page);
				await expect(group).toBeVisible();
				// Each option's ring is its label's, inset; the group must sit inside the bar and the window.
				for (const name of ["Off", "On", "Large"] as const) {
					const radio = diagramRadio(page, name);
					await radio.focus();
					const [ring, bar, win] = await radio.evaluate((input) => {
						const el = input.parentElement as HTMLElement;
						const s = getComputedStyle(el);
						const reach = Number.parseFloat(s.outlineOffset) + Number.parseFloat(s.outlineWidth);
						const r = el.getBoundingClientRect();
						const header = el.closest("header")?.getBoundingClientRect();
						const section = el.closest("section")?.getBoundingClientRect();
						const box = (b?: DOMRect) => (b ? [b.left, b.top, b.right, b.bottom] : []);
						return [
							[r.left - reach, r.top - reach, r.right + reach, r.bottom + reach],
							box(header),
							box(section),
						];
					});
					const [l, t, r, b] = ring as number[];
					for (const outer of [bar, win] as number[][]) {
						expect(l).toBeGreaterThanOrEqual(outer[0] ?? 0);
						expect(t).toBeGreaterThanOrEqual(outer[1] ?? 0);
						expect(r).toBeLessThanOrEqual(outer[2] ?? 0);
						expect(b).toBeLessThanOrEqual(outer[3] ?? 0);
					}
				}
			});
});

test.describe("the guide", () => {
	const visible = (page: Page) =>
		page.evaluate(() =>
			[...document.querySelectorAll<HTMLElement>("[data-row]")]
				.filter((r) => !r.hidden)
				.map((r) => r.dataset.row),
		);
	const unrendered = (page: Page) =>
		page.evaluate(
			() =>
				[...document.querySelectorAll<HTMLElement>("[data-row]")].filter(
					(r) => !r.querySelector("barmark-chart")?.shadowRoot?.textContent?.trim(),
				).length,
		);

	test("a shared link opens filtered; clearing it brings every row back, rendered", async ({
		page,
	}) => {
		await page.goto("/syntax?q=repeat&cat=repeats");
		await expect
			.poll(() => visible(page))
			.toEqual([
				"repeat-line",
				"repeat-signs",
				"open-repeat",
				"endings",
				"segno",
				"d-s",
				"d-c",
				"fine",
				"to-coda",
				"coda",
				"jump",
			]);
		await page.getByRole("searchbox", { name: "Search" }).fill("");
		await page.getByRole("button", { name: "All" }).click();
		await expect(page).toHaveURL(/\/syntax$/);
		expect((await visible(page)).length).toBeGreaterThan(30);
		expect(await unrendered(page)).toBe(0);
	});

	test("typing filters and keeps the query in the URL", async ({ page }) => {
		await page.goto("/syntax");
		const search = page.getByRole("searchbox", { name: "Search" });
		await untilUrl(page, () => search.fill("sus4"), /\?q=sus4$/);
		expect(await visible(page)).toContain("chord");
	});

	test("an unknown category is ignored", async ({ page }) => {
		await page.goto("/syntax?cat=nope");
		expect((await visible(page)).length).toBeGreaterThan(30);
	});

	test("sorting moves rows and keeps every example rendered", async ({ page }) => {
		await page.goto("/syntax");
		const sort = page.getByRole("combobox", { name: "Sort" });
		await untilUrl(page, async () => void (await sort.selectOption("name")), /sort=name/);
		await sort.selectOption("category");
		expect(await unrendered(page)).toBe(0);
	});
});

test.describe("try it", () => {
	const box = (page: Page) => page.getByRole("textbox", { name: "Barmark to read" });
	const reading = (page: Page) => page.locator("[data-reading]");
	let errors: string[] = [];
	test.beforeEach(({ page }) => {
		errors = watchErrors(page);
	});
	test.afterEach(() => {
		expect(errors).toEqual([]);
	});

	test("typing reads at once and keeps the URL", async ({ page }) => {
		await page.goto("/try");
		await untilUrl(page, () => box(page).fill("C7b9/E"), /\/try\?q=C7b9%2FE$/);
		await expect(reading(page)).toContainText("C seven flat nine over E");
	});

	test("a shared link opens with its reading", async ({ page }) => {
		await page.goto("/try?q=key%3A%20D%0A%7C%20D%20%7C%20A%20%7C");
		await expect(box(page)).toHaveValue("key: D\n| D | A |");
		await expect(reading(page).locator("pre")).toContainText("| D | A |");
		await expect.poll(() => chartText(page, "[data-reading]")).toMatch(/bar 1: D.*bar 2: A/);
	});

	test("a shared link never shows the opening example first", async ({ page }) => {
		const { release } = await holdScript(page);
		await page.goto("/try?q=G7", { waitUntil: "commit" });
		await page.locator("[data-reading]").waitFor({ state: "attached" });
		await expect(reading(page)).toBeHidden();
		await release();
		await expect(reading(page)).toContainText("G seven");
		await expect(reading(page)).toBeVisible();
	});

	test("a selection made before the page's script runs is kept, and the focus stays: typing replaces it", async ({
		page,
	}) => {
		const { release } = await holdScript(page);
		await page.goto("/try", { waitUntil: "commit" });
		await expect(box(page)).toHaveValue("Cø");
		await box(page).selectText();
		await release();
		await scriptRan(page, "barmark-chart");
		await expect(box(page)).toBeFocused();
		await page.keyboard.insertText("| D |");
		await expect(box(page)).toHaveValue("| D |");
		await expect.poll(() => chartText(page, "[data-reading]")).toMatch(/bar 1: D/);
	});

	test("an edit made before the page's script runs is read once it does", async ({ page }) => {
		const { release } = await holdScript(page);
		await page.goto("/try", { waitUntil: "commit" });
		await box(page).fill("C7");
		await release();
		await scriptRan(page, "barmark-chart");
		await expect(box(page)).toHaveValue("C7");
		await expect(reading(page)).toContainText("C seven");
		await expect.poll(() => chartText(page, "[data-reading]")).toContain("bar 1: C seven");
	});

	test("typing writes the URL once it pauses, not on every key", async ({ page }) => {
		await page.addInitScript(() => {
			const replace = history.replaceState.bind(history);
			Object.assign(window, { urlWrites: 0 });
			history.replaceState = (...args) => {
				Object.assign(window, {
					urlWrites: (window as unknown as { urlWrites: number }).urlWrites + 1,
				});
				return replace(...args);
			};
		});
		const writes = () =>
			page.evaluate(() => (window as unknown as { urlWrites: number }).urlWrites);
		await page.goto("/try");
		await untilUrl(page, () => box(page).fill("C"), /q=C$/);
		const before = await writes();
		await box(page).press("End");
		await box(page).pressSequentially("maj7(#11)/E");
		await expect(page).toHaveURL(/q=Cmaj7%28%2311%29%2FE$/);
		expect((await writes()) - before).toBeLessThanOrEqual(2);
	});

	test("a text too long to share stays out of the link, and the page says so", async ({ page }) => {
		await page.goto("/try");
		await untilUrl(page, () => box(page).fill("| D |"), /q=/);
		await box(page).evaluate((el: HTMLTextAreaElement) => {
			el.value = "| C |\n".repeat(400);
			el.dispatchEvent(new Event("input", { bubbles: true }));
		});
		await expect(page).toHaveURL(/\/try$/);
		await expect(page.getByText("Too long to keep in the link")).toBeVisible();
		await box(page).fill("| D |");
		await expect(page).toHaveURL(/q=/);
		await expect(page.getByText("Too long to keep in the link")).toBeHidden();
	});

	test("the suggestion fixes the chord", async ({ page }) => {
		await page.goto("/try");
		await untilUrl(page, () => box(page).fill("H7"), /q=H7$/);
		await page.getByRole("button", { name: "Try B7" }).click();
		await expect(box(page)).toHaveValue("B7");
		// The button goes with the error; the keyboard stays in the box.
		await expect(box(page)).toBeFocused();
		await expect(reading(page)).toContainText("B seven");
	});

	test("chips fill the box", async ({ page }) => {
		await page.goto("/try");
		await untilUrl(
			page,
			() => page.getByRole("button", { name: "{C E G}" }).click(),
			/q=%7BC\+E\+G%7D$/,
		);
		await expect(reading(page)).toContainText("notes C, E, G");
	});

	test("typing in a large chart doesn't wait for each reading", async ({ page }) => {
		await page.goto("/try");
		await expect(box(page)).toHaveValue("Cø");
		await box(page).evaluate((el: HTMLTextAreaElement) => {
			el.value = "| D | G |\n".repeat(4_000);
			el.dispatchEvent(new Event("input", { bubbles: true }));
		});
		await expect(reading(page).locator("pre")).toContainText("| D | G |");
		await box(page).press("End");
		const start = Date.now();
		await box(page).pressSequentially("| A |");
		expect(Date.now() - start).toBeLessThan(1_500);
		await expect(reading(page).locator("pre")).toContainText("| A |");
	});

	test("a chord shows its guitar diagram, with no switch", async ({ page }) => {
		await page.goto("/try");
		await expect
			.poll(() => diagramLabels(page, "[data-reading]"))
			.toEqual(["C minor seven flat five: muted, 3, 4, 3, 4, muted"]);
		await untilUrl(page, () => box(page).fill("F#m7b5"), /q=F%23m7b5$/);
		await expect
			.poll(async () => (await diagramLabels(page, "[data-reading]"))?.[0])
			.toMatch(/^F sharp minor seven flat five: /);
		await box(page).fill("{C3 G3 E4}");
		await expect
			.poll(() => diagramLabels(page, "[data-reading]"))
			.toEqual(["notes C three, G three, E four: muted, 3, muted, open, muted, open"]);
		// One pitch is a note, not a shape: no strip at all.
		await box(page).fill("{E}");
		await expect(reading(page)).toContainText("note E");
		await expect.poll(() => diagramLabels(page, "[data-reading]")).toBeNull();
		await expect(diagramGroup(page)).toHaveCount(0);
	});

	test("a chart shows the diagrams choice, Off, and On draws the strip", async ({ page }) => {
		await page.goto("/try");
		await untilUrl(page, () => page.getByRole("button", { name: "Gtr + Pno" }).click(), /q=part/);
		await expect(diagramRadio(page, "Off")).toBeChecked();
		expect(await diagramLabels(page, "[data-reading]")).toBeNull();
		await diagramRadio(page, "On").check();
		await expect
			.poll(() => diagramLabels(page, "[data-reading]"))
			.toEqual([
				"G: 3, 2, open, open, open, 3",
				"C: muted, 3, 2, open, 1, open",
				"D: muted, muted, open, 2, 3, 2",
				"G over B: muted, 2, open, open, open, 3",
				"E minor: open, 2, 2, open, open, open",
			]);
		// Not kept in the link.
		await expect(page).toHaveURL(/^[^#]*\?q=part[^&]*$/);
		await diagramRadio(page, "Off").check();
		await expect.poll(() => diagramLabels(page, "[data-reading]")).toBeNull();
		// A chord takes the choice away.
		await box(page).fill("C");
		await expect(diagramGroup(page)).toHaveCount(0);
	});

	test("a chord's diagram stays the regular size, Large chosen for a chart or not", async ({
		page,
	}) => {
		await page.goto("/try");
		await expect.poll(() => diagramLabels(page, "[data-reading]")).not.toBeNull();
		const regular = (await diagramBox(page, "[data-reading]")) ?? [];
		await untilUrl(page, () => box(page).fill("| D | A |"), /q=%7C/);
		await chooseDiagrams(page, "Large", "[data-reading]");
		await box(page).fill("Cø");
		await expect(diagramGroup(page)).toHaveCount(0);
		await expect.poll(() => diagramLabels(page, "[data-reading]")).not.toBeNull();
		expect(await diagramBox(page, "[data-reading]")).toEqual(regular);
		// Back to a chart, the choice is still Large.
		await box(page).fill("| D | A |");
		await expect(diagramRadio(page, "Large")).toBeChecked();
	});

	test("a shared link to a chord shows its diagram once the page is ready", async ({ page }) => {
		await page.goto("/try?q=G7alt");
		await expect(reading(page)).toContainText("G seven altered");
		await expect
			.poll(() => diagramLabels(page, "[data-reading]"))
			.toEqual(["G seven altered: 3, 2, 3, muted, muted, muted, altered tones not shown"]);
	});

	for (const width of [1280, 432, 390, 360, 320])
		test(`the window's bar keeps its height whether the reading is a chord or a chart, ${width} wide`, async ({
			page,
		}) => {
			await page.setViewportSize({ width, height: 900 });
			await page.goto("/try");
			const bar = page
				.locator("section.device-window", {
					has: page.getByRole("heading", { name: "Barmark reads" }),
				})
				.locator("header.window-bar");
			await untilUrl(page, () => box(page).fill("C"), /q=C$/);
			await expect(diagramGroup(page)).toHaveCount(0);
			const chord = (await bar.boundingBox())?.height;
			await box(page).fill("| D | A |");
			await expect(diagramGroup(page)).toBeVisible();
			const chart = (await bar.boundingBox())?.height;
			expect(chart).toBe(chord);
		});

	test("a long paste does not freeze the page", async ({ page }) => {
		await page.goto("/try");
		await expect(box(page)).toHaveValue("Cø");
		const start = Date.now();
		// fill() is itself slow on this much text: set it as a paste would.
		await box(page).evaluate((el: HTMLTextAreaElement) => {
			el.value = "| C |\n".repeat(10_000);
			el.dispatchEvent(new Event("input", { bubbles: true }));
		});
		await expect(page.getByText(/Too long to preview here: 60,000 characters/)).toBeVisible();
		expect(Date.now() - start).toBeLessThan(3000);
		await box(page).fill("Cø");
		await expect(reading(page)).toContainText("C minor seven flat five");
	});
});

test.describe("navigating inside the site", () => {
	const unrendered = (page: Page) =>
		page.evaluate(
			() =>
				[...document.querySelectorAll("main :is(barmark-chart, barmark-score)")].filter(
					(c) => !c.shadowRoot?.textContent?.trim(),
				).length,
		);

	test("Read the syntax shows every example rendered", async ({ page }) => {
		await page.goto("/");
		await page.getByRole("link", { name: "Read the syntax" }).click();
		await expect(page).toHaveURL(/\/syntax$/);
		await expect.poll(() => page.locator("main barmark-chart").count()).toBeGreaterThan(30);
		expect(await unrendered(page)).toBe(0);
	});

	test("a page whose URL already says its query never rewrites it, so a click made at once is not lost", async ({
		page,
	}) => {
		// The page's own history writes, from the start.
		const writes: string[] = [];
		await page.exposeFunction("__write", (s: string) => writes.push(s));
		await page.addInitScript(() => {
			const replace = history.replaceState.bind(history);
			history.replaceState = (data, unused, url) => {
				if (url !== undefined && url !== null)
					(window as unknown as { __write: (s: string) => void }).__write(String(url));
				return replace(data, unused, url);
			};
		});
		for (const path of ["/syntax", "/syntax?q=sus", `/try?q=${encodeURIComponent("| D |")}`]) {
			writes.length = 0;
			await page.goto(path);
			await page.waitForTimeout(1000);
			expect([path, writes]).toEqual([path, []]);
		}
	});

	test("coming back home shows the demo rendered", async ({ page }) => {
		await page.goto("/syntax");
		await page.getByRole("link", { name: "barmark", exact: true }).click();
		await expect(page).toHaveURL(/\/$/);
		await expect.poll(() => chartText(page)).toContain("Greensleeves");
	});
});

test.describe("in a browser without setHTMLUnsafe", () => {
	test.beforeEach(async ({ page }) => {
		await page.addInitScript(() => {
			// Chrome before 124, Safari before 17.4, Firefox before 133.
			delete (Element.prototype as { setHTMLUnsafe?: unknown }).setHTMLUnsafe;
		});
	});

	test("typing still re-renders the chart", async ({ page }) => {
		const errors = watchErrors(page);
		await page.goto("/");
		const source = page.getByRole("textbox", { name: "Barmark source of the chart" });
		await source.press("ControlOrMeta+End");
		await source.pressSequentially("\n| Ebm7 |");
		await expect.poll(() => chartText(page)).toContain("E♭m");
		expect(errors).toEqual([]);
	});

	test("Read the syntax still shows every example rendered", async ({ page }) => {
		const errors = watchErrors(page);
		await page.goto("/");
		await page.getByRole("link", { name: "Read the syntax" }).click();
		await expect(page).toHaveURL(/\/syntax$/);
		await expect
			.poll(() =>
				page.evaluate(
					() =>
						[...document.querySelectorAll("main :is(barmark-chart, barmark-score)")].filter(
							(c) => !c.shadowRoot?.textContent?.trim(),
						).length,
				),
			)
			.toBe(0);
		expect(errors).toEqual([]);
	});
});

test("the home page's chart wears the light look: 15.5px chords, dark ink and the Noto fonts", async ({
	page,
}) => {
	await page.goto("/");
	await page
		.getByRole("textbox", { name: "Barmark source of the chart" })
		.fill("# Look\nkey: D\n## Verse\n| D | G |\nWords to sing\n### A note\ntime: 3/4\n| A |");
	await expect.poll(() => chartText(page)).toContain("Words to sing");
	await page.evaluate(() => document.fonts.ready);
	const look = await page.evaluate(() => {
		const root = document.querySelector("main :is(barmark-chart, barmark-score)")
			?.shadowRoot as ShadowRoot;
		const style = (sel: string) => getComputedStyle(root.querySelector(sel) as Element);
		return {
			chord: style(".bm-chord").fontSize,
			ink: style(".bm-chord").color,
			muted: style(".bm-meta").color,
			directive: style(".bm-directive").color,
			note: style(".bm-note").color,
			accent: style(".bm-chart").getPropertyValue("--bm-accent").trim(),
			lyrics: style(".bm-text:not(.bm-note)").fontFamily,
			noteFont: `${style(".bm-note").fontStyle} ${style(".bm-note").fontFamily}`,
			labels: [".bm-meta", ".bm-directive", ".bm-heading"].map((s) => style(s).fontFamily),
			letter: root.querySelector(".bm-rehearsal")?.textContent,
			italic: document.fonts.check('italic 14px "Noto Serif"'),
			upright: [...document.fonts].some(
				(f) => f.family.replaceAll('"', "") === "Noto Serif" && f.style === "normal",
			),
		};
	});
	expect(look.chord).toBe("15.5px");
	// The ink of the light panel: the page's own dark blue, the muted text and directives at three quarters of it.
	expect(look.ink).toBe("oklch(0.1396 0.05 262.12)");
	expect(look.muted).toBe(look.directive);
	expect(look.muted).toContain("0.75)");
	expect(look.note).toBe(look.ink);
	expect(look.accent).toContain("13.96%");
	expect(look.lyrics).toContain("Noto Serif");
	expect(look.noteFont).toMatch(/^italic .*Noto Serif/);
	for (const family of look.labels) expect(family).toContain("Noto Sans");
	expect(look.letter).toBe("A");
	expect(look.italic).toBe(true);
	expect(look.upright).toBe(true);
});

test("a chart on the dark page keeps the dark look: white ink, the amber accent", async ({
	page,
}) => {
	// Every page but the home page draws its charts straight on the dark ground.
	// Try It draws the link's chart: its first chord says the chart read is that one.
	const pages: [path: string, first?: string][] = [
		["/get-started"],
		["/syntax"],
		[`/try?q=${encodeURIComponent("| D | A |")}`, "D"],
	];
	for (const [path, first] of pages) {
		await page.goto(path);
		// One read, repeated until it answers: on Try It the page's script swaps the
		// prerendered chart for a new element, which is empty for a few tens of
		// milliseconds. Waiting for a chord and then reading it in a second step can
		// land in that gap, where there is no chord and reading its colour throws (it
		// failed on CI that way twice).
		const look = () =>
			page.evaluate(() => {
				const el = document.querySelector("main :is(barmark-chart, barmark-score)");
				const chart = el?.shadowRoot?.querySelector(".bm-chart");
				const chord = el?.shadowRoot?.querySelector(".bm-chord");
				if (!el || !chart || !chord) return null;
				return {
					theme: el.getAttribute("theme"),
					ink: getComputedStyle(chord).color,
					accent: getComputedStyle(chart).getPropertyValue("--bm-accent").trim(),
					first: chord.textContent?.trim(),
				};
			});
		await expect
			.poll(async () => {
				const seen = await look();
				return seen && { path, ...seen, first: first === undefined ? undefined : seen.first };
			})
			.toEqual({ path, theme: "dark", ink: "rgb(255, 255, 255)", accent: "#e8a56a", first });
	}
});

test("the editor drives one <barmark-score> element through its text property", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await page.goto("/");
	await page.waitForFunction(() => customElements.get("barmark-score"));
	const chart = await page.evaluateHandle(() => document.querySelector("main barmark-score"));
	await page
		.getByRole("textbox", { name: "Barmark source of the chart" })
		.fill("## Bridge\n| Ebm7 |");
	await expect.poll(() => chartText(page)).toContain("E♭m");
	const same = await chart.evaluate((el) => ({
		connected: el?.isConnected,
		text: (el as HTMLElement & { text: string | null }).text,
		theme: el?.shadowRoot?.querySelector(".bm-chart")?.getAttribute("data-theme"),
	}));
	expect(same).toEqual({ connected: true, text: "## Bridge\n| Ebm7 |", theme: "light" });
	expect(errors).toEqual([]);
});

test("Edwin is registered once, from one file", async ({ page }) => {
	const files = new Set<string>();
	page.on("request", (r) => {
		if (/Edwin/i.test(r.url())) files.add(new URL(r.url()).pathname);
	});
	await page.goto("/");
	await page.waitForFunction(() => customElements.get("barmark-chart"));
	await page.evaluate(() => document.fonts.ready);
	const faces = await page.evaluate(
		() =>
			[...document.styleSheets]
				.flatMap((sheet) => [...sheet.cssRules])
				.filter((r) => r instanceof CSSFontFaceRule && r.style.fontFamily.includes("barmark Edwin"))
				.length,
	);
	expect(faces).toBe(1);
	expect([...files]).toEqual(["/fonts/Edwin-Roman.otf"]);
});

test.describe("without JavaScript", () => {
	test.use({ javaScriptEnabled: false });

	test("the home page shows the rendered demo", async ({ page }) => {
		await page.goto("/");
		expect(await chartText(page)).toContain("Greensleeves");
	});

	test("the guide shows every row, whatever the link says", async ({ page }) => {
		await page.goto("/syntax?q=repeat&cat=repeats");
		const rows = page.locator("[data-row]");
		expect(await rows.count()).toBeGreaterThan(30);
		await expect(page.locator("[data-row][hidden]")).toHaveCount(0);
	});
});

test.describe("on a phone", () => {
	test.use({ viewport: { width: 360, height: 800 } });

	/** The first chart under `main`: its width against its window's, and each grid row's bars by line. */
	const wrapped = (page: Page) =>
		page.evaluate(() => {
			const chart = document.querySelector("main :is(barmark-chart, barmark-score)") as HTMLElement;
			const body = chart.closest(".overflow-x-auto") as HTMLElement;
			const lines = (cells: Element[]) => {
				const tops = cells.map((c) => Math.round(c.getBoundingClientRect().top));
				return [...new Set(tops)].map((t) => tops.filter((x) => x === t).length);
			};
			const root = chart.shadowRoot;
			return {
				fits: body.scrollWidth <= body.clientWidth,
				chart: chart.getBoundingClientRect().width,
				window: body.clientWidth,
				rows: [...(root?.querySelectorAll(".bm-grid > .bm-row") ?? [])].map((r) =>
					lines([...r.querySelectorAll(".bm-bar")]),
				),
				parts: [...(root?.querySelectorAll(".bm-system > [style*='--bm-p']") ?? [])].map((r) =>
					lines([...r.querySelectorAll("[style*='--bm-i']")]),
				),
			};
		});

	test("the rendered chart is as wide as its window and wraps its rows: nothing scrolls sideways", async ({
		page,
	}) => {
		await page.goto("/");
		await expect.poll(async () => (await wrapped(page)).rows.length).toBeGreaterThan(0);
		const drawn = await wrapped(page);
		expect(drawn.chart).toBeLessThanOrEqual(drawn.window);
		expect(drawn.fits).toBe(true);
		// A four-bar row does not fit a phone: it breaks, and no bar is lost.
		expect(drawn.rows.some((r) => r.length > 1)).toBe(true);
	});

	const WIDE = `?q=${encodeURIComponent("| Cmaj7 | Fmaj7 | G7sus4 | Cmaj7 | Am7 | Fmaj7 | G7sus4 | Cmaj7 |")}`;
	test("/try: a row wider than the screen wraps onto more lines, every bar kept", async ({
		page,
	}) => {
		await page.goto(`/try${WIDE}`);
		// The link's chart is drawn once the page has read it: wait for its eight bars.
		const bars = async () => (await wrapped(page)).rows.map((r) => r.reduce((a, b) => a + b, 0));
		await expect.poll(bars).toEqual([8]);
		const drawn = await wrapped(page);
		expect(drawn.rows[0]?.length).toBeGreaterThan(1);
		expect(drawn.fits).toBe(true);
	});

	const SYSTEM = `?q=${encodeURIComponent(
		"# T\npart: Gtr = Guitar\npart: Pno = Piano\n## A\nGtr | G | C | G | D | Em | C | G | D |\nPno | G/B | C | Em | D | Em7 | Cmaj7 | G/B | D7 |\n",
	)}`;
	test("/try: a system wider than the screen wraps as a whole, each part breaking at the same bars", async ({
		page,
	}) => {
		await page.goto(`/try${SYSTEM}`);
		const bars = async () => (await wrapped(page)).parts.map((r) => r.reduce((a, b) => a + b, 0));
		await expect.poll(bars).toEqual([8, 8]);
		const drawn = await wrapped(page);
		const [guitar = [], piano = []] = drawn.parts;
		expect(guitar.length).toBeGreaterThan(1);
		expect(piano).toEqual(guitar);
		expect(drawn.fits).toBe(true);
	});

	for (const path of [
		"/",
		"/syntax",
		"/try",
		"/get-started",
		"/faq",
		"/packages",
		"/packages/midi",
		"/packages/render",
	])
		test(`${path} never scrolls sideways`, async ({ page }) => {
			await page.goto(path);
			const [scroll, client] = await page.evaluate(() => [
				document.documentElement.scrollWidth,
				document.documentElement.clientWidth,
			]);
			expect(scroll).toBeLessThanOrEqual(client);
		});

	for (const path of ["/packages/midi", "/packages/render"])
		test(`${path}: a wide README table and code block scroll inside themselves, reachable by keyboard`, async ({
			page,
		}) => {
			await page.goto(path);
			const read = () =>
				page.evaluate(() =>
					[...document.querySelectorAll(".readme .readme-scroll")].map((el) => ({
						tag: el.tagName,
						wide: el.scrollWidth > el.clientWidth + 1,
						overflow: getComputedStyle(el).overflowX,
						tabIndex: (el as HTMLElement).tabIndex,
						role: el.getAttribute("role"),
						label: el.getAttribute("aria-label") ?? "",
						inside: el.getBoundingClientRect().right <= document.documentElement.clientWidth + 0.5,
					})),
				);
			// The page makes a box a tab stop once it has hydrated and measured it.
			await expect.poll(async () => (await read()).some((b) => b.tabIndex === 0)).toBe(true);
			const boxes = await read();
			const wide = boxes.filter((b) => b.wide);
			expect(wide.some((b) => b.tag === "DIV")).toBe(true); // a table
			expect(wide.some((b) => b.tag === "PRE")).toBe(true); // a code block
			expect(boxes.some((b) => !b.wide)).toBe(true);
			for (const box of boxes) {
				expect(box.overflow).toBe("auto");
				expect(box.role).toBe("region");
				expect(box.label).toMatch(/^(Code|Table)(: .+)?$/);
				// A tab stop exactly while there is something to scroll to.
				expect([box.label, box.tabIndex]).toEqual([box.label, box.wide ? 0 : -1]);
				expect(box.inside).toBe(true);
			}
			// A wide one scrolls by keyboard once it has focus.
			const first = page.locator(".readme .readme-scroll").nth(boxes.findIndex((b) => b.wide));
			await first.focus();
			await expect(first).toBeFocused();
			const outline = await first.evaluate((el) => getComputedStyle(el).outlineStyle);
			expect(outline).not.toBe("none");
			const before = await first.evaluate((el) => el.scrollLeft);
			await page.keyboard.press("ArrowRight");
			await expect.poll(() => first.evaluate((el) => el.scrollLeft)).toBeGreaterThan(before);
			// No row of a README table is drawn hundreds of pixels tall.
			const tallest = await page.evaluate(() =>
				Math.max(
					...[...document.querySelectorAll(".readme tr")].map(
						(tr) => tr.getBoundingClientRect().height,
					),
				),
			);
			expect(tallest).toBeLessThan(400);
		});
});

test.describe("package pages on a wide screen", () => {
	test.use({ viewport: { width: 1280, height: 900 } });
	test("/packages/render: a README table uses the page's width, its rows a few lines tall", async ({
		page,
	}) => {
		await page.goto("/packages/render");
		const sizes = await page.evaluate(() => ({
			table: document.querySelector(".readme table")?.getBoundingClientRect().width ?? 0,
			prose: document.querySelector(".readme p")?.getBoundingClientRect().width ?? 0,
			tallest: Math.max(
				...[...document.querySelectorAll(".readme tr")].map(
					(tr) => tr.getBoundingClientRect().height,
				),
			),
		}));
		expect(sizes.table).toBeGreaterThan(sizes.prose);
		expect(sizes.table).toBeGreaterThan(900);
		expect(sizes.tallest).toBeLessThan(200);
	});
	test("/packages/midi: a README box that does not scroll is no tab stop", async ({ page }) => {
		await page.goto("/packages/midi");
		await page.waitForLoadState("networkidle");
		const stops = await page.evaluate(() =>
			[...document.querySelectorAll(".readme .readme-scroll")].map((el) => [
				el.scrollWidth > el.clientWidth + 1,
				(el as HTMLElement).tabIndex,
			]),
		);
		for (const [wide, tabIndex] of stops) expect(tabIndex).toBe(wide ? 0 : -1);
		expect(stops.some(([wide]) => !wide)).toBe(true);
	});
});

test("the source editor shows keyboard focus", async ({ page }) => {
	await page.goto("/");
	const source = page.getByRole("textbox", { name: "Barmark source of the chart" });
	await source.focus();
	await page.keyboard.press("Shift+Tab");
	await page.keyboard.press("Tab");
	await expect(source).toBeFocused();
	const outline = await source.evaluate((el) => getComputedStyle(el).outlineStyle);
	expect(outline).not.toBe("none");
});

test("the guide's controls meet WCAG contrast on the dark ground", async ({ page }) => {
	await page.goto("/syntax");
	const ratios = await page.evaluate(() => {
		const canvas = document.createElement("canvas");
		canvas.width = canvas.height = 1;
		const ctx = canvas.getContext("2d", { willReadFrequently: true });
		if (!ctx) throw new Error("no canvas");
		const ground = getComputedStyle(document.body).backgroundColor;
		// The colour as painted over the ground, in sRGB.
		const paint = (color: string) => {
			ctx.fillStyle = ground;
			ctx.fillRect(0, 0, 1, 1);
			ctx.fillStyle = color;
			ctx.fillRect(0, 0, 1, 1);
			return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
		};
		const luminance = (rgb: number[]) => {
			const [r, g, b] = rgb.map((v) => {
				const c = v / 255;
				return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
			});
			return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
		};
		const ratio = (color: string) => {
			const [a, b] = [luminance(paint(color)), luminance(paint(ground))].sort((x, y) => y - x);
			return ((a ?? 0) + 0.05) / ((b ?? 0) + 0.05);
		};
		const input = document.querySelector("#guide-search") as HTMLElement;
		const chip = document.querySelector('[data-chip="bars"]') as HTMLElement;
		return {
			searchBorder: ratio(getComputedStyle(input.parentElement as HTMLElement).borderTopColor),
			chipBorder: ratio(getComputedStyle(chip).borderTopColor),
			placeholder: ratio(getComputedStyle(input, "::placeholder").color),
		};
	});
	expect(ratios.searchBorder).toBeGreaterThanOrEqual(3);
	expect(ratios.chipBorder).toBeGreaterThanOrEqual(3);
	expect(ratios.placeholder).toBeGreaterThanOrEqual(4.5);
});

test("every input has a name and every link has text", async ({ page }) => {
	for (const path of [
		"/",
		"/syntax",
		"/try",
		"/get-started",
		"/faq",
		"/packages",
		"/packages/score",
	]) {
		await page.goto(path);
		const unnamed = await page.evaluate(() => {
			const bad: string[] = [];
			for (const el of document.querySelectorAll("input, textarea, select")) {
				const id = el.getAttribute("id");
				const labelled =
					(id && document.querySelector(`label[for="${id}"]`)) || el.closest("label");
				if (!labelled?.textContent?.trim() && !el.getAttribute("aria-label"))
					bad.push(el.outerHTML.slice(0, 60));
			}
			for (const a of document.querySelectorAll("a"))
				if (!a.textContent?.trim() && !a.getAttribute("aria-label"))
					bad.push(a.outerHTML.slice(0, 60));
			return bad;
		});
		expect(unnamed, path).toEqual([]);
	}
});

test("Vercel Analytics and Speed Insights load once each, from the site's own origin", async ({
	page,
}) => {
	await page.goto("/");
	await page.getByRole("link", { name: "FAQ" }).click();
	await expect(page).toHaveURL(/\/faq$/);
	const scripts = await page.evaluate(() =>
		[...document.querySelectorAll("script[src*='insights']")].map((s) => s.getAttribute("src")),
	);
	expect(scripts.toSorted()).toEqual([
		"/_vercel/insights/script.js",
		"/_vercel/speed-insights/script.js",
	]);
});

test("the home page's buttons share one size and one font", async ({ page }) => {
	await page.goto("/");
	const looks = await page.evaluate(() =>
		[...document.querySelectorAll("main a.button-accent-solid, main a.button-outline")].map((a) => {
			const fonts = [a, ...a.querySelectorAll("*")]
				.filter((el) => el.textContent?.trim())
				.map((el) => `${getComputedStyle(el).fontFamily} ${getComputedStyle(el).fontSize}`);
			return JSON.stringify({
				height: Math.round(a.getBoundingClientRect().height),
				radius: getComputedStyle(a).borderRadius,
				fonts: [...new Set(fonts)],
			});
		}),
	);
	expect(looks.length).toBeGreaterThan(1);
	expect(new Set(looks).size, looks.join("\n")).toBe(1);
});

test.describe("the FAQ", () => {
	const questions = (page: Page) => page.getByRole("navigation", { name: "Questions" });

	test("on a wide screen the questions sit beside the answers and stay in view", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		await page.goto("/faq");
		const nav = await questions(page).boundingBox();
		const answer = await page.locator("main section").first().boundingBox();
		expect(nav && answer && nav.x + nav.width <= answer.x).toBe(true);
		await page.locator("#help").scrollIntoViewIfNeeded();
		const after = await questions(page).boundingBox();
		expect(after && after.y >= 0 && after.y < 200).toBe(true);
	});

	test("the question being read is marked in the list", async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		await page.goto("/faq");
		await page.locator("#open-source").evaluate((h) => h.scrollIntoView({ block: "start" }));
		await expect(questions(page).locator('a[aria-current="true"]')).toHaveAttribute(
			"href",
			"#open-source",
		);
	});

	test("on a phone the questions come first, above the answers", async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 800 });
		await page.goto("/faq");
		const nav = await questions(page).boundingBox();
		const answer = await page.locator("main section").first().boundingBox();
		expect(nav && answer && nav.y + nav.height <= answer.y).toBe(true);
	});
});

/** The lighter Verovio's WebAssembly, as the site's own build serves it beside the worker (hashed). */
const ENGRAVER_WASM =
	/^http:\/\/localhost:\d+\/_app\/immutable\/workers\/assets\/verovio-module-[\w-]+\.wasm$/;

/**
 * Stock Verovio's chunk in the built site, the largest file under workers/chunks/ (about 8 MB;
 * the lighter build's glue, about 29 kB, and a stub are chunks there too). Read when a test
 * asks, after the web server has built the site.
 */
const stockChunk = () => {
	const dir = fileURLToPath(
		new URL("../.vercel/output/static/_app/immutable/workers/chunks", import.meta.url),
	);
	const [largest] = readdirSync(dir)
		.map((f) => ({ f, bytes: statSync(join(dir, f)).size }))
		.sort((a, b) => b.bytes - a.bytes);
	if (!largest || largest.bytes < 5_000_000) throw new Error("no stock Verovio chunk in the build");
	return `/_app/immutable/workers/chunks/${largest.f}`;
};

test.describe("the score", () => {
	const source = (page: Page) => page.getByRole("textbox", { name: "Barmark source of the chart" });
	let errors: string[] = [];
	test.beforeEach(({ page }) => {
		errors = watchErrors(page);
	});
	test.afterEach(() => {
		expect(errors).toEqual([]);
	});

	test("the guide's lead sheet keeps its melody row in the grid", async ({ page }) => {
		await page.goto("/syntax");
		const score = page.getByRole("region", { name: "A lead sheet, as a grid or a score" });
		await score.locator("barmark-score").scrollIntoViewIfNeeded();
		const grid = await score.locator("barmark-score").evaluate((el) => ({
			melody: el.getAttribute("melody"),
			pitches: el.shadowRoot?.querySelectorAll(".bm-pitch").length ?? -1,
			text: el.shadowRoot?.textContent ?? "",
		}));
		expect(grid.melody).toBeNull();
		// Its seven melody notes, G B C E D A G, each a pitch name under the chords.
		expect(grid.pitches).toBe(7);
		expect(grid.text).toContain("Vox.Mel");
	});

	test("the home page starts loading Verovio from the site when a reader reaches for Score", async ({
		page,
	}) => {
		const engine: string[] = [];
		page.on("request", (r) => {
			if (/worker|verovio|wasm/i.test(r.url())) engine.push(r.url());
		});
		await page.goto("/");
		await page.waitForFunction(() => customElements.get("barmark-score"));
		await page.waitForLoadState("networkidle");
		expect(engine).toEqual([]);
		const wasm = page.waitForRequest(ENGRAVER_WASM);
		await viewRadio(page, "Score").hover();
		await wasm;
	});

	test("Try It's chart starts loading Verovio from the site once the page is idle", async ({
		page,
	}) => {
		const wasm = page.waitForRequest(ENGRAVER_WASM);
		await page.goto(`/try?q=${encodeURIComponent("key: G\n| G | C |")}`);
		await expect(page.locator("[data-reading] barmark-score")).toHaveAttribute("preload", "idle");
		await wasm;
	});

	test("the home page loads Verovio only on intent, and draws the score as SVG", async ({
		page,
	}) => {
		const engine: string[] = [];
		page.on("request", (r) => {
			if (/worker|verovio|wasm/i.test(r.url())) engine.push(r.url());
		});
		const warnings: string[] = [];
		page.on("console", (m) => {
			if (m.type() === "warning") warnings.push(m.text());
		});
		await page.goto("/");
		await page.waitForFunction(() => customElements.get("barmark-score"));
		await page.waitForLoadState("networkidle");
		expect(engine).toEqual([]);
		await pressScore(page);
		// Verovio came from the site itself: the lighter build's .wasm, on the page's own origin.
		expect(engine.filter((u) => ENGRAVER_WASM.test(u))).toHaveLength(1);
		expect(engine.filter((u) => !u.startsWith(new URL(page.url()).origin))).toEqual([]);
		expect(warnings.filter((w) => w.includes("Verovio"))).toEqual([]);
		expect(await scoreText(page)).toContain("Greensleeves");
		const score = page.locator("main barmark-score");
		await expect(viewRadio(page, "Score")).toBeChecked();
		await expect(score.getByRole("img", { name: "Greensleeves" })).toBeVisible();
		// Chord symbols as the chart spells them.
		const chords = await scoreChords(page);
		expect(chords.slice(0, 4)).toEqual(["Am", "G", "F", "E"]);
	});

	test("a score loads the lite build from the site's own origin, with no fallback warning", async ({
		page,
	}) => {
		const warnings: string[] = [];
		page.on("console", (m) => {
			if (m.type() === "warning") warnings.push(m.text());
		});
		const requested: string[] = [];
		page.on("request", (r) => requested.push(r.url()));
		const fetched: { url: string; status: number; bytes: number }[] = [];
		page.on("requestfinished", async (r) => {
			const response = await r.response();
			const sizes = await r.sizes();
			fetched.push({
				url: r.url(),
				status: response?.status() ?? 0,
				bytes: sizes.responseBodySize,
			});
		});
		await page.goto("/");
		await pressScore(page);
		await expect(
			page.locator("main barmark-score").getByRole("img", { name: "Greensleeves" }),
		).toBeVisible();
		// The .wasm's record is written once its sizes are read: poll the whole answer, not find-then-read.
		await expect
			.poll(() => fetched.filter((f) => ENGRAVER_WASM.test(f.url)).map((f) => f.status))
			.toEqual([200]);
		expect(warnings.filter((w) => /was not used|Verovio/.test(w))).toEqual([]);
		// Nothing came from jsDelivr, and stock Verovio's chunk (imported only on a fallback;
		// matched by its built name, which changes with each build) was not asked for.
		expect(requested.filter((u) => u.includes("cdn.jsdelivr.net"))).toEqual([]);
		const stock = stockChunk();
		expect(requested.filter((u) => u.endsWith(stock))).toEqual([]);
		const origin = new URL(page.url()).origin;
		console.log(
			`engraver transfer: ${fetched
				.filter((f) => /\/_app\/immutable\/workers\//.test(f.url))
				.map((f) => `${f.url.slice(origin.length)} ${f.bytes} B`)
				.join(", ")}`,
		);
	});

	test("the score follows the source as it is edited", async ({ page }) => {
		await page.goto("/");
		await pressScore(page);
		await source(page).fill("# Changed Song\nkey: G\n| G | C |");
		await expect.poll(() => scoreText(page), { timeout: 15_000 }).toContain("Changed Song");
		await expect.poll(() => scoreChords(page)).toEqual(["G", "C"]);
	});

	test("the chord spelling is the grid's: Score sets it aside, Grid brings it back", async ({
		page,
	}) => {
		await page.goto("/");
		const spelling = page.getByRole("radiogroup", { name: "Chord spelling" });
		await pressScore(page);
		await expect(spelling.getByRole("radio", { name: "Nashville" })).toBeDisabled();
		await pressGrid(page);
		await expect(spelling.getByRole("radio", { name: "Nashville" })).toBeEnabled();
	});

	test("sharps and flats in the score's chord symbols are drawn: the element brings Verovio's font", async ({
		page,
	}) => {
		await page.goto(`/try?q=${encodeURIComponent("key: E\n| C#m7 | Bb |")}`);
		await pressScore(page, "[data-reading]");
		await expect
			.poll(() =>
				page.evaluate(async () => {
					await document.fonts.ready;
					return [...document.fonts].some((f) => f.family === "Leipzig" && f.status === "loaded");
				}),
			)
			.toBe(true);
		// The package registers it, once; no site code copies it.
		expect(await page.locator("head style[data-barmark-score-font]").count()).toBe(1);
		expect(await page.locator("style[data-verovio-font]").count()).toBe(0);
		// The sharp is a Leipzig glyph between C and m7, drawn with a width of its own.
		const sharp = await page.evaluate(() => {
			const glyph = document
				.querySelector("[data-reading] barmark-score")
				?.shadowRoot?.querySelector(
					'.bms-score g.harm tspan[font-family="Leipzig"]',
				) as SVGTextContentElement | null;
			return glyph ? glyph.getComputedTextLength() : 0;
		});
		expect(sharp).toBeGreaterThan(0);
		// SMuFL's chord-symbol sharp and flat (csymAccidentalSharp, csymAccidentalFlat).
		expect(await scoreChords(page)).toEqual(["C\uEA66m7", "B\uEA64"]);
	});

	test("the element's own Grid / Score switch is legible on the dark page, themed by the element itself", async ({
		page,
	}) => {
		// Get Started's score keeps the element's switch (the home page draws its own, in its window's header).
		await page.goto("/get-started");
		await page.waitForFunction(() => customElements.get("barmark-score"));
		const looks = await page.evaluate(() => {
			const root = document.querySelector("main barmark-score")?.shadowRoot;
			const lum = (color: string) => {
				const [r, g, b] = (color.match(/[\d.]+/g) ?? []).map(Number);
				return (0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0)) / 255;
			};
			return [...(root?.querySelectorAll(".bms-switch [data-view]") ?? [])].map((b) =>
				lum(getComputedStyle(b).color),
			);
		});
		expect(looks.length).toBe(2);
		for (const l of looks) expect(l).toBeGreaterThan(0.7);
	});

	test("Try It's preview switches to Score and engraves again as you type", async ({ page }) => {
		await page.goto(`/try?q=${encodeURIComponent("# Tried\n| D | A |")}`);
		const box = page.getByRole("textbox", { name: "Barmark to read" });
		await pressScore(page, "[data-reading]");
		expect(await scoreText(page, "[data-reading]")).toContain("Tried");
		await box.fill("# Retyped\n| D | A | G |");
		await expect
			.poll(() => scoreText(page, "[data-reading]"), { timeout: 15_000 })
			.toContain("Retyped");
	});

	test("Try It's diagrams choice is the grid's: Score sets it aside, and a new chart starts on Grid", async ({
		page,
	}) => {
		await page.goto(`/try?q=${encodeURIComponent("| D | A |")}`);
		const box = page.getByRole("textbox", { name: "Barmark to read" });
		await pressScore(page, "[data-reading]");
		await expect(diagramRadio(page, "Off")).toBeDisabled();
		// A chord takes the chart away; the next chart opens on Grid, its choice usable again.
		await box.fill("C");
		await expect(diagramGroup(page)).toHaveCount(0);
		await box.fill("| D | A |");
		await expect(diagramRadio(page, "Off")).toBeEnabled();
	});

	test.describe("on a phone", () => {
		test.use({ viewport: { width: 360, height: 800 } });
		test("the score scrolls inside its window, never the page", async ({ page }) => {
			await page.goto("/");
			await pressScore(page);
			const [scroll, client] = await page.evaluate(() => [
				document.documentElement.scrollWidth,
				document.documentElement.clientWidth,
			]);
			expect(scroll).toBeLessThanOrEqual(client);
		});
	});
});

test.describe("the score without JavaScript", () => {
	test.use({ javaScriptEnabled: false });
	test("the home page shows the Grid / Score switch, on Grid, over the drawn grid", async ({
		page,
	}) => {
		await page.goto("/");
		await expect(viewRadio(page, "Grid")).toBeChecked();
		await expect(viewRadio(page, "Score")).not.toBeChecked();
		expect(await chartText(page)).toContain("Greensleeves");
	});
});

test.describe("the key", () => {
	const source = (page: Page) => page.getByRole("textbox", { name: "Barmark source of the chart" });
	const keyButton = (page: Page) => page.getByRole("button", { name: /^Key: / });
	const menu = (page: Page) => page.getByRole("menu", { name: "Key" });
	/** Opens the menu, repeated until the page's script has run. */
	const open = (page: Page) =>
		expect(async () => {
			if (!(await menu(page).isVisible())) await keyButton(page).click();
			await expect(menu(page)).toBeVisible({ timeout: 1_000 });
		}).toPass({ timeout: 15_000 });
	let errors: string[] = [];
	test.beforeEach(({ page }) => {
		errors = watchErrors(page);
	});
	test.afterEach(() => {
		expect(errors).toEqual([]);
	});

	test("picking a key redraws the grid's chords, and the source stays as written", async ({
		page,
	}) => {
		await page.goto("/");
		await expect(keyButton(page)).toHaveAccessibleName("Key: Am");
		await source(page).fill("key: G\n| G | C |");
		await expect(keyButton(page)).toHaveAccessibleName("Key: G");
		await open(page);
		const items = menu(page).getByRole("menuitemradio");
		await expect(items).toHaveText([
			"G (original)",
			"Ab",
			"A",
			"Bb",
			"B",
			"C",
			"Db",
			"D",
			"Eb",
			"E",
			"F",
			"F#",
		]);
		await expect(menu(page).getByRole("menuitemradio", { name: "G (original)" })).toBeChecked();
		await menu(page).getByRole("menuitemradio", { name: "A", exact: true }).click();
		await expect(menu(page)).toBeHidden();
		await expect(keyButton(page)).toHaveAccessibleName("Key: A");
		await expect.poll(() => gridChords(page)).toEqual(["A", "D"]);
		await expect(source(page)).toHaveValue("key: G\n| G | C |");
	});

	test("in Score view a new key engraves the score again", async ({ page }) => {
		await page.goto("/");
		await source(page).fill("# Moved\nkey: G\n| G | C |");
		await pressScore(page);
		await expect.poll(() => scoreChords(page)).toEqual(["G", "C"]);
		await open(page);
		await menu(page).getByRole("menuitemradio", { name: "A", exact: true }).click();
		await expect.poll(() => scoreChords(page), { timeout: 15_000 }).toEqual(["A", "D"]);
	});

	test("a chart with no key offers distances", async ({ page }) => {
		await page.goto("/");
		await source(page).fill("| D | A |");
		await expect(keyButton(page)).toHaveAccessibleName("Key: Original");
		await open(page);
		await expect(menu(page).getByRole("menuitemradio")).toHaveText([
			"Original",
			"Up 1",
			"Up 2",
			"Up 3",
			"Up 4",
			"Up 5",
			"Up 6",
			"Down 1",
			"Down 2",
			"Down 3",
			"Down 4",
			"Down 5",
		]);
		await menu(page).getByRole("menuitemradio", { name: "Up 2" }).click();
		await expect(keyButton(page)).toHaveAccessibleName("Key: +2");
		await expect.poll(() => gridChords(page)).toEqual(["E", "B"]);
	});

	test("works from the keyboard: arrows move, Enter picks, Escape closes", async ({ page }) => {
		await page.goto("/");
		await source(page).fill("key: G\n| G | C |");
		await open(page);
		await page.keyboard.press("Escape");
		await expect(menu(page)).toBeHidden();
		await expect(keyButton(page)).toBeFocused();
		await page.keyboard.press("ArrowDown");
		await expect(menu(page).getByRole("menuitemradio", { name: "G (original)" })).toBeFocused();
		await page.keyboard.press("ArrowDown");
		await expect(menu(page).getByRole("menuitemradio", { name: "Ab" })).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(menu(page)).toBeHidden();
		await expect(keyButton(page)).toHaveAccessibleName("Key: Ab");
		await expect(keyButton(page)).toBeFocused();
		await expect.poll(() => gridChords(page)).toEqual(["A♭", "D♭"]);
	});
});

test("the footer's Verovio licence and its GPL are served as text", async ({ page, request }) => {
	await page.goto("/");
	const href = await page.locator("footer a", { hasText: "LGPL-3.0" }).getAttribute("href");
	expect(href).toBe("/licenses/Verovio-LGPL-3.0.txt");
	for (const path of [href ?? "", "/licenses/Verovio-GPL-3.0.txt"]) {
		const res = await request.get(path);
		expect([path, res.status()]).toEqual([path, 200]);
		expect(res.headers()["content-type"]).toContain("text/plain");
		expect(await res.text()).toContain("GENERAL PUBLIC LICENSE");
	}
});

test.describe("chord notes", () => {
	/** A colour's alpha as the page resolves it: 1 for an opaque ground. */
	const alpha = (loc: Locator) =>
		loc.evaluate((el) => {
			const c = getComputedStyle(el).backgroundColor;
			const g = document.createElement("canvas").getContext("2d");
			if (!g) throw new Error("no canvas");
			g.fillStyle = c;
			g.fillRect(0, 0, 1, 1);
			return (g.getImageData(0, 0, 1, 1).data[3] ?? 0) / 255;
		});

	test("home: pointing at a chord shows its notes on an opaque ground; moving away or Escape hides them", async ({
		page,
	}) => {
		await page.goto("/");
		const noted = page.locator("main barmark-score .bm-noted").first();
		const label = noted.locator(".bm-cn");
		await expect(label).toBeHidden();
		await noted.hover();
		await expect(label).toBeVisible();
		await expect(label).not.toHaveText("");
		expect(await alpha(label)).toBe(1);
		await page.getByRole("heading", { level: 1 }).hover();
		await expect(label).toBeHidden();
		await expect(async () => {
			await noted.hover();
			await expect(label).toBeVisible({ timeout: 500 });
			// Escape is the element's: its script has to have run.
			await page.keyboard.press("Escape");
			await expect(label).toBeHidden({ timeout: 500 });
		}).toPass({ timeout: 15_000 });
	});

	test("/syntax: a focused bar shows its chords' box on an opaque ground", async ({ page }) => {
		await page.goto("/syntax");
		const bar = page.locator("[data-rendered] barmark-chart .bm-bar[tabindex]").first();
		await bar.focus();
		const box = bar.locator(".bm-bar-notes");
		await expect(box).toBeVisible();
		expect(await alpha(box)).toBe(1);
	});

	/**
	 * For each guide example shown, with its first chord bar focused: where its notes box is
	 * cut off or covered. The box must lie inside what its scroller shows (a scroller that
	 * clips, its own rectangle; one that does not, nothing to clip), the scroller must not
	 * scroll down to it, and each corner of the box must be the box when the page is hit
	 * there (toBeVisible does not see clipping). [] when every box shows whole.
	 */
	const cutBoxes = (page: Page) =>
		page.evaluate(async () => {
			await document.fonts.ready;
			const out: string[] = [];
			const rows = [...document.querySelectorAll("tr[data-row]")].filter((r) =>
				r.checkVisibility(),
			);
			for (const row of rows) {
				const scroller = row.querySelector<HTMLElement>("[data-rendered]");
				const host = scroller?.querySelector("barmark-chart");
				const bar = host?.shadowRoot?.querySelector<HTMLElement>(".bm-bar[tabindex]");
				if (!scroller || !host?.shadowRoot || !bar) continue;
				bar.scrollIntoView({ block: "center" });
				bar.focus();
				const box = bar.querySelector(".bm-bar-notes")?.getBoundingClientRect();
				const id = row.getAttribute("data-row");
				if (!box || box.height === 0) {
					out.push(`${id}: no box`);
					continue;
				}
				const cs = getComputedStyle(scroller);
				if (cs.overflowX !== "visible" || cs.overflowY !== "visible") {
					const r = scroller.getBoundingClientRect();
					const inside =
						box.left >= r.left - 0.5 &&
						box.right <= r.left + scroller.clientWidth + 0.5 &&
						box.top >= r.top - 0.5 &&
						box.bottom <= r.top + scroller.clientHeight + 0.5;
					if (!inside)
						out.push(
							`${id}: outside its scroller by ${(box.bottom - r.top - scroller.clientHeight).toFixed(1)} px`,
						);
					if (scroller.scrollHeight > scroller.clientHeight + 1)
						out.push(`${id}: scroller scrolls down`);
				}
				const notes = bar.querySelector(".bm-bar-notes");
				for (const [x, y] of [
					[box.left + 2, box.top + 2],
					[box.right - 2, box.top + 2],
					[box.left + 2, box.bottom - 2],
					[box.right - 2, box.bottom - 2],
				] as const) {
					// At 1280 px the guide's table is wider than the page (as before chord notes): a
					// corner past the page's edge is the table's problem, not the box's.
					if (x > innerWidth || y > innerHeight) continue;
					const hit = host.shadowRoot.elementFromPoint(x, y);
					if (!hit || !notes?.contains(hit)) {
						out.push(`${id}: corner (${x.toFixed(0)}, ${y.toFixed(0)}) is not the box`);
						break;
					}
				}
			}
			return { checked: rows.length, out };
		});

	for (const width of [1280, 390])
		test(`at ${width} px every guide example's notes box shows whole, on /syntax and on Try It`, async ({
			page,
		}) => {
			test.setTimeout(60_000);
			await page.setViewportSize({ width, height: 900 });
			// Try It opens on a chord, with the guide's chord rows under it.
			for (const path of ["/syntax", "/try"]) {
				await page.goto(path);
				// Rechecked until the page's script has marked which scrollers scroll.
				await expect
					.poll(async () => {
						const r = await cutBoxes(page);
						return r.checked > 5 ? r.out : ["too few rows"];
					})
					.toEqual([]);
			}
		});

	// The element's script makes a chart's noted bars one tab stop (@barmark/render 0.29.0); without
	// it every bar with a chord would be one, hundreds on the guide.
	for (const path of ["/", "/syntax"])
		test(`${path}: each chart is one tab stop, however many of its bars hold chords`, async ({
			page,
		}) => {
			await page.goto(path);
			await expect
				.poll(() =>
					page.evaluate(() => {
						const roots = [...document.querySelectorAll("barmark-chart, barmark-score")].map(
							(host) => host.shadowRoot,
						);
						const count = (selector: string) =>
							roots.map((root) => root?.querySelectorAll(selector).length ?? 0);
						return {
							// Some chart here has several bars that take focus, so the test can fail.
							several: count(".bm-bar[tabindex]").some((n) => n > 1),
							chartsWithMoreThanOneStop: count('.bm-bar[tabindex="0"]').filter((n) => n > 1).length,
						};
					}),
				)
				.toEqual({ several: true, chartsWithMoreThanOneStop: 0 });
		});

	test("Try It: a chart redrawn after an edit keeps its chord notes", async ({ page }) => {
		await page.goto(`/try?q=${encodeURIComponent("| D | A |")}`);
		await page.getByLabel("Barmark to read").fill("| G7 | C |");
		const noted = page.locator("[data-reading] .bm-noted").first();
		await expect(noted).toContainText("G");
		await noted.hover();
		await expect(noted.locator(".bm-cn")).toBeVisible();
	});
});
