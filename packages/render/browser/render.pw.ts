import { expect, type Page, test } from "@playwright/test";

/** Evaluate inside a chart's shadow root. */
const inChart = <T>(page: Page, fn: (root: ShadowRoot) => T, selector = "barmark-chart") =>
	page
		.locator(selector)
		.first()
		.evaluate((el, src) => {
			const root = (el as HTMLElement).shadowRoot;
			if (!root) throw new Error("no shadow root");
			return new Function("root", `return (${src})(root)`)(root);
		}, fn.toString()) as Promise<T>;

/** The chart's pixels, cut to whole pixels so no page background shows at a fractional edge. */
async function chartPixels(page: Page, path: string) {
	await page.goto(path);
	await page.evaluate(() => document.fonts.ready);
	const box = await page.locator("barmark-chart").boundingBox();
	if (!box) throw new Error("no chart");
	const clip = { x: box.x, y: box.y, width: Math.floor(box.width), height: Math.floor(box.height) };
	return page.screenshot({ clip, fullPage: true });
}

/** Counts the page's requests for a path, from now on. */
function countFetches(page: Page, path: string): { count: number } {
	const fetches = { count: 0 };
	page.on("request", (r) => {
		if (r.url().endsWith(path)) fetches.count++;
	});
	return fetches;
}

/** How far any chord reaches past the right edge of its own bar, in px. */
const spillIn = (page: Page) =>
	inChart(page, (root) =>
		Math.max(
			0,
			...[...root.querySelectorAll(".bm-bar")].flatMap((bar) =>
				[...bar.querySelectorAll(".bm-chord")].map(
					(c) => c.getBoundingClientRect().right - bar.getBoundingClientRect().right,
				),
			),
		),
	);

/** Whether the chart scrolls sideways inside its own box. */
const chartScrolls = (page: Page) =>
	inChart(page, (root) => {
		const chart = root.querySelector(".bm-chart") as Element;
		return chart.scrollWidth > chart.clientWidth;
	});

const paper = (page: Page) =>
	inChart(
		page,
		(root) => getComputedStyle(root.querySelector(".bm-chart") as Element).backgroundColor,
	);

test.describe("isolation", () => {
	test("hostile page CSS changes nothing inside the chart", async ({ page }) => {
		const plain = await chartPixels(page, "/chart?width=900");
		const hostile = await chartPixels(page, "/hostile?width=900");
		expect(hostile.equals(plain)).toBe(true);
	});

	test("the font loads as barmark Edwin", async ({ page }) => {
		await page.goto("/chart");
		const loaded = await page.evaluate(async () => {
			await document.fonts.ready;
			return document.fonts.check('1em "barmark Edwin"');
		});
		expect(loaded).toBe(true);
	});
});

test.describe("themes", () => {
	test("auto follows the system; dark and light force themselves", async ({ page }) => {
		await page.goto("/chart");
		expect(await paper(page)).toBe("rgb(255, 253, 248)");
		await page.emulateMedia({ colorScheme: "dark" });
		expect(await paper(page)).toBe("rgb(27, 26, 24)");
		await page.goto("/chart?theme=light");
		expect(await paper(page)).toBe("rgb(255, 253, 248)");
		await page.emulateMedia({ colorScheme: "light" });
		await page.goto("/chart?theme=dark");
		expect(await paper(page)).toBe("rgb(27, 26, 24)");
	});

	test("the page's custom properties win", async ({ page }) => {
		await page.goto(`/chart?css=${encodeURIComponent("barmark-chart{--barmark-paper:#123456}")}`);
		expect(await paper(page)).toBe("rgb(18, 52, 86)");
	});

	test("printing is light", async ({ page }) => {
		await page.emulateMedia({ colorScheme: "dark", media: "print" });
		await page.goto("/chart");
		expect(await paper(page)).toBe("rgb(255, 253, 248)");
	});
});

test.describe("reflow", () => {
	for (const [name, width, css] of [
		["a phone", 360, ""],
		["400% zoom", 320, ""],
		["large text on a phone", 360, "barmark-chart{--barmark-size:2.5rem}"],
	] as const)
		for (const [chart, what] of [
			["long", "a long row"],
			["busy", "a busy bar"],
		] as const)
			test(`${what} wraps on ${name} without scrolling sideways`, async ({ page }) => {
				await page.setViewportSize({ width, height: 800 });
				await page.goto(
					`/chart?chart=${chart}&css=${encodeURIComponent(`body{margin:0}barmark-chart{margin:0}${css}`)}`,
				);
				const { scroll, client } = await page.evaluate(() => ({
					scroll: document.documentElement.scrollWidth,
					client: document.documentElement.clientWidth,
				}));
				expect(scroll).toBeLessThanOrEqual(client);
			});

	test("with wrap off, a long row stays one row on a phone, wider than its box", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 360, height: 800 });
		await page.goto("/chart?chart=long&wrap=off");
		const { display, grid, chart } = await inChart(page, (root) => {
			const g = root.querySelector(".bm-grid") as Element;
			return {
				display: getComputedStyle(g).display,
				grid: g.getBoundingClientRect().width,
				chart: (root.querySelector(".bm-chart") as Element).getBoundingClientRect().width,
			};
		});
		expect(display).toBe("grid");
		expect(grid).toBeGreaterThan(chart);
	});

	test("a wide screen keeps the columns aligned", async ({ page }) => {
		await page.setViewportSize({ width: 1600, height: 800 });
		await page.goto("/chart?chart=long");
		const display = await inChart(
			page,
			(root) => getComputedStyle(root.querySelector(".bm-grid") as Element).display,
		);
		expect(display).toBe("grid");
	});
});

test.describe("the element", () => {
	test("renders inline text, a src, and a failed src", async ({ page }) => {
		await page.goto("/element");
		await expect(page.locator("#inline .bm-heading")).toHaveText("Verse");
		await expect(page.locator("#remote .bm-title")).toHaveText("Example Song");
		await expect(page.locator("#remote .bm-rehearsal").first()).toHaveText("A");
		await expect(page.locator("#missing .bm-error")).toContainText(
			"Could not load /nope.chart.md: 404",
		);
	});
	test("Kevin's chart counts its bars down the page, its replays included", async ({ page }) => {
		await page.goto("/element");
		await expect(page.locator("#page .bm-title")).toHaveText("Eat All the Clocks");
		const numbers = await inChart(
			page,
			(root) => [...root.querySelectorAll(".bm-bar-number")].map((g) => g.textContent ?? ""),
			"#page",
		);
		expect(numbers).toEqual(["1", "2", "6", "10", "12", "16", "20", "24", "26", "30", "34"]);
	});

	test("re-renders when its text or attributes change", async ({ page }) => {
		await page.goto("/element");
		await expect(page.locator("#inline .bm-heading")).toHaveText("Verse");
		await page.evaluate(() => {
			const script = document.querySelector("#inline script");
			if (script) script.textContent = "## Chorus\n| G |";
		});
		await expect(page.locator("#inline .bm-heading")).toHaveText("Chorus");
		await page.evaluate(() => {
			const el = document.querySelector("#inline") as HTMLElement & { theme: string };
			el.theme = "dark";
		});
		await expect(page.locator("#inline .bm-chart")).toHaveAttribute("data-theme", "dark");
	});

	test("fetches its src once, however many attributes it has", async ({ page }) => {
		const fetches = countFetches(page, "/example.chart.md");
		await page.goto("/element");
		await expect(page.locator("#remote .bm-title")).toHaveText("Example Song");
		await page.evaluate(() => {
			const el = document.querySelector("#remote") as HTMLElement & { theme: string };
			el.theme = "dark";
		});
		await expect(page.locator("#remote .bm-chart")).toHaveAttribute("data-theme", "dark");
		expect(fetches.count).toBe(1);
	});

	test("a server-rendered chart follows its attributes", async ({ page }) => {
		await page.goto("/element");
		await page.evaluate(() => {
			const el = document.querySelector("#server") as HTMLElement & {
				theme: string;
				barNumbers: boolean;
				wrap: boolean;
			};
			el.theme = "dark";
			el.barNumbers = false;
			el.wrap = false;
		});
		await expect(page.locator("#server .bm-chart")).toHaveAttribute("data-theme", "dark");
		await expect(page.locator("#server .bm-chart")).toHaveAttribute("data-bar-numbers", "off");
		await expect(page.locator("#server .bm-chart")).toHaveAttribute("data-wrap", "off");
	});

	test("a chart that scrolls sideways is a named tab stop, only while it scrolls", async ({
		page,
	}) => {
		await page.goto("/element");
		const chart = page.locator("#scroller .bm-chart");
		await expect(page.locator("#scroller .bm-title")).toHaveText("Wide");
		// Wider than its 260px box: a keyboard reaches it and a screen reader hears what it is.
		await expect(chart).toHaveAttribute("tabindex", "0");
		await expect(chart).toHaveAttribute("role", "group");
		// Named as what it is; that it scrolls sideways is its description.
		await expect(chart).toHaveAttribute("aria-label", "Wide, chord chart");
		await expect(chart).toHaveAttribute("aria-description", "scrolls sideways");
		await chart.focus();
		await page.keyboard.press("ArrowRight");
		await expect.poll(() => chart.evaluate((c) => c.scrollLeft)).toBeGreaterThan(0);
		// Given room while it has focus, it keeps the focus (out of the tab order) until it loses it.
		await page.locator("#narrow").evaluate((n) => (n.style.width = "1600px"));
		await expect(chart).toHaveAttribute("tabindex", "-1");
		expect(await chart.evaluate((c) => (c.getRootNode() as ShadowRoot).activeElement === c)).toBe(
			true,
		);
		await chart.blur();
		// Then it is neither a tab stop nor named.
		await expect(chart).not.toHaveAttribute("tabindex", /.*/);
		await expect(chart).not.toHaveAttribute("role", /.*/);
		await expect(chart).not.toHaveAttribute("aria-label", /.*/);
		await expect(chart).not.toHaveAttribute("aria-description", /.*/);
		// A chart that fits never was, nor is the markup rendered on the server.
		for (const id of ["#inline", "#server"])
			await expect(page.locator(`${id} .bm-chart`)).not.toHaveAttribute("tabindex", /.*/);
	});

	test("a chart drawn on the server that fitted, moved to a box it scrolls in, keeps its name when it loses the focus", async ({
		page,
	}) => {
		await page.goto("/element");
		const chart = page.locator("#serverWide .bm-chart");
		// With room it fits: neither a tab stop nor named.
		await expect(chart).not.toHaveAttribute("tabindex", /.*/);
		// Taken out of the page and put back into a narrow box. It has no text to draw again from,
		// so it is the same drawing, watched afresh.
		await page.locator("#serverWide").evaluate((host) => {
			const box = host.parentElement as HTMLElement;
			host.remove();
			box.style.width = "260px";
			box.append(host);
		});
		await expect(chart).toHaveAttribute("tabindex", "0");
		await chart.focus();
		await chart.blur();
		// It still scrolls, so what watched it while it fitted must not unname it now.
		await expect(chart).toHaveAttribute("tabindex", "0");
		await expect(chart).toHaveAttribute("aria-label", "Wide, chord chart");
	});

	test("a focused bar keeps the focus when a new drawing starts or stops the chart scrolling", async ({
		page,
	}) => {
		await page.goto("/element");
		const host = page.locator("#scroller");
		const chart = page.locator("#scroller .bm-chart");
		// Unwrapped, the page scrolls and the chart does not: it is no tab stop.
		await host.evaluate((h) => {
			h.setAttribute("wrap", "off");
			h.setAttribute("chord-notes", "");
		});
		await expect(chart).toHaveAttribute("data-wrap", "off");
		await expect(chart).not.toHaveAttribute("tabindex", /.*/);
		const bars = page.locator("#scroller .bm-bar[tabindex]");
		expect(await bars.count()).toBe(2);
		await bars.nth(1).focus();
		const focusedText = () =>
			host.evaluate((h) => (h.shadowRoot?.activeElement as HTMLElement | null)?.textContent);
		const before = await focusedText();
		// Wrapped again in its narrow box, the chart scrolls and joins the tab order.
		await host.evaluate((h) => h.removeAttribute("wrap"));
		await expect(chart).toHaveAttribute("tabindex", "0");
		expect(await focusedText()).toBe(before);
	});

	test("registers the font once however many charts there are", async ({ page }) => {
		await page.goto("/element");
		await expect(page.locator("#remote .bm-title")).toHaveText("Example Song");
		expect(await page.locator("style[data-barmark-font]").count()).toBe(1);
	});
});

test.describe("piano marks", () => {
	test("pedal marks sit under their slot, inside their row", async ({ page }) => {
		await page.goto("/chart?chart=piano");
		await page.evaluate(() => document.fonts.ready);
		const marks = await inChart(page, (root) =>
			[...root.querySelectorAll(".bm-pedal")].map((p) => {
				const box = p.getBoundingClientRect();
				const slot = (p.parentElement as Element).getBoundingClientRect();
				const bar = (p.closest(".bm-bar") as Element).getBoundingClientRect();
				return {
					below: box.top >= slot.top + slot.height / 2,
					inside: box.bottom <= bar.bottom + 1,
				};
			}),
		);
		expect(marks).toEqual([
			{ below: true, inside: true },
			{ below: true, inside: true },
		]);
	});
	test("a part's lines stack as rows, with a dot after the dotted member", async ({ page }) => {
		await page.goto("/chart?chart=piano");
		const labels = await inChart(page, (root) =>
			[...root.querySelectorAll(".bm-part-label")].map((l) => l.textContent),
		);
		expect(labels).toEqual(["Pno.RH", "Pno.LH", "Bs"]);
		for (const path of ["/chart?chart=piano", "/chart?chart=pianoAlone"]) {
			await page.goto(path);
			const clear = await inChart(page, (root) =>
				[...root.querySelectorAll(".bm-part-label")].map((l) => {
					const row = l.closest(".bm-part-row") as Element;
					const bar = row.querySelector(".bm-bar-body") as Element;
					return l.getBoundingClientRect().right <= bar.getBoundingClientRect().left;
				}),
			);
			expect(clear.length).toBeGreaterThan(0);
			expect(clear.every(Boolean)).toBe(true);
		}
		await expect(page.locator(".bm-group[data-dotted] .bm-dot")).toBeVisible();
	});
});

test.describe("lyrics", () => {
	test("a voice line's syllables sit under its pitch names, verse under verse", async ({
		page,
	}) => {
		await page.goto("/chart?chart=lead");
		await page.evaluate(() => document.fonts.ready);
		const placed = await inChart(page, (root) => {
			const box = (e: Element | null | undefined) => e?.getBoundingClientRect() ?? new DOMRect();
			const melody = root.querySelector(".bm-sings") as Element;
			// Each note's column: its pitch name, then each verse's syllable, stacked and left-aligned.
			const columns = [...melody.querySelectorAll(".bm-sung")].map((c) => {
				const note = box(c.querySelector(".bm-sung-note"));
				const lines = [...c.querySelectorAll(".bm-under")].map(box);
				return {
					under: lines.every(
						(l, i) => l.top >= (i ? (lines[i - 1]?.bottom ?? 0) : note.bottom) - 1,
					),
					aligned: lines.every((l) => Math.abs(l.left - note.left) <= 1),
				};
			});
			// Each verse's number on its verse's line, left of the first bar line.
			const bar = box(melody.querySelector(".bm-bar"));
			const numbers = [...melody.querySelectorAll(".bm-verse")].map((n, i) => {
				const line = box(melody.querySelectorAll(`.bm-under[data-verse="${i + 1}"]`)[0]);
				const b = box(n);
				return (
					b.right <= bar.left &&
					Math.abs((b.top + b.bottom) / 2 - (line.top + line.bottom) / 2) <= 3
				);
			});
			// No syllable runs into the next one on its line.
			const clear = [1, 2].every((v) => {
				const words = [...melody.querySelectorAll(`.bm-under[data-verse="${v}"] .bm-syllable`)].map(
					box,
				);
				return words.every((w, i) => i === 0 || (words[i - 1]?.right ?? 0) <= w.left);
			});
			return {
				columns: columns.length,
				under: columns.every((c) => c.under),
				aligned: columns.every((c) => c.aligned),
				numbers,
				clear,
				extender: box(root.querySelector(".bm-extender")).width > 4,
			};
		});
		expect(placed).toEqual({
			columns: 14,
			under: true,
			aligned: true,
			numbers: [true, true],
			clear: true,
			extender: true,
		});
	});
});

test.describe("lyric rows on no melody", () => {
	test("on a phone, each bar's words wrap with the bar they cover", async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 800 });
		for (const chart of ["spoken", "verses"]) {
			await page.goto(`/chart?chart=${chart}`);
			await page.evaluate(() => document.fonts.ready);
			const lines = await inChart(page, (root) =>
				[...root.querySelectorAll(".bm-beats")].map((line) => {
					const bar = line.closest(".bm-bar") as Element;
					const chord = bar.querySelector(".bm-bar-body") as Element;
					return {
						left:
							Math.abs(line.getBoundingClientRect().left - chord.getBoundingClientRect().left) <= 1,
						under: line.getBoundingClientRect().top >= chord.getBoundingClientRect().bottom - 1,
						chord: chord.querySelector(".bm-chord") !== null,
					};
				}),
			);
			expect(lines.length).toBeGreaterThan(0);
			expect(lines.every((l) => l.left && l.under && l.chord)).toBe(true);
			// The narrow screen does wrap: the bars sit on more than one line.
			const tops = await inChart(
				page,
				(root) =>
					new Set(
						[...root.querySelectorAll(".bm-bar")].map((b) =>
							Math.round(b.getBoundingClientRect().top),
						),
					).size,
			);
			expect(tops).toBeGreaterThan(chart === "spoken" ? 1 : 2);
		}
	});
});

test.describe("accessibility", () => {
	test("a screen reader hears sections and bars as music", async ({ page }) => {
		await page.goto("/chart");
		const snapshot = await page.locator("barmark-chart").ariaSnapshot();
		expect(snapshot).toContain("Verse");
		expect(snapshot).toContain("bar 5: D");
		expect(snapshot).toContain("bar 18: A seven sus four, hold, A seven, hold");
		expect(snapshot).not.toContain("sup");
	});

	test("two charts on one page share no ids", async ({ page }) => {
		await page.goto("/chart?count=2");
		const ids = await page.evaluate(() =>
			[...document.querySelectorAll("barmark-chart")].flatMap((el) =>
				[...(el.shadowRoot?.querySelectorAll("[id]") ?? [])].map((e) => e.id),
			),
		);
		expect(new Set(ids).size).toBe(ids.length);
	});
});

test.describe("layout", () => {
	/** Every measurement the layout tests need, in one pass over the chart. */
	const measure = (page: Page) =>
		inChart(page, (root) => {
			const all = (sel: string) => [...root.querySelectorAll(sel)] as HTMLElement[];
			const one = (sel: string) => root.querySelector(sel) as HTMLElement;
			const left = (el: Element) => el.getBoundingClientRect().left;
			// A zero-height inline-block sits on its parent's baseline.
			const baseline = (el: Element) => {
				const probe = document.createElement("span");
				probe.style.cssText = "display:inline-block;width:0;height:0";
				el.append(probe);
				const y = probe.getBoundingClientRect().top;
				probe.remove();
				return y;
			};
			const firstBar = (row: Element) => row.querySelector(".bm-bar") as HTMLElement;
			const rows = all(".bm-row");
			const ringRow = one(".bm-ring").closest(".bm-row") as HTMLElement;
			const sus = all(".bm-chord").find((c) => c.textContent?.includes("sus")) as HTMLElement;
			return {
				edge: left(one(".bm-title")),
				barline: left(firstBar(rows[0] as Element)),
				numberLefts: all(".bm-bar-number")
					.filter((n) => n.textContent)
					.map(left),
				numberDrift: rows
					.filter(
						(r) => r.querySelector(".bm-bar-number")?.textContent && r.querySelector(".bm-chord"),
					)
					.map(
						(r) =>
							baseline(r.querySelector(".bm-bar-number") as Element) -
							baseline(r.querySelector(".bm-chord") as Element),
					),
				indented: all(".bm-heading, .bm-text, .bm-directive").map(left),
				atEdge: all(".bm-title, .bm-meta, .bm-diagnostics").map(left),
				ringDrift: baseline(one(".bm-ring")) - baseline(sus),
				ringBesideSus: ringRow.contains(sus),
				chordInset: all(".bm-bar")
					.filter(
						(b) => b.querySelectorAll(".bm-chord").length === 1 && !b.querySelector(".bm-meter"),
					)
					.map((b) => left(b.querySelector(".bm-chord") as Element) - left(b)),
				barWidths: all(".bm-bar").map((b) => b.getBoundingClientRect().width),
				susWidth: (() => {
					const bar = sus.closest(".bm-bar") as HTMLElement;
					const clone = bar.cloneNode(true) as HTMLElement;
					clone.style.cssText = "position:absolute;width:max-content;min-width:0";
					one(".bm-chart").append(clone);
					const w = clone.getBoundingClientRect().width;
					clone.remove();
					return w;
				})(),
				base: Number.parseFloat(getComputedStyle(sus).fontSize),
			};
		});

	test("bar numbers sit flush left, on their row's chord baseline", async ({ page }) => {
		await page.goto("/chart?chart=layout");
		const m = await measure(page);
		for (const x of m.numberLefts) expect(Math.abs(x - m.edge)).toBeLessThanOrEqual(1);
		for (const drift of m.numberDrift) expect(Math.abs(drift)).toBeLessThanOrEqual(1);
	});

	test("headings, lyrics, notes and directives start at the first barline; the title, meta and diagnostics at the edge", async ({
		page,
	}) => {
		await page.goto("/chart?chart=layout&diagnostics");
		const m = await measure(page);
		expect(m.barline - m.edge).toBeGreaterThan(m.base);
		for (const x of m.indented) expect(Math.abs(x - m.barline)).toBeLessThanOrEqual(1);
		for (const x of m.atEdge) expect(Math.abs(x - m.edge)).toBeLessThanOrEqual(1);
	});

	test("without bar numbers nothing is indented", async ({ page }) => {
		await page.goto("/chart?chart=layout&numbers=off");
		const m = await measure(page);
		for (const x of [m.barline, ...m.indented]) expect(Math.abs(x - m.edge)).toBeLessThanOrEqual(1);
	});

	test("a ringed note sits on the chord baseline", async ({ page }) => {
		await page.goto("/chart?chart=layout");
		const m = await measure(page);
		expect(m.ringBesideSus).toBe(true);
		expect(Math.abs(m.ringDrift)).toBeLessThanOrEqual(0.5);
	});

	test("a lone chord starts at the left of its bar, and no bar is narrower than a D7sus4 bar", async ({
		page,
	}) => {
		await page.goto("/chart?chart=layout");
		const m = await measure(page);
		for (const inset of m.chordInset) expect(inset).toBeLessThan(m.base);
		for (const w of m.barWidths) expect(w).toBeGreaterThanOrEqual(m.susWidth - 1);
	});

	for (const width of [1280, 640])
		test(`a triplet group and a note set stay on one line when there is room (${width}px)`, async ({
			page,
		}) => {
			await page.setViewportSize({ width, height: 800 });
			await page.goto("/chart?chart=layout");
			const lines = await inChart(page, (root) =>
				[".bm-group", ".bm-notes"].map((sel) => {
					const tops = [...(root.querySelector(sel) as Element).children]
						.filter((c) => !c.matches(".bm-tuplet"))
						.map((c) => Math.round(c.getBoundingClientRect().top));
					return new Set(tops).size;
				}),
			);
			expect(lines).toEqual([1, 1]);
		});

	test("at the default size chords are 16px and no label is under 12px", async ({ page }) => {
		await page.goto("/chart?chart=layout&diagnostics");
		const sizes = await inChart(page, (root) =>
			[
				".bm-title",
				".bm-meta",
				".bm-directive",
				".bm-heading",
				".bm-text",
				".bm-note",
				".bm-chord",
				".bm-chord sup",
				".bm-nc",
				".bm-ring",
				".bm-notes",
				".bm-tuplet",
				".bm-meter",
				".bm-cut",
				".bm-times",
				".bm-bar-number",
				".bm-diagnostics",
			].map((sel) => {
				const el = root.querySelector(sel);
				return [sel, el ? Number.parseFloat(getComputedStyle(el).fontSize) : 0] as const;
			}),
		);
		expect(Object.fromEntries(sizes)[".bm-chord"]).toBe(16);
		for (const [sel, px] of sizes) expect(px, sel).toBeGreaterThanOrEqual(12);
	});

	test("a note line is a true italic at weight 400, not a faked bold", async ({ page }) => {
		await page.goto("/chart?chart=layout");
		const style = await inChart(page, (root) => {
			const s = getComputedStyle(root.querySelector(".bm-note") as Element);
			return `${s.fontStyle} ${s.fontWeight}`;
		});
		expect(style).toBe("italic 400");
	});

	test("the page can colour directives and note lines and set the text and label fonts", async ({
		page,
	}) => {
		const css =
			'barmark-chart{--barmark-directive:#123456;--barmark-note:#654321;--barmark-text-font:"Text Test",serif;--barmark-label-font:"Label Test",sans-serif}';
		await page.goto(`/chart?chart=layout&css=${encodeURIComponent(css)}`);
		const got = await inChart(page, (root) => {
			const s = (sel: string) => getComputedStyle(root.querySelector(sel) as Element);
			return {
				directive: s(".bm-directive").color,
				note: s(".bm-note").color,
				lyric: s(".bm-text:not(.bm-note)").fontFamily,
				labels: [".bm-meta", ".bm-directive", ".bm-heading"].map((sel) => s(sel).fontFamily),
			};
		});
		expect(got.directive).toBe("rgb(18, 52, 86)");
		expect(got.note).toBe("rgb(101, 67, 33)");
		expect(got.lyric).toContain("Text Test");
		for (const f of got.labels) expect(f).toContain("Label Test");
	});
});

test.describe("row spacing", () => {
	/** The vertical gaps between bars on consecutive lines, in px. */
	const gaps = (page: Page) =>
		inChart(page, (root) => {
			const boxes = [...root.querySelectorAll(".bm-bar")].map((b) => b.getBoundingClientRect());
			const lines = [...new Set(boxes.map((b) => Math.round(b.top)))].sort((a, b) => a - b);
			return lines.slice(1).map((top, i) => {
				const above = boxes.filter((b) => Math.round(b.top) === lines[i]);
				return top - Math.max(...above.map((b) => b.bottom));
			});
		});

	test("bar lines of consecutive rows don't touch", async ({ page }) => {
		await page.goto("/chart?chart=long");
		const g = await gaps(page);
		expect(g.length).toBeGreaterThan(0);
		for (const gap of g) expect(gap).toBeGreaterThanOrEqual(4);
	});

	test("nor do bars on wrapped lines, on a phone", async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 800 });
		await page.goto("/chart?chart=long");
		const g = await gaps(page);
		expect(g.length).toBeGreaterThan(2);
		for (const gap of g) expect(gap).toBeGreaterThanOrEqual(4);
	});
});

test.describe("tempo changes", () => {
	test("bars inside a rit. carry a dashed line in the directive colour", async ({ page }) => {
		await page.goto(
			`/chart?chart=rit&css=${encodeURIComponent("barmark-chart{--barmark-directive:rgb(1, 2, 3)}")}`,
		);
		const lines = await inChart(page, (root) =>
			[...root.querySelectorAll(".bm-bar")].map((bar) => {
				const s = getComputedStyle(bar, "::before");
				return s.borderTopStyle === "none" ? "none" : `${s.borderTopStyle} ${s.borderTopColor}`;
			}),
		);
		expect(lines).toEqual(["none", "none", "dashed rgb(1, 2, 3)", "dashed rgb(1, 2, 3)"]);
	});
});

test.describe("triplet brackets", () => {
	test("leave a gap for the number instead of painting over the line, so any paper works", async ({
		page,
	}) => {
		await page.goto(
			`/chart?chart=triplets&css=${encodeURIComponent("barmark-chart{--barmark-paper:rgba(255,0,0,.3)}")}`,
		);
		const marks = await inChart(page, (root) =>
			[...root.querySelectorAll(".bm-group")].map((group) => {
				const tuplet = group.querySelector(".bm-tuplet") as HTMLElement;
				const range = document.createRange();
				range.selectNodeContents(tuplet);
				const digits = [...range.getClientRects()].find((r) => r.width > 0) as DOMRect;
				const box = tuplet.getBoundingClientRect();
				const span = group.getBoundingClientRect();
				const half = (which: "::before" | "::after") =>
					Number.parseFloat(getComputedStyle(tuplet, which).width);
				return {
					text: tuplet.textContent,
					background: getComputedStyle(tuplet).backgroundColor,
					spans: Math.abs(box.left - span.left) < 1 && Math.abs(box.right - span.right) < 1,
					clear:
						half("::before") > 0 &&
						half("::after") > 0 &&
						box.left + half("::before") <= digits.left &&
						box.right - half("::after") >= digits.right,
					oldLine: getComputedStyle(group, "::before").content,
				};
			}),
		);
		expect(marks.map((m) => m.text)).toEqual(["3", "12"]);
		for (const m of marks)
			expect(m).toMatchObject({
				background: "rgba(0, 0, 0, 0)",
				spans: true,
				clear: true,
				oldLine: "none",
			});
	});
});

test.describe("the element's text property", () => {
	const heading = (page: Page, id: string) => page.locator(`#${id} .bm-heading`).first();

	test("the numerals property redraws chords as degrees, and null brings the names back", async ({
		page,
	}) => {
		await page.goto("/element");
		const chord = page.locator("#inline .bm-chord").first();
		await page.evaluate(() => {
			const el = document.querySelector("#inline") as HTMLElement & {
				text: string | null;
				numerals: string | null;
			};
			el.text = "key: D\n| A7 | Bm |";
			el.numerals = "nashville";
		});
		await expect(chord).toHaveText("57");
		await expect(page.locator("#inline")).toHaveAttribute("numerals", "nashville");
		await page.evaluate(() => {
			(document.querySelector("#inline") as HTMLElement & { numerals: string | null }).numerals =
				"roman";
		});
		await expect(chord).toHaveText("V7");
		await page.evaluate(() => {
			(document.querySelector("#inline") as HTMLElement & { numerals: string | null }).numerals =
				null;
		});
		await expect(chord).toHaveText("A7");
	});

	test("typing into a textarea that sets text updates the chart", async ({ page }) => {
		await page.goto("/element");
		await page.locator("#editor").fill("## Bridge\n| C | G |");
		await expect(heading(page, "typed")).toHaveText("Bridge");
		await page.locator("#editor").fill("## Coda\n| D |");
		await expect(heading(page, "typed")).toHaveText("Coda");
	});

	test("an element made by script renders its text, and text beats src and a script child without fetching", async ({
		page,
	}) => {
		const fetches = countFetches(page, "/example.chart.md");
		await page.goto("/element");
		await page.evaluate(() => {
			const el = document.createElement("barmark-chart") as HTMLElement & { text: string | null };
			el.id = "made";
			el.setAttribute("src", "/example.chart.md");
			el.innerHTML = '<script type="text/barmark">## Inline\n| A |</script>';
			el.text = "## Made\n| G |";
			document.body.append(el);
		});
		await expect(heading(page, "made")).toHaveText("Made");
		expect(fetches.count).toBe(1); // only #remote's
	});

	test("text set back to null falls back to the script child", async ({ page }) => {
		await page.goto("/element");
		await page.evaluate(() => {
			(document.querySelector("#inline") as HTMLElement & { text: string | null }).text =
				"## Set\n| G |";
		});
		await expect(heading(page, "inline")).toHaveText("Set");
		await page.evaluate(() => {
			(document.querySelector("#inline") as HTMLElement & { text: string | null }).text = null;
		});
		await expect(heading(page, "inline")).toHaveText("Verse");
	});

	test("a server-rendered chart takes new text into its own shadow root", async ({ page }) => {
		await page.goto("/element");
		const same = await page.evaluate(async () => {
			const el = document.querySelector("#server") as HTMLElement & { text: string | null };
			const root = el.shadowRoot;
			el.text = "## Chorus\n| G |";
			await new Promise((r) => setTimeout(r, 50));
			return el.shadowRoot === root;
		});
		expect(same).toBe(true);
		await expect(heading(page, "server")).toHaveText("Chorus");
	});

	test("a server-rendered chart keeps its theme and letters when the element loads and takes text", async ({
		page,
	}) => {
		await page.goto("/element");
		const look = () =>
			page.locator("#styled").evaluate((el) => {
				const root = el.shadowRoot as ShadowRoot;
				const chart = root.querySelector(".bm-chart") as HTMLElement;
				return `${chart.dataset.theme} ${root.querySelector(".bm-rehearsal")?.textContent ?? "-"}`;
			});
		await expect.poll(look).toBe("dark A");
		await page.evaluate(() => {
			(document.querySelector("#styled") as HTMLElement & { text: string | null }).text =
				"## Bridge\n| C |";
		});
		await expect(heading(page, "styled")).toContainText("Bridge");
		expect(await look()).toBe("dark A");
	});

	test("text set before the element is defined is kept", async ({ page }) => {
		await page.goto("/element");
		await expect(heading(page, "early")).toHaveText("Early");
	});

	test("several changes in one task render once", async ({ page }) => {
		await page.goto("/element");
		await expect(heading(page, "server")).toHaveText("Verse");
		const renders = await page.evaluate(async () => {
			const el = document.querySelector("#server") as HTMLElement & {
				text: string | null;
				theme: string;
				rehearsalLetters: boolean;
			};
			let records = 0;
			new MutationObserver((list) => {
				records += list.length;
			}).observe(el.shadowRoot as ShadowRoot, { childList: true });
			el.text = "## One\n| G |";
			el.theme = "dark";
			el.rehearsalLetters = true;
			el.text = "## Two\n| C |";
			await new Promise((r) => setTimeout(r, 50));
			return records;
		});
		expect(renders).toBe(1);
		await expect(heading(page, "server")).toContainText("Two");
	});

	test("any string draws without an error, escaped", async ({ page }) => {
		const errors: string[] = [];
		page.on("pageerror", (e) => errors.push(e.message));
		await page.goto("/element");
		const result = await page.evaluate(async () => {
			const el = document.querySelector("#typed") as HTMLElement & { text: string | null };
			const wait = () => new Promise((r) => setTimeout(r, 30));
			const seen: string[] = [];
			for (const text of [
				"",
				"<script>window.hacked = 1</script>\n<img src=x onerror=window.hacked=1>",
				"& &amp; <b>",
				Array.from({ length: 2000 }, (_, i) => `| C${i % 7 ? "" : "m"} | G |`).join("\n"),
			]) {
				el.text = text;
				await wait();
				const root = el.shadowRoot as ShadowRoot;
				seen.push(
					`${root.querySelectorAll("script, img, b").length}:${root.querySelector(".bm-chart") ? "chart" : "none"}`,
				);
			}
			return { seen, hacked: "hacked" in window };
		});
		expect(result.seen).toEqual(["0:chart", "0:chart", "0:chart", "0:chart"]);
		expect(result.hacked).toBe(false);
		expect(errors).toEqual([]);
	});
});

test.describe("several parts", () => {
	test("a system's rows share bar positions", async ({ page }) => {
		await page.setViewportSize({ width: 1200, height: 800 });
		await page.goto("/chart?chart=parts");
		const lefts = await inChart(page, (root) =>
			[...(root.querySelector(".bm-system")?.querySelectorAll(".bm-part-row") ?? [])].map((row) =>
				[...row.querySelectorAll(".bm-bar")].map((b) => Math.round(b.getBoundingClientRect().left)),
			),
		);
		expect(lefts).toHaveLength(2);
		expect(lefts[0]?.length).toBe(4);
		for (const [i, x] of (lefts[1] ?? []).entries())
			expect(Math.abs(x - (lefts[0]?.[i] ?? 0))).toBeLessThanOrEqual(1);
	});

	/** A chart page at a viewport width, with no page margins, once its fonts are in. */
	const openAt = async (page: Page, query: string, width: number) => {
		await page.setViewportSize({ width, height: 800 });
		await page.goto(
			`/chart?${query}&css=${encodeURIComponent("body{margin:0}barmark-chart{margin:0}")}`,
		);
		await page.evaluate(() => document.fonts.ready);
	};

	/** How far chords reach past their bars, each system's part rows' bar lines, and who scrolls, at a viewport width. */
	const systemAt = async (page: Page, chart: string, width: number) => {
		await openAt(page, `chart=${chart}`, width);
		const rows = await inChart(page, (root) =>
			[...root.querySelectorAll(".bm-system")].map((system) =>
				[...system.querySelectorAll(":scope>.bm-part-row")].map((row) =>
					[...row.querySelectorAll(":scope>.bm-bar")].map((b) => b.getBoundingClientRect().left),
				),
			),
		);
		const sideways = await page.evaluate(() => ({
			scroll: document.documentElement.scrollWidth,
			client: document.documentElement.clientWidth,
		}));
		return { spill: await spillIn(page), rows, scrolls: await chartScrolls(page), ...sideways };
	};

	// A section of systems too wide for its box used to squeeze its columns until chords ran into the
	// next bar; then (render 0.23.1) it kept its columns and scrolled inside the chart. Now the system
	// wraps as a whole: neither the chart nor the page scrolls, and its parts' bar lines stay together.
	for (const width of [560, 460, 360])
		test(`a system too wide for its box keeps its chords in their bars and wraps, its parts together (${width}px)`, async ({
			page,
		}) => {
			const drawn = await systemAt(page, "wideParts", width);
			expect(drawn.spill).toBeLessThanOrEqual(0.5);
			expect(drawn.scroll).toBeLessThanOrEqual(drawn.client);
			expect(drawn.scrolls).toBe(false);
			for (const rows of drawn.rows)
				for (const row of rows)
					for (const [i, x] of row.entries())
						expect(Math.abs(x - (rows[0]?.[i] ?? 0))).toBeLessThanOrEqual(1);
		});

	/** Each system's lines at a viewport width: per line, per part, its bars' left edges and tops. */
	const linesAt = async (page: Page, query: string, width: number) => {
		await openAt(page, query, width);
		// Each system's parts, each part's lines: its bars grouped by their top.
		const systems = await inChart(page, (root) =>
			[...root.querySelectorAll(".bm-system")].map((system) =>
				[...system.querySelectorAll(":scope>.bm-part-row")].map((row) => {
					const lines: { left: number; top: number }[][] = [];
					for (const b of row.querySelectorAll(":scope>.bm-bar")) {
						const { left, top } = b.getBoundingClientRect();
						const line = lines.find((l) => Math.abs((l[0] as { top: number }).top - top) < 2);
						if (line) line.push({ left, top });
						else lines.push([{ left, top }]);
					}
					return lines;
				}),
			),
		);
		const sideways = await page.evaluate(
			() => document.documentElement.scrollWidth > document.documentElement.clientWidth,
		);
		return { systems, spill: await spillIn(page), scrolls: await chartScrolls(page), sideways };
	};

	type Lines = Awaited<ReturnType<typeof linesAt>>["systems"][number];
	type Bar = { left: number; top: number };

	/** How many bars each part has on each line. */
	const lineCounts = (lines: Lines) => lines.map((part) => part.map((l) => l.length));
	/** How far each bar's left edge is from the first part's bar in the same place. */
	const offsets = (lines: Lines) => {
		const first = (lines[0] ?? []).flat();
		return lines.map((part) =>
			part.flat().map((b, i) => Math.abs(b.left - (first[i] as Bar).left)),
		);
	};
	/** Line k of every part, part under part, then line k + 1: the first bar's tops in that order. */
	const lineTops = (lines: Lines) =>
		(lines[0] ?? []).flatMap((_, k) => lines.map((part) => ((part[k] as Bar[])[0] as Bar).top));

	/** Every part has the same bars on each line, the bars of a line share their left edges, and the lines come in order. */
	const expectWhole = (lines: Lines, label: string) => {
		const counts = lineCounts(lines);
		for (const part of counts) expect(part, label).toEqual(counts[0]);
		for (const part of offsets(lines)) expect(Math.max(0, ...part), label).toBeLessThanOrEqual(1);
		const tops = lineTops(lines);
		expect(tops, label).toEqual([...tops].sort((a, b) => a - b));
		expect(new Set(tops.map(Math.round)).size, label).toBe(tops.length);
	};

	for (const chart of ["wideParts", "parts", "threeParts"])
		test(`a wrapped system keeps every part's bars together, line by line (${chart})`, async ({
			page,
		}) => {
			let wrapped = 0;
			for (const width of [320, 360, 460, 560, 700, 1200]) {
				const drawn = await linesAt(page, `chart=${chart}`, width);
				const label = `${chart} at ${width}px`;
				expect(drawn.spill, label).toBeLessThanOrEqual(0.5);
				expect(drawn.sideways, label).toBe(false);
				expect(drawn.scrolls, label).toBe(false);
				for (const lines of drawn.systems) {
					expectWhole(lines, label);
					if ((lines[0]?.length ?? 0) > 1) wrapped++;
					// At 1200 every system is one line, as before.
					if (width === 1200) expect(lines[0], label).toHaveLength(1);
				}
			}
			expect(wrapped).toBeGreaterThan(0);
		});

	// threeParts' first system follows a tutti row; wideParts' system is the first thing in its section.
	for (const [chart, parts] of [
		["threeParts", 3],
		["wideParts", 2],
	] as const)
		test(`a wrapped system leaves more room between its lines than between its parts (${chart})`, async ({
			page,
		}) => {
			await openAt(page, `chart=${chart}`, 360);
			// The gaps between the first system's grid rows, top to bottom: parts, then a line, and so on.
			const gaps = await inChart(page, (root) => {
				const bars = [...(root.querySelector(".bm-system") as Element).querySelectorAll(".bm-bar")];
				const boxes = bars.map((b) => b.getBoundingClientRect());
				const tops = [...new Set(boxes.map((b) => Math.round(b.top)))].sort((a, b) => a - b);
				const bottom = (top: number) =>
					Math.max(...boxes.filter((b) => Math.round(b.top) === top).map((b) => b.bottom));
				return tops.slice(1).map((top, i) => top - bottom(tops[i] as number));
			});
			// `parts` rows a line: the gaps between parts, then one between lines.
			expect(gaps.length).toBeGreaterThan(parts);
			const between = gaps.filter((_, i) => i % parts !== parts - 1);
			const lines = gaps.filter((_, i) => i % parts === parts - 1);
			expect(Math.min(...lines)).toBeGreaterThan(Math.max(...between) + 8);
		});

	test("a later line opens with a bar line; bars inside a line draw none of their own", async ({
		page,
	}) => {
		await openAt(page, "chart=threeParts", 560);
		const left = await inChart(page, (root) =>
			[...(root.querySelector(".bm-part-row") as Element).querySelectorAll(":scope>.bm-bar")].map(
				(b) => Number.parseFloat(getComputedStyle(b).borderLeftWidth),
			),
		);
		// Two bars a line: bar 3 opens the second line.
		expect(left).toHaveLength(4);
		expect(left[1]).toBe(0);
		expect(left[2]).toBeGreaterThan(0);
		expect(left[3]).toBe(0);
	});

	test("the repeat count follows the last bar, on its row, when the last line is short", async ({
		page,
	}) => {
		await openAt(page, "chart=seventeenWide", 900);
		const at = await inChart(page, (root) => {
			const row = root.querySelector(".bm-part-row") as Element;
			const last = [...row.querySelectorAll(":scope>.bm-bar")].at(-1) as Element;
			const times = row.querySelector(".bm-times") as Element;
			const bar = last.getBoundingClientRect();
			const count = times.getBoundingClientRect();
			return { gap: count.left - bar.right, bar, count };
		});
		expect(at.gap).toBeGreaterThanOrEqual(0);
		expect(at.gap).toBeLessThan(16);
		expect(at.count.top).toBeGreaterThanOrEqual(at.bar.top - 0.5);
		expect(at.count.bottom).toBeLessThanOrEqual(at.bar.bottom + 0.5);
	});

	test("in a section that wraps, a system's chords stay on one line in their bar", async ({
		page,
	}) => {
		await openAt(page, "chart=mixed", 700);
		const stacked = await inChart(
			page,
			(root) =>
				[...root.querySelectorAll(".bm-system .bm-bar")].filter(
					(bar) =>
						new Set(
							[...bar.querySelectorAll(".bm-chord")].map((c) =>
								Math.round(c.getBoundingClientRect().top),
							),
						).size > 1,
				).length,
		);
		expect(stacked).toBe(0);
	});

	// Where even one bar a line is too wide (the label column with it), the bar keeps its chords and the
	// chart scrolls inside its box, in a section that also holds a plain row too.
	for (const chart of ["mixed", "threeParts"])
		test(`a system's bar is never narrower than its chords; past that the chart scrolls (${chart})`, async ({
			page,
		}) => {
			const big = "barmark-chart{--barmark-size:22px}";
			for (const [width, css, box] of [
				[320, big, 0],
				[360, big, 0],
				[390, big, 0],
				[1200, "", 314],
			] as const) {
				await page.setViewportSize({ width, height: 800 });
				await page.goto(
					`/chart?chart=${chart}${box ? `&width=${box}` : ""}&css=${encodeURIComponent(`body{margin:0}barmark-chart{margin:0}${css}`)}`,
				);
				await page.evaluate(() => document.fonts.ready);
				const spill = await spillIn(page);
				const label = `${chart} at ${width}px${box ? " in a 250px box" : ""}${css ? ", 22px chords" : ""}`;
				expect(spill, label).toBeLessThanOrEqual(0.5);
				expect(
					await page.evaluate(
						() => document.documentElement.scrollWidth > document.documentElement.clientWidth,
					),
					label,
				).toBe(false);
			}
		});

	test("with played numbers, columns row or no numbers, a system wraps whole too", async ({
		page,
	}) => {
		for (const options of ["&numbers=played", "&columns=row", "&numbers=off"])
			for (const width of [360, 560]) {
				const drawn = await linesAt(page, `chart=threeParts${options}`, width);
				const label = `${options} at ${width}px`;
				expect(drawn.sideways, label).toBe(false);
				expect(drawn.scrolls, label).toBe(false);
				for (const lines of drawn.systems) expectWhole(lines, label);
				expect(drawn.systems[0]?.[0]?.length, label).toBeGreaterThan(1);
			}
	});

	// The plain row breaks where its bars run out of room (a flex line); a system breaks every n bars,
	// n from its widest bar's estimate, so it breaks no later than its plain rows (README, "What it draws").
	test("a mixed section's system wraps whole beside its plain row, never wider than the box", async ({
		page,
	}) => {
		for (const width of [360, 460, 560, 700]) {
			const drawn = await linesAt(page, "chart=mixed", width);
			const label = `mixed at ${width}px`;
			expect(drawn.sideways, label).toBe(false);
			expect(drawn.scrolls, label).toBe(false);
			const plain = await inChart(page, (root) => {
				const bars = [...root.querySelectorAll(".bm-grid>.bm-row>.bm-bar")];
				return new Set(bars.map((b) => Math.round(b.getBoundingClientRect().top))).size;
			});
			const lines = drawn.systems[0] ?? [];
			expectWhole(lines, label);
			expect(lines[0]?.length ?? 0, label).toBeGreaterThanOrEqual(plain);
		}
	});

	test("a single bar wider than the box still scrolls inside the chart, not the page", async ({
		page,
	}) => {
		const drawn = await linesAt(page, "chart=wideBar", 360);
		expect(drawn.scrolls).toBe(true);
		expect(drawn.sideways).toBe(false);
		expect(drawn.spill).toBeLessThanOrEqual(0.5);
		for (const lines of drawn.systems) {
			expectWhole(lines, "wideBar");
			expect(lines[0]).toHaveLength(2);
		}
	});

	test("with wrap off a system draws as before the wrap, at every width", async ({ page }) => {
		for (const chart of ["wideParts", "threeParts", "mixed"])
			for (const width of [360, 560, 1200]) {
				const before = await layoutAt(page, `chart=${chart}&wrap=off&unwrapped`, width);
				const now = await layoutAt(page, `chart=${chart}&wrap=off`, width);
				expect(now, `${chart} at ${width}px`).toEqual(before);
			}
	});

	test("with room, a system draws as before the wrap", async ({ page }) => {
		for (const chart of ["wideParts", "parts", "threeParts", "piano"]) {
			const before = await layoutAt(page, `chart=${chart}&unwrapped`, 1200);
			const now = await layoutAt(page, `chart=${chart}`, 1200);
			expect(now, chart).toEqual(before);
		}
	});

	test("printed on a narrow page, a system wraps whole too", async ({ page }) => {
		await page.emulateMedia({ media: "print" });
		// A bar wider than the page keeps its chords too.
		await openAt(page, "chart=wideBar", 360);
		expect(await spillIn(page)).toBeLessThanOrEqual(0.5);
		const drawn = await linesAt(page, "chart=wideParts", 360);
		expect(drawn.spill).toBeLessThanOrEqual(0.5);
		for (const lines of drawn.systems) {
			expectWhole(lines, "print");
			expect(lines[0]?.length).toBeGreaterThan(1);
		}
	});

	test("with chord notes, Tab still follows the reading order, part by part", async ({ page }) => {
		await openAt(page, "chart=wideParts&notes", 360);
		const order = await inChart(page, (root) =>
			[...root.querySelectorAll(".bm-bar[tabindex]")].map(
				(b) => b.querySelector(".bm-sr")?.textContent,
			),
		);
		expect(order.length).toBe(8);
		const reached: (string | null | undefined)[] = [];
		await page.locator(".bm-chart").evaluate(() => {});
		await page.keyboard.press("Tab");
		for (let i = 0; i < order.length; i++) {
			reached.push(
				await page.evaluate(() => {
					const host = document.querySelector("barmark-chart");
					const el = host?.shadowRoot?.activeElement ?? document.activeElement;
					return el?.querySelector(".bm-sr")?.textContent;
				}),
			);
			await page.keyboard.press("Tab");
		}
		expect(reached).toEqual(order);
	});

	test("Morning Song's systems on a phone neither overlap nor push the page sideways", async ({
		page,
	}) => {
		const drawn = await systemAt(page, "parts", 360);
		expect(drawn.spill).toBeLessThanOrEqual(0.5);
		expect(drawn.scroll).toBeLessThanOrEqual(drawn.client);
	});

	/** Where a chart's bars and spanning lines are drawn, and what scrolls, at a viewport width. */
	const layoutAt = async (page: Page, query: string, width: number) => {
		await openAt(page, query, width);
		const drawn = await inChart(page, (root) => {
			const chart = root.querySelector(".bm-chart") as Element;
			const rect = (e: Element) => {
				const r = e.getBoundingClientRect();
				return [r.left, r.top, r.width, r.height].map((n) => Math.round(n * 2) / 2).join(",");
			};
			return {
				items: [
					...root.querySelectorAll(".bm-bar,.bm-text,.bm-directive,.bm-error,.bm-heading"),
				].map((e) => `${e.className} ${rect(e)}`),
				chart: [chart.scrollWidth, chart.clientWidth],
			};
		});
		const sideways = await page.evaluate(() => document.documentElement.scrollWidth);
		return { ...drawn, sideways };
	};

	// Text, note, directive and error lines span the grid: they must not widen a section with a system
	// past its box (only the system's own bars may), so the chart is laid out as before the system rules.
	for (const chart of ["textSystem", "noteSystem", "spanSystem", "errorPartSystem"])
		test(`spanning lines beside a system wrap as before at every width (${chart})`, async ({
			page,
		}) => {
			test.setTimeout(120_000);
			for (const options of ["", "&numbers=off", "&numbers=played", "&columns=row", "&wrap=off"])
				for (const width of [320, 360, 420, 500, 600, 700, 800, 1000, 1200, 1400]) {
					const before = await layoutAt(page, `chart=${chart}${options}&before`, width);
					const now = await layoutAt(page, `chart=${chart}${options}`, width);
					expect(now, `${chart}${options} at ${width}px`).toEqual(before);
				}
		});

	// A spoken repeat count is an absolutely placed span after a system's last bar: the scrolling chart
	// must hold it, or it widens the page.
	for (const options of ["", "&columns=row", "&numbers=played"])
		test(`a wide system's repeat count does not widen the page (${options || "default"})`, async ({
			page,
		}) => {
			const drawn = await layoutAt(page, `chart=repeatSystem${options}`, 390);
			expect(drawn.sideways).toBe(390);
		});

	// A section holding a plain row and a system wraps by its plain row's fit, as before: the rules
	// that hold such a grid to its box again at each fit step.
	test("a section with a plain row and a system still wraps on a narrow screen", async ({
		page,
	}) => {
		const drawn = await layoutAt(page, "chart=mixed", 500);
		const display = await inChart(
			page,
			(root) => getComputedStyle(root.querySelector(".bm-grid") as Element).display,
		);
		expect(display).toBe("block");
		expect(drawn.chart[0]).toBeLessThanOrEqual(drawn.chart[1] ?? 0);
		expect(drawn.sideways).toBeLessThanOrEqual(500);
	});

	test("a system with room draws on one line with nothing to scroll", async ({ page }) => {
		const drawn = await systemAt(page, "wideParts", 1200);
		expect(drawn.spill).toBeLessThanOrEqual(0.5);
		expect(drawn.scrolls).toBe(false);
		expect(new Set(drawn.rows.flat(2).map(Math.round)).size).toBe(4);
	});
});

test.describe("wrapped lines", () => {
	/** A chart page at a viewport width, with no page margins and a page's own rules, once its fonts are in. */
	const openAt = async (page: Page, query: string, width: number, css = "") => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto(
			`/chart?${query}&css=${encodeURIComponent(`body{margin:0}barmark-chart{margin:0}${css}`)}`,
		);
		await page.evaluate(() => document.fonts.ready);
	};

	type Text = { text: string; left: number; right: number; top: number; bottom: number };
	type Line = {
		bars: number;
		label: Text | null;
		number: Text | null;
		others: number;
		bar: { left: number; top: number };
	};

	/**
	 * Every plain row's and part row's lines: per line its bars, and the label
	 * and number it shows: the first line's from its gutter, a later line's
	 * (and the first line's, with the labels above the bars) from its first
	 * bar's generated text, measured by a span given that
	 * text's computed style. `others`: how many of the line's other bars show
	 * any generated text (none should). Tops are from the line's first bar.
	 */
	const linesIn = (root: ShadowRoot) => {
		const textBox = (node: Node) => {
			const range = document.createRange();
			range.selectNodeContents(node);
			return range.getBoundingClientRect();
		};
		const at = (node: Node, text: string, bar: Element) => {
			const r = textBox(node);
			const top = bar.getBoundingClientRect().top;
			return { text, left: r.left, right: r.right, top: r.top - top, bottom: r.bottom - top };
		};
		const drawnOf = (bar: Element) =>
			bar.querySelector(".bm-bar-body") ?? (bar.querySelector(":scope>[aria-hidden]") as Element);
		const generated = (bar: Element, which: string) => {
			const style = getComputedStyle(drawnOf(bar), which);
			if (["none", "normal", '""'].includes(style.content) || Number(style.opacity) === 0)
				return null;
			const probe = document.createElement("span");
			for (const name of style) probe.style.setProperty(name, style.getPropertyValue(name));
			probe.textContent = JSON.parse(style.content);
			bar.append(probe);
			const shown = at(probe, probe.textContent ?? "", bar);
			probe.remove();
			return shown;
		};
		const gutter = (row: Element, bar: Element) => {
			const number = row.querySelector(":scope>.bm-bar-number");
			const label = number?.querySelector(".bm-part-label");
			const digits = [...(number?.childNodes ?? [])].find((n) => n.nodeType === 3 && n.textContent);
			return {
				label: label ? at(label, label.textContent ?? "", bar) : null,
				number: digits ? at(digits, digits.textContent ?? "", bar) : null,
			};
		};
		return [...root.querySelectorAll(".bm-grid>.bm-row,.bm-part-row")].map((row) => {
			const lines: Element[][] = [];
			for (const bar of row.querySelectorAll(":scope>.bm-bar")) {
				const top = bar.getBoundingClientRect().top;
				const line = lines.find(
					(l) => Math.abs((l[0] as Element).getBoundingClientRect().top - top) < 2,
				);
				if (line) line.push(bar);
				else lines.push([bar]);
			}
			return lines.map((bars, k) => {
				const first = bars[0] as Element;
				const others = bars
					.slice(1)
					.filter((b) => generated(b, "::before") || generated(b, "::after")).length;
				const system = row.closest(".bm-system");
				const labelsAbove = system && Number.parseFloat(getComputedStyle(system).paddingTop) > 0;
				const shown =
					k === 0 && !labelsAbove && !generated(first, "::before")
						? gutter(row, first)
						: { label: generated(first, "::before"), number: generated(first, "::after") };
				const { left, top } = first.getBoundingClientRect();
				return { bars: bars.length, ...shown, others, bar: { left, top } };
			});
		});
	};

	const counts = (rows: Line[][]) => rows.map((lines) => lines.map((l) => l.bars));
	const counts1 = (lines: Line[]) => lines.map((l) => l.bars);
	const numbers = (lines: Line[]) => lines.map((l) => l.number?.text ?? null);
	const labels = (lines: Line[]) => lines.map((l) => l.label?.text ?? null);

	/** Each later line's text where the first line's is, within a pixel: left edge, right edge, height in its line. */
	const alignedWithFirst = (lines: Line[], which: "label" | "number", edge: "left" | "right") => {
		const first = lines[0]?.[which] as Text;
		for (const line of lines.slice(1)) {
			const text = line[which] as Text;
			expect(
				Math.abs(text[edge] - first[edge]),
				`${which} ${text.text} ${edge}`,
			).toBeLessThanOrEqual(0.5);
			expect(Math.abs(text.top - first.top), `${which} ${text.text} top`).toBeLessThanOrEqual(1);
		}
	};

	/** Wide Parts' two part rows' lines, wrapped, each line labelled with its part. */
	const wideParts = async (page: Page) => {
		const [gtr, pno] = (await inChart(page, linesIn)) as [Line[], Line[]];
		expect(gtr.length).toBeGreaterThan(1);
		expect(labels(gtr)).toEqual(gtr.map(() => "Gtr"));
		expect(labels(pno)).toEqual(pno.map(() => "Pno"));
		return [gtr, pno] as const;
	};

	/** The left edge of each line's first bar. */
	const barLefts = (page: Page) =>
		inChart(page, (root) =>
			[...root.querySelectorAll(".bm-grid>.bm-row,.bm-part-row")].map((row) =>
				[...row.querySelectorAll(":scope>.bm-bar")].map((b) => b.getBoundingClientRect().left),
			),
		);

	test("a four-bar row at 360px breaks two and two; the second line shows bar 3's number in the gutter", async ({
		page,
	}) => {
		await openAt(page, "chart=four", 360);
		const [row] = (await inChart(page, linesIn)) as Line[][];
		const lines = row as Line[];
		expect(counts([lines])).toEqual([[2, 2]]);
		expect(numbers(lines)).toEqual(["1", "3"]);
		alignedWithFirst(lines, "number", "left");
		const lefts = (await barLefts(page))[0] as number[];
		// In the gutter: left of the line's first bar, which starts where the first line's does.
		expect(lines[1]?.number?.right ?? 0).toBeLessThan(lefts[2] ?? 0);
		expect(Math.abs((lefts[2] ?? 0) - (lefts[0] ?? 0))).toBeLessThanOrEqual(1);
		for (const line of lines) expect(line.others).toBe(0);
	});

	test("an eight-bar row with room for three breaks 3, 3, 2, each line numbered by its first bar", async ({
		page,
	}) => {
		await openAt(page, "chart=eight", 360);
		const [lines] = (await inChart(page, linesIn)) as Line[][];
		expect(counts([lines as Line[]])).toEqual([[3, 3, 2]]);
		expect(numbers(lines as Line[])).toEqual(["1", "4", "7"]);
		alignedWithFirst(lines as Line[], "number", "left");
	});

	test("a later line shows its first bar's own number, not the first number plus its index", async ({
		page,
	}) => {
		await openAt(page, "chart=jump", 360);
		const [lines] = (await inChart(page, linesIn)) as Line[][];
		// C, Segno, D | E, F, D.S.: E is bar 3, the line's fourth cell.
		expect(counts([lines as Line[]])).toEqual([[3, 3]]);
		expect(numbers(lines as Line[])).toEqual(["1", "3"]);
	});

	test("with played numbers a later line shows its first bar's played numbers", async ({
		page,
	}) => {
		await openAt(page, "chart=thrice&numbers=played", 360);
		const [lines] = (await inChart(page, linesIn)) as Line[][];
		expect(counts([lines as Line[]])).toEqual([[2, 2]]);
		expect(numbers(lines as Line[])).toEqual(["1 · 5 · 9", "3 · 7 · 11"]);
		alignedWithFirst(lines as Line[], "number", "left");
	});

	for (const width of [360, 560])
		test(`a wrapped two-part system shows both labels and its number on every line, lined up with the first (${width}px)`, async ({
			page,
		}) => {
			await openAt(page, "chart=wideParts", width);
			const [gtr, pno] = await wideParts(page);
			// The number is the first part's, on its line, as on the first line.
			const firsts = [1];
			for (const line of gtr.slice(0, -1)) firsts.push((firsts.at(-1) ?? 0) + line.bars);
			expect(numbers(gtr)).toEqual(firsts.map(String));
			expect(numbers(pno)).toEqual(pno.map(() => null));
			for (const part of [gtr, pno] as Line[][]) {
				alignedWithFirst(part, "label", "left");
				for (const line of part) expect(line.others).toBe(0);
			}
			alignedWithFirst(gtr, "number", "right");
		});

	/** The bars' numbers each line starts with, from the first line's gutter and the later lines' drawn number. */
	const firstNumbers = (lines: Line[]) => numbers(lines);

	// 695 to 697: where Firefox once counted the row and its number apart; 678 and 679: where the row goes to one line here.
	for (const width of [678, 679, 695, 696, 697])
		test(`eight bars at ${width}px: every later line has its first bar's number`, async ({
			page,
		}) => {
			await openAt(page, "chart=eight", width);
			const [lines] = (await inChart(page, linesIn)) as Line[][];
			let first = 1;
			const expected = (lines as Line[]).map((l) => {
				const n = String(first);
				first += l.bars;
				return n;
			});
			expect(firstNumbers(lines as Line[])).toEqual(expected);
			for (const line of lines as Line[]) expect(line.others).toBe(0);
		});

	for (const width of [320, 414])
		test(`rehearsal marks between bars: each line's number is its first bar's, and no other cell draws one (${width}px)`, async ({
			page,
		}) => {
			await openAt(page, "chart=marks", width);
			const [lines] = (await inChart(page, linesIn)) as Line[][];
			expect((lines as Line[]).length).toBeGreaterThan(1);
			// C F @B G Am @C Dm G ... C: the bars are C 1, F 2, G 3, Am 4, Dm 5, G 6, C 7.
			const cells = ["C", "F", "@B", "G", "Am", "@C", "Dm", "G", "...", "C"];
			const barNumber = (i: number) => {
				for (let k = i; k < cells.length; k++)
					if (!["@B", "@C", "..."].includes(cells[k] as string))
						return String(
							cells.slice(0, k + 1).filter((c) => !["@B", "@C", "..."].includes(c)).length,
						);
				return null;
			};
			let at = 0;
			const expected = (lines as Line[]).map((l) => {
				const n = barNumber(at);
				at += l.bars;
				return n;
			});
			expect(numbers(lines as Line[])).toEqual(expected);
			for (const line of lines as Line[]) expect(line.others).toBe(0);
		});

	test("a row of four bars is one line at 375px, as before, and a counted row keeps its count beside its last bar", async ({
		page,
	}) => {
		await openAt(page, "chart=four", 375);
		expect(counts((await inChart(page, linesIn)) as Line[][])).toEqual([[4]]);
		for (const width of [320, 375, 430]) {
			await openAt(page, "chart=counted", width);
			const where = await inChart(page, (root) => {
				const row = root.querySelector(".bm-grid>.bm-row") as Element;
				const bars = [...row.querySelectorAll(":scope>.bm-bar")].map((b) =>
					b.getBoundingClientRect(),
				);
				const count = (row.querySelector(".bm-times") as Element).getBoundingClientRect();
				const last = bars.at(-1) as DOMRect;
				return {
					sameLine:
						Math.abs(count.top + count.height / 2 - (last.top + last.height / 2)) < last.height / 2,
					after: count.left >= last.right - 0.5,
					inBox:
						count.right <=
						(root.querySelector(".bm-chart") as Element).getBoundingClientRect().right + 0.5,
				};
			});
			expect(where, `${width}px`).toEqual({ sameLine: true, after: true, inBox: true });
		}
	});

	test("Greensleeves' last row at 390px: two lines, the fermata after bar 16 on its line", async ({
		page,
	}) => {
		await openAt(page, "chart=greensleeves", 390);
		const rows = (await inChart(page, linesIn)) as Line[][];
		const last = rows.at(-1) as Line[];
		expect(last.length).toBe(2);
		const fermata = await inChart(page, (root) => {
			const row = [...root.querySelectorAll(".bm-grid>.bm-row")].at(-1) as Element;
			const bars = [...row.querySelectorAll(":scope>.bm-bar")];
			const f = (bars.at(-1) as Element).getBoundingClientRect();
			const b16 = (bars.at(-2) as Element).getBoundingClientRect();
			return {
				isFermata: (bars.at(-1) as Element).classList.contains("bm-fermata"),
				top: Math.abs(f.top - b16.top),
				after: f.left >= b16.right - 1,
			};
		});
		expect(fermata).toEqual({ isFermata: true, top: 0, after: true });
	});

	/** Greensleeves' last row's lines, its cells a line, and whether the fermata is on its last bar's line, after it. */
	const greensleevesEnd = async (page: Page, width: number, size: string) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto(
			`/chart?chart=greensleeves&css=${encodeURIComponent(`body{margin:0}barmark-chart{margin:0;--barmark-size:${size}}`)}`,
		);
		await page.evaluate(() => document.fonts.ready);
		const last = ((await inChart(page, linesIn)) as Line[][]).at(-1) as Line[];
		const fermata = await inChart(page, (root) => {
			const row = [...root.querySelectorAll(".bm-grid>.bm-row")].at(-1) as Element;
			const cells = [...row.querySelectorAll(":scope>.bm-bar")];
			const f = (cells.at(-1) as Element).getBoundingClientRect();
			const bar = (cells.at(-2) as Element).getBoundingClientRect();
			return Math.abs(f.top - bar.top) < 1 && f.left >= bar.right - 1;
		});
		return { cells: last.map((l) => l.bars), numbers: numbers(last), fermata };
	};

	test("Greensleeves' last row in a 322px box at 15.5px: bar 16 moves down with its fermata, no line squeezed", async ({
		page,
	}) => {
		// Bars 13 and 14; bar 15; bar 16 and the fermata (two cells).
		expect(await greensleevesEnd(page, 322, "15.5px")).toEqual({
			cells: [2, 1, 2],
			numbers: ["13", "15", "16"],
			fermata: true,
		});
	});

	test("Greensleeves' last row where its last line has room: 2 + 2, the fermata beside bar 16", async ({
		page,
	}) => {
		expect(await greensleevesEnd(page, 360, "1rem")).toEqual({
			cells: [2, 3],
			numbers: ["13", "15"],
			fermata: true,
		});
	});

	test("a four-bar row, and the same row with a count, at 320, 375 and 430px", async ({ page }) => {
		const lines = async (chart: string, width: number) => {
			await openAt(page, `chart=${chart}`, width);
			return counts((await inChart(page, linesIn)) as Line[][])[0];
		};
		// Unchanged by the trailing cells' rule.
		expect(await lines("four", 320)).toEqual([2, 2]);
		expect(await lines("four", 375)).toEqual([4]);
		expect(await lines("four", 430)).toEqual([4]);
		// The count (×2, about 1.6em) is kept on every line: at 375px four bars leave 0.3em, so it needs the room.
		expect(await lines("counted", 320)).toEqual([2, 2]);
		expect(await lines("counted", 375)).toEqual([2, 2]);
		expect(await lines("counted", 430)).toEqual([4]);
	});

	/** Each plain row's cells as drawn: box, kind, bar lines, the number drawn on it and the one its markup names; and its count. */
	const drawnRows = (root: ShadowRoot) => {
		const width = (s: CSSStyleDeclaration, side: "Left" | "Right") =>
			s[`border${side}Style`] === "none" ? 0 : Number.parseFloat(s[`border${side}Width`]);
		const numberOn = (cell: Element) => {
			const drawn =
				cell.querySelector(":scope>.bm-bar-body") ??
				(cell.querySelector(":scope>[aria-hidden]") as Element);
			const after = getComputedStyle(drawn, "::after");
			const hidden = ["none", "normal"].includes(after.content) || Number(after.opacity) === 0;
			return hidden
				? { shown: null, font: 0 }
				: { shown: JSON.parse(after.content) as string, font: Number.parseFloat(after.fontSize) };
		};
		const cellOf = (cell: Element) => {
			const r = cell.getBoundingClientRect();
			const s = getComputedStyle(cell);
			return {
				left: r.left,
				right: r.right,
				top: r.top,
				bottom: r.bottom,
				bar: !cell.matches(".bm-fermata,.bm-mark,.bm-direction"),
				repeatStart: cell.hasAttribute("data-repeat-start"),
				bl: width(s, "Left"),
				br: width(s, "Right"),
				named: (cell.getAttribute("style") ?? "").match(/--bm-b:"([^"]*)"/)?.[1] ?? null,
				...numberOn(cell),
			};
		};
		return [...root.querySelectorAll(".bm-grid>.bm-row")].map((row) => {
			const times = row.querySelector(".bm-times")?.getBoundingClientRect() ?? null;
			return {
				cells: [...row.querySelectorAll(":scope>.bm-bar")].map(cellOf),
				times: times && { left: times.left, top: times.top, bottom: times.bottom },
				fs: Number.parseFloat(getComputedStyle(row).fontSize),
			};
		});
	};
	type DrawnRow = ReturnType<typeof drawnRows>[number];
	type Cell = DrawnRow["cells"][number];

	/** A row's cells by line, top to bottom. */
	const byLine = (cells: Cell[]) => {
		const lines: Cell[][] = [];
		for (const c of [...cells].sort((a, b) => a.top - b.top || a.left - b.left)) {
			const line = lines.find((l) => Math.abs((l[0] as Cell).top - c.top) < 2);
			if (line) line.push(c);
			else lines.push([c]);
		}
		return lines;
	};

	/** The bar line a cell starting a line draws, as `main` draws a bar line: .075em, snapped to the device pixel. */
	const barLine = (fs: number) => Math.max(1, Math.floor(fs * 0.075));

	type Box = { left: number; right: number; top: number; bottom: number };
	/** Whether two cells' boxes overlap by more than half a pixel. */
	const overlap = (a: Box, b: Box) =>
		Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
		Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

	/** A later line's number: the one its first cell names, in the number's type. */
	const numberProblems = (first: Cell, k: number, fs: number) => [
		k > 0 &&
			first.shown !== first.named &&
			`shows ${first.shown}, its first cell names ${first.named}`,
		k > 0 &&
			first.shown !== null &&
			Math.abs(first.font - fs * 0.84) > 0.05 &&
			`has its number at ${first.font}px`,
	];

	/** A line's problems: its number, its first bar line and its closing one. */
	const lineProblems = (line: Cell[], k: number, fs: number, label: string) => {
		const first = line[0] as Cell;
		const closing = [...line].reverse().find((c) => c.bar);
		return [
			...numberProblems(first, k, fs),
			line.slice(1).some((c) => c.shown !== null) && "has a number inside",
			!first.repeatStart &&
				Math.abs(first.bl - barLine(fs)) > 0.01 &&
				`starts with a ${first.bl}px bar line`,
			closing !== undefined && closing.br <= 0 && "has no closing bar line",
		]
			.filter((p): p is string => typeof p === "string")
			.map((p) => `${label}: line ${k + 1} ${p}`);
	};

	/** Whether a row's count is after its last cell, on that cell's line. */
	const countAfterLast = (row: DrawnRow) => {
		const last = row.cells.at(-1) as Cell;
		const t = row.times;
		return (
			!t || (t.top >= last.top - 1 && t.bottom <= last.bottom + 1 && t.left >= last.right - 0.5)
		);
	};

	/** Every invariant of a wrapped plain row; the problems found, as text. */
	const problems = (row: DrawnRow, label: string) => {
		const lines = byLine(row.cells);
		const found = lines.flatMap((line, k) => lineProblems(line, k, row.fs, label));
		if (lines.flat().some((c, k) => c !== row.cells[k]))
			found.push(`${label}: out of reading order`);
		if (row.cells.some((a, k) => row.cells.slice(k + 1).some((b) => overlap(a, b))))
			found.push(`${label}: cells overlap`);
		if (!countAfterLast(row))
			found.push(`${label}: the count is not after the last cell on its line`);
		return found;
	};

	/** Whether the cells after a row's last bar are on its line whenever a line could hold them, and no bar moved otherwise. */
	const trailingKept = (row: DrawnRow, label: string) => {
		const lines = byLine(row.cells);
		const lastBar = row.cells.findLastIndex((c) => c.bar);
		const e = row.cells.length - 1 - lastBar;
		if (e === 0 || lines.length < 2) return [];
		const n = (lines[0] as Cell[]).length;
		const home = lines.findIndex((l) => l.includes(row.cells[lastBar] as Cell));
		const together = row.cells.slice(lastBar + 1).every((c) => (lines[home] as Cell[]).includes(c));
		const found: string[] = [];
		if (e <= n - 1 && !together)
			found.push(`${label}: the cells after the last bar are not on its line`);
		const moved =
			home > 0 &&
			(lines[home] as Cell[])[0] === row.cells[lastBar] &&
			(lines[home - 1] as Cell[]).length < n;
		if (moved && !together) found.push(`${label}: the last bar moved for nothing`);
		return found;
	};

	/** The invariant test's rows: 1 to 13 bars, ending in bars, a fermata, or a fermata and a jump, each with and without a count. */
	const invariantRows = () => {
		const pool = ["C", "F", "G", "Am", "Dm"];
		return [1, 2, 3, 5, 8, 13].flatMap((n) =>
			[[], ["..."], ["...", "D.C. al Fine"]].flatMap((end) => {
				const cells = [...Array.from({ length: n }, (_, k) => pool[k % 5] as string), ...end].join(
					" | ",
				);
				return [`| ${cells} |`, `|: ${cells} :| x2`];
			}),
		);
	};

	/** Every chart on the page, what `fn` reads of it. */
	const everyChart = <T>(page: Page, fn: (root: ShadowRoot) => T) =>
		page
			.locator("barmark-chart")
			.evaluateAll(
				(els, src) =>
					els.map((el) =>
						new Function("root", `return (${src})(root)`)((el as HTMLElement).shadowRoot),
					),
				fn.toString(),
			) as Promise<T[]>;

	/** Each later line's number whose left edge is not the first line's, within half a pixel. */
	const strayNumbers = (rows: Line[][], label: string) =>
		rows.flatMap((lines) => {
			const shown = lines.filter((l) => l.number);
			const first = shown[0]?.number as Text;
			return shown
				.slice(1)
				.filter((l) => Math.abs((l.number as Text).left - first.left) > 0.5)
				.map(
					(l) =>
						`${label}: number ${l.number?.text} at ${l.number?.left}, the first at ${first.left}`,
				);
		});

	test("every wrapped plain row keeps its invariants: 1 to 13 bars, with endings and counts, 240 to 800px", async ({
		page,
	}) => {
		test.setTimeout(90_000);
		const rows = invariantRows();
		// One chart a row, since a chart takes one jump; the jump's `Fine` in a row before it.
		const query = rows
			.map((row) => {
				const fine = row.includes("Fine") ? "| G | Fine |\n" : "";
				return `text=${encodeURIComponent(`# R\n## A\n${fine}${row}\n`)}`;
			})
			.join("&");
		const found: string[] = [];
		// Default options every 40 px; played numbers and columns by row every 80.
		const runs = [0, 1, 2].flatMap((v) =>
			Array.from({ length: v ? 8 : 15 }, (_, k) => ({
				options: ["", "&numbers=played", "&columns=row"][v] as string,
				width: 240 + k * (v ? 80 : 40),
			})),
		);
		for (const { options, width } of runs) {
			await openAt(page, `${query}${options}`, width);
			const charts = await everyChart(page, drawnRows);
			expect(charts.length).toBe(rows.length);
			const at = (k: number) => `${rows[k]}${options} at ${width}px`;
			found.push(
				...charts.flatMap((drawn, k) =>
					drawn.flatMap((row) => [...problems(row, at(k)), ...trailingKept(row, at(k))]),
				),
				...(await everyChart(page, linesIn)).flatMap((lines, k) =>
					strayNumbers(lines as Line[][], at(k)),
				),
			);
			const sideways = await page.evaluate(
				() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
			);
			if (sideways > 0) found.push(`the page scrolls ${sideways}px at ${width}px`);
		}
		expect(found).toEqual([]);
	});

	/** Each system as drawn: its part rows' cells (box, kind, label and number drawn, number named), its count, and whether one bar beside the label column fits the box. */
	const drawnSystems = (root: ShadowRoot) => {
		const shownOn = (cell: Element, which: "::before" | "::after") => {
			const drawn =
				cell.querySelector(":scope>.bm-bar-body") ??
				(cell.querySelector(":scope>[aria-hidden]") as Element);
			const style = getComputedStyle(drawn, which);
			// With the labels above, the label is drawn on the number's line, before it.
			const system = cell.closest(".bm-system") as Element;
			const above = Number.parseFloat(getComputedStyle(system).paddingTop) > 0;
			const shown = above ? getComputedStyle(drawn, "::after") : style;
			const off = ["none", "normal", '""'].includes(style.content) || Number(shown.opacity) === 0;
			return off ? null : (JSON.parse(style.content) as string);
		};
		const chart = (root.querySelector(".bm-chart") as Element).getBoundingClientRect();
		const pad = Number.parseFloat(
			getComputedStyle(root.querySelector(".bm-chart") as Element).paddingRight,
		);
		return [...root.querySelectorAll(".bm-system")].map((system) => {
			const parts = [...system.querySelectorAll(":scope>.bm-part-row")].map((row) => ({
				label: row.querySelector(".bm-part-label")?.textContent ?? "",
				cells: [...row.querySelectorAll(":scope>.bm-bar")].map((cell) => {
					const r = cell.getBoundingClientRect();
					return {
						i: Number((cell.getAttribute("style") ?? "").match(/--bm-i:(\d+)/)?.[1]),
						top: r.top,
						left: r.left,
						right: r.right,
						bottom: r.bottom,
						bar: !cell.matches(".bm-fermata,.bm-mark,.bm-direction"),
						named: (cell.getAttribute("style") ?? "").match(/--bm-b:"([^"]*)"/)?.[1] ?? null,
						number: shownOn(cell, "::after"),
						label: shownOn(cell, "::before"),
					};
				}),
				times: (row.querySelector(".bm-times")?.getBoundingClientRect().toJSON() ??
					null) as DOMRectJSON | null,
			}));
			const gutter = Math.max(
				...[...system.querySelectorAll(".bm-bar-number")].map(
					(n) => n.getBoundingClientRect().width,
				),
			);
			const widest = Math.max(
				...[...system.querySelectorAll(".bm-bar")].map((c) => c.getBoundingClientRect().width),
			);
			const right = Math.max(
				...[...system.querySelectorAll("*")].map((e) => e.getBoundingClientRect().right),
			);
			return {
				parts,
				fits: gutter + widest <= chart.width - 2 * pad,
				// Into the right padding is a known limit of wrapped lines (as a plain row's); past the chart's own box is overflow.
				over: right - chart.right,
			};
		});
	};
	type DOMRectJSON = { top: number; bottom: number; left: number; right: number };
	type DrawnSystem = ReturnType<typeof drawnSystems>[number];
	type Part = DrawnSystem["parts"][number];

	/** A part's cells by line, top to bottom, as their indexes. */
	const partLines = (part: Part) => {
		const lines: Part["cells"][] = [];
		for (const c of [...part.cells].sort((a, b) => a.top - b.top || a.left - b.left)) {
			const line = lines.find((l) => Math.abs((l[0] as Part["cells"][number]).top - c.top) < 2);
			if (line) line.push(c);
			else lines.push([c]);
		}
		return lines;
	};

	type PartCell = Part["cells"][number];

	/** A later line's first cell: its number (the lead part only) and its label; nothing on any other cell. */
	const startProblems = (first: PartCell, part: Part, lead: boolean) => [
		first.label !== part.label && `of ${part.label} is labelled ${first.label}`,
		lead &&
			first.number !== first.named &&
			`shows ${first.number}, its first cell names ${first.named}`,
		!lead && first.number !== null && `has a number on ${part.label}`,
	];

	const lineStarts = (part: Part, lead: boolean, label: string) =>
		partLines(part).flatMap((line, k) => {
			const [first, ...rest] = line as [PartCell, ...PartCell[]];
			return [
				...(k > 0 ? startProblems(first, part, lead) : []),
				rest.some((c) => c.label !== null || c.number !== null) && "has text inside",
			]
				.filter((p): p is string => typeof p === "string")
				.map((p) => `${label}: line ${k + 1} ${p}`);
		});

	/** Whether a part breaks at the lead's bars, as its indexes by line. */
	const sameBreaks = (part: Part, lines: number[][]) => {
		const own = partLines(part).map((l) => l.map((c) => c.i));
		const expected = lines
			.map((l) => l.filter((i) => i < part.cells.length))
			.filter((l) => l.length);
		return JSON.stringify(own) === JSON.stringify(expected);
	};

	/** Whether the cells after the lead's last bar are on its line, wherever fewer of them than a line's bars could be. */
	const trailingHome = (lead: Part, lines: number[][]) => {
		const lastBar = lead.cells.findLastIndex((c) => c.bar);
		const e = lead.cells.length - 1 - lastBar;
		const home = lines.find((l) => l.includes(lastBar)) ?? [];
		const after = lead.cells.slice(lastBar + 1);
		return (
			lines.length < 2 ||
			e > (lines[0] as number[]).length - 1 ||
			after.every((c) => home.includes(c.i))
		);
	};

	/** Whether the lead's count is after its last cell, on that cell's line, or on a line of its own after it (where one bar and the count do not fit). */
	const countHome = (lead: Part) => {
		const last = lead.cells.at(-1);
		const t = lead.times;
		const beside = (l: PartCell, c: DOMRectJSON) =>
			c.top >= l.top - 1 && c.bottom <= l.bottom + 1 && c.left >= l.right - 0.5;
		return !t || !last || beside(last, t) || t.top >= last.bottom - 0.5;
	};

	/** Every invariant of a wrapped system; the problems found, as text. */
	const systemProblems = (system: DrawnSystem, label: string) => {
		const [lead, ...others] = system.parts as [Part, ...Part[]];
		const lines = partLines(lead).map((l) => l.map((c) => c.i));
		const shown = JSON.stringify(lines);
		return [
			...system.parts.flatMap((part, k) => lineStarts(part, k === 0, label)),
			...[
				lines.flat().some((i, k) => i !== k) && `out of order ${shown}`,
				...others.map(
					(part) => !sameBreaks(part, lines) && `${part.label} breaks apart from the lead ${shown}`,
				),
				!trailingHome(lead, lines) && `the cells after the last bar are not on its line ${shown}`,
				!countHome(lead) && "the count is not after the last cell",
				system.fits && system.over > 0.5 && `reaches ${system.over}px past the box`,
			]
				.filter((p): p is string => typeof p === "string")
				.map((p) => `${label}: ${p}`),
		];
	};

	/** The generated systems: two parts of 1 to 13 bars, ending in bars, a fermata, or a fermata and a jump, each with and without a count. */
	const invariantSystems = () =>
		invariantRows().map((row) => {
			const fine = row.includes("Fine") ? "Gtr | G | Fine |\nPno | G | Fine |\n" : "";
			return `# S\npart: Gtr = Guitar\npart: Pno = Piano\n## A\n${fine}Gtr ${row}\nPno ${row.replace(/\bC\b/g, "E")}\n`;
		});

	/**
	 * Systems of bars of mixed widths, one wide among narrow ones, with cells
	 * after the last bar: a system's column is as wide as its widest bar on
	 * any line, so these are where a fermata beside the last bar can run past
	 * the box.
	 */
	const mixedSystems = () =>
		[2, 3, 4, 5].flatMap((n) => {
			const gtr = ["C", "Ebmaj7(#11) Abmaj7", "G", "Am", "F"].slice(0, n);
			const bass = ["{C2}", "{C2}", "{G1}", "{A1}", "{F1}"].slice(0, n);
			return ["...", "... | D.C."].flatMap((end) =>
				[false, true].map((counted) => {
					const line = (cells: string[]) =>
						counted
							? `|: ${cells.join(" | ")} | ${end} :| x2`
							: `| ${cells.join(" | ")} | ${end} |`;
					return `# M\npart: Gtr = Guitar\npart: Bs = Bass\n## A\nGtr ${line(gtr)}\nBs ${line(bass)}\n`;
				}),
			);
		});

	/** Systems of narrow bars whose jump after the last bar is wider than any bar: where the cells after it flow, it widens the bar column it lands in. */
	const wideJumpSystems = () =>
		[2, 3, 4, 5].flatMap((n) =>
			["", " x2"].map((count) => {
				const bars = ["C", "F", "G", "Am", "Dm"].slice(0, n).join(" | ");
				const line = `| ${bars} | ... | D.C. al Fine |${count}`;
				return `# J\npart: Gtr = Guitar\npart: Bs = Bass\n## Intro\n| C | Fine |\n## A\nGtr ${line}\nBs ${line}\n`;
			}),
		);

	/**
	 * What the sweep holds and what it leaves out. It measures a line's reach
	 * against the chart's border box: a line reaching into the right padding
	 * is a known limit, not counted. It skips the reach of a system whose label
	 * column and widest bar are wider than the box (where the chart scrolls).
	 * And where the cells after the last bar are as many as a line's bars or
	 * more, they may stand on a line of their own, as the rule says: a
	 * three-part system of four bars ending `... | D.C. al Fine` with played
	 * numbers, `columns: "row"`, at 768px and 22px text, draws 2 + 2 bars and
	 * then the fermata and the jump alone.
	 */
	test("every wrapped system keeps its invariants: generated and the examples, 240 to 1600px", async ({
		page,
	}) => {
		test.setTimeout(120_000);
		const texts = [...invariantSystems(), ...mixedSystems(), ...wideJumpSystems()];
		const files = ["morning-song", "shenandoah", "amazing-grace", "piano-lines", "three-parts"];
		// Two pages, each under the page server's longest address.
		const pages = [texts.slice(0, 30), texts.slice(30)].map((part, k) => ({
			query: [
				...part.map((t) => `text=${encodeURIComponent(t)}`),
				...(k ? files.map((f) => `file=${f}`) : []),
			].join("&"),
			names: [...part.map((t) => t.split("\n").at(-3) ?? ""), ...(k ? files : [])],
		}));
		const found: string[] = [];
		for (const width of [
			240, 280, 300, 320, 340, 360, 390, 430, 480, 560, 640, 768, 900, 1024, 1280, 1600,
		]) {
			for (const { query, names } of pages) {
				await openAt(page, query, width);
				const charts = await everyChart(page, drawnSystems);
				expect(charts.length).toBe(names.length);
				found.push(
					...charts.flatMap((systems, k) =>
						systems.flatMap((system, j) =>
							systemProblems(system, `${names[k]} #${j + 1} at ${width}px`),
						),
					),
				);
			}
		}
		expect(found).toEqual([]);
	});

	test("a row and a system with the same bars break at the same bars", async ({ page }) => {
		const bars = "| C | F | G | Am | Dm | G | C | E | F | G |";
		const text = `# Same\npart: Gtr = Guitar\npart: Pno = Piano\n## A\n${bars}\nGtr ${bars}\nPno ${bars}\n`;
		const differ: string[] = [];
		for (let width = 240; width <= 1000; width += 20) {
			await openAt(page, `text=${encodeURIComponent(text)}`, width);
			const [row, gtr, pno] = ((await inChart(page, linesIn)) as Line[][]).map(counts1);
			if (
				JSON.stringify(row) !== JSON.stringify(gtr) ||
				JSON.stringify(gtr) !== JSON.stringify(pno)
			)
				differ.push(`${width}px: row ${row}, system ${gtr} / ${pno}`);
		}
		expect(differ).toEqual([]);
	});

	test("below its section's fit step, a row and a system whose bars fit on one line by their sum take one line", async ({
		page,
	}) => {
		const bars = "| C | F | G | Ebmaj7(#11) Abmaj7 |";
		// A long row widens the section's fit step past the box.
		const long = "| C | F | G | Am | Dm | G | C | E | F | G | Am | Dm | G | C | E | F |";
		const text = `# One\npart: Gtr = Guitar\npart: Pno = Piano\n## A\n${long}\n${bars}\nGtr ${bars}\nPno ${bars}\n`;
		for (const width of [640, 768]) {
			await openAt(page, `text=${encodeURIComponent(text)}`, width);
			const [, row, gtr, pno] = ((await inChart(page, linesIn)) as Line[][]).map(counts1);
			expect([row, gtr, pno], `${width}px`).toEqual([[4], [4], [4]]);
		}
	});

	/** A plain row's (the section's second) and a system's room, as the stylesheet resolves it (a probe as wide as `--bm-free` em), their sizes, and whether their bars are on one line. */
	const lineRooms = (root: ShadowRoot) =>
		[root.querySelectorAll(".bm-grid>.bm-row")[1], root.querySelector(".bm-system")].map((line) => {
			const el = line as HTMLElement;
			const probe = document.createElement("i");
			probe.style.cssText =
				"position:absolute;display:block;height:0;width:calc(var(--bm-free) * 1em)";
			el.append(probe);
			const free =
				probe.getBoundingClientRect().width / Number.parseFloat(getComputedStyle(probe).fontSize);
			probe.remove();
			const prop = (name: string) =>
				Number(el.getAttribute("style")?.match(new RegExp(`${name}:([\\d.]+)`))?.[1] ?? 0);
			const holder = el.matches(".bm-system") ? el.querySelector(".bm-row") : el;
			const tops = new Set(
				[...(holder?.querySelectorAll(":scope>.bm-bar") ?? [])].map((b) =>
					Math.round(b.getBoundingClientRect().top),
				),
			);
			return {
				free,
				u: prop("--bm-u"),
				c: prop("--bm-c"),
				w: prop("--bm-w"),
				one: tops.size === 1,
			};
		});

	test("the one-line shortcut asks for a tenth to spare: a row and a system whose summed widths are within 10 percent of the room share their bars instead", async ({
		page,
	}) => {
		const bars = "| C | F | G | Ebmaj7(#11) Abmaj7 |";
		const long = "| C | F | G | Am | Dm | G | C | E | F | G | Am | Dm | G | C | E | F |";
		const text = `# One\npart: Gtr = Guitar\npart: Pno = Piano\n## A\n${long}\n${bars}\nGtr ${bars}\nPno ${bars}\n`;
		const ratios: number[] = [];
		const wrong: string[] = [];
		for (let width = 400; width <= 1000; width += 4) {
			await openAt(page, `text=${encodeURIComponent(text)}`, width);
			// Only where the widest bar alone would not give one line: there the shortcut decides.
			const lines = (await inChart(page, lineRooms)).filter((l) => l.free && l.c * l.w > l.free);
			for (const l of lines) {
				ratios.push(l.free / l.u);
				if (l.one !== l.free / l.u >= 1.1)
					wrong.push(`${width}px: room ${l.free.toFixed(2)}em, sum ${l.u}em, one line ${l.one}`);
			}
		}
		expect(wrong).toEqual([]);
		expect(ratios.some((r) => r >= 1 && r < 1.1)).toBe(true);
		expect(ratios.some((r) => r >= 1.1)).toBe(true);
	});

	test("an unwrapped chart draws as before the wrap rules: bar lines, rows, grids, counts and systems, shared and by row", async ({
		page,
	}) => {
		const drawn = async () => ({
			lines: (await inChart(page, drawnRows)).map((r) => r.cells.map((c) => [c.bl, c.br])),
			boxes: await inChart(page, (root) => {
				const width = (q: string) =>
					[...root.querySelectorAll(q)].map(
						(e) => Math.round(e.getBoundingClientRect().width * 100) / 100,
					);
				return {
					grids: width(".bm-grid"),
					rows: width(".bm-grid>.bm-row"),
					counts: [...root.querySelectorAll(".bm-repeat")].map(
						(e) => getComputedStyle(e).paddingLeft,
					),
					// A system's cells and counts: where each is, in the section's columns.
					cells: [...root.querySelectorAll(".bm-system>*>:is(.bm-bar,.bm-repeat)")].map((e) => {
						const r = e.getBoundingClientRect();
						return [r.left, r.top, r.width].map((n) => Math.round(n * 100) / 100);
					}),
				};
			}),
		});
		// The parts' chart wraps at 500 px, as on main: only where nothing wraps is the stylesheet without the wrap rules the yardstick.
		for (const text of [
			"# A\n| C | F | G | Am |\n| D | E | F | G |\n",
			"# B\n|: C | F | G | Am :| x2\n",
			"# C\npart: Gtr = Guitar\npart: Pno = Piano\n## A\nGtr |: C | F | G | Am :| x2\nPno | D | E | F | G |\n| C | F | G | Am | D | E |\nGtr | C | F | ... | D.C. |\nPno | D | E | ... | D.C. |\n",
			// Off its fit step a system's count stays on its row, even where one bar and the count are wider than the box.
			"# D\npart: Glockenspiel = Glockenspiel\npart: Vibraphone = Vibraphone\npart: Sax = Saxophone\n## A\n| E7 | ... | x3\nGlockenspiel | E7 | ... | x3\nVibraphone | C | ... | x3\nSax | Am | ... | x3\n",
		])
			for (const columns of ["", "&columns=row"])
				for (const width of text.startsWith("# D")
					? [300]
					: text.includes("part:")
						? [900, 1600]
						: [500, 900, 1600]) {
					const query = `text=${encodeURIComponent(text)}${columns}`;
					await openAt(page, `${query}&unwrapped`, width);
					const before = await drawn();
					await openAt(page, query, width);
					expect(await drawn(), `${text} ${columns} ${width}px`).toEqual(before);
				}
	});

	test("a repeat start keeps its double bar line where its section wraps, in a row and in a system", async ({
		page,
	}) => {
		// The fit step's own bar line outweighed the sign's (0.25.0 and before): a wrapped `|:` drew a plain line.
		const drawn = () =>
			inChart(page, (root) => ({
				starts: [...root.querySelectorAll(".bm-bar[data-repeat-start]")].map((bar) => {
					const s = getComputedStyle(bar);
					return `${s.borderLeftStyle} ${s.borderLeftWidth}`;
				}),
				ends: [...root.querySelectorAll(".bm-bar[data-repeat-end]")].map((bar) => {
					const s = getComputedStyle(bar);
					return `${s.borderRightStyle} ${s.borderRightWidth}`;
				}),
			}));
		for (const text of [
			"# R\n## A\n|: C | F | G | Am :| x2\n",
			"# S\npart: Gtr = Guitar\npart: Pno = Piano\n## A\nGtr |: G | C | G | D | Em | C | G | D :|\nPno |: G/B | C | Em | D | Em7 | Cmaj7 | G/B | D7 :|\n",
		])
			for (const columns of ["", "&columns=row"]) {
				const query = `text=${encodeURIComponent(text)}${columns}`;
				await openAt(page, query, 1600);
				const wide = await drawn();
				expect(wide.starts.length, text).toBeGreaterThan(0);
				for (const sign of [...wide.starts, ...wide.ends]) expect(sign, text).toMatch(/^double /);
				await openAt(page, query, 300);
				const lines = (await inChart(page, linesIn)).flat() as Line[];
				expect(lines.length, `${text} wraps at 300px`).toBeGreaterThan(
					text.includes("part:") ? 2 : 1,
				);
				expect(await drawn(), `${text} ${columns} at 300px`).toEqual(wide);
			}
	});

	test("the cells after the last bar flow as cells where they cannot stay beside it", async ({
		page,
	}) => {
		const cellsByLine = async () => {
			const row = (await inChart(page, drawnRows)).at(-1);
			return byLine((row as DrawnRow).cells).map((l) => l.length);
		};
		// Two a line, a fermata and a jump: no line holds the last bar and both, so nothing moves.
		await openAt(
			page,
			`text=${encodeURIComponent("# T\n## A\n| G | Fine |\n| C | F | ... | D.C. al Fine |\n")}`,
			300,
		);
		expect(await cellsByLine()).toEqual([2, 2]);
		// Three a line: the last bar starts a line with both.
		await openAt(
			page,
			`text=${encodeURIComponent("# T\n## A\n| G | Fine |\n| C | F | G | Am | Dm | ... | D.C. al Fine |\n")}`,
			340,
		);
		expect(await cellsByLine()).toEqual([3, 1, 3]);
	});

	test("every later line's number is the same size and at the same left edge, whatever cell starts the line, however the size is given", async ({
		page,
	}) => {
		test.setTimeout(60_000);
		const text = encodeURIComponent(
			"# K\n## A\n| C | F | @B | G | Am | ... | Dm | @C | G | C | Segno | E | F | G | ... | Am | D.S. |\n",
		);
		const starts = new Set<string>();
		for (const size of ["20px", "1.25rem", "1.25em", "125%"])
			for (let width = 260; width <= 460; width += 25) {
				await page.setViewportSize({ width, height: 900 });
				await page.goto(
					`/chart?text=${text}&css=${encodeURIComponent(`body{margin:0}barmark-chart{margin:0;--barmark-size:${size}}`)}`,
				);
				await page.evaluate(() => document.fonts.ready);
				const label = `${size} at ${width}px`;
				const [lines] = (await inChart(page, linesIn)) as Line[][];
				const shown = (lines as Line[]).filter((l) => l.number);
				for (const line of shown.slice(1)) {
					const first = (shown[0] as Line).number as Text;
					expect(Math.abs((line.number as Text).left - first.left), label).toBeLessThanOrEqual(0.5);
				}
				const sizes = await inChart(page, (root) => {
					const row = root.querySelector(".bm-grid>.bm-row") as Element;
					const first = Number.parseFloat(
						getComputedStyle(row.querySelector(".bm-bar-number") as Element).fontSize,
					);
					const later = [...row.querySelectorAll(":scope>.bm-bar")].flatMap((cell) => {
						const drawn =
							cell.querySelector(":scope>.bm-bar-body") ??
							(cell.querySelector(":scope>[aria-hidden]") as Element);
						const after = getComputedStyle(drawn, "::after");
						if (Number(after.opacity) === 0 || ["none", "normal"].includes(after.content))
							return [];
						const kind = cell.className.match(/bm-(mark|fermata|direction)/)?.[1] ?? "bar";
						return [{ kind, font: Number.parseFloat(after.fontSize) }];
					});
					return { first, later };
				});
				for (const { kind, font } of sizes.later) {
					starts.add(kind);
					expect(Math.abs(font - sizes.first), `${kind}, ${label}`).toBeLessThanOrEqual(0.05);
				}
			}
		expect([...starts].sort()).toEqual(["bar", "direction", "fermata", "mark"]);
	});

	test("a count that cannot sit beside one bar takes a line of its own, and the page does not scroll", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 240, height: 900 });
		await page.goto(
			`/chart?chart=example&css=${encodeURIComponent("body{margin:0}barmark-chart{margin:0;--barmark-size:32px}")}`,
		);
		await page.evaluate(() => document.fonts.ready);
		const placed = await inChart(page, (root) => {
			const times = [...root.querySelectorAll(".bm-grid>.bm-row .bm-times")].find((t) =>
				t.textContent?.includes("as needed"),
			) as Element;
			const row = times.closest(".bm-row") as Element;
			const bars = [...row.querySelectorAll(":scope>.bm-bar")];
			const last = (bars.at(-1) as Element).getBoundingClientRect();
			return { below: times.getBoundingClientRect().top >= last.bottom - 0.5 };
		});
		expect(placed.below).toBe(true);
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
			),
		).toBeLessThanOrEqual(4);
	});

	test("with columns by row at large text, a bar is never narrower than its chords, played numbers too", async ({
		page,
	}) => {
		for (const [css, width, numbers] of [
			["html{font-size:32px}", 240, ""],
			["barmark-chart{--barmark-size:32px}", 240, "&numbers=played"],
			["barmark-chart{--barmark-size:48px}", 300, "&numbers=played"],
		] as const) {
			await page.setViewportSize({ width, height: 900 });
			await page.goto(
				`/chart?chart=longBar&columns=row${numbers}&css=${encodeURIComponent(`${css}body{margin:0}barmark-chart{margin:0}`)}`,
			);
			await page.evaluate(() => document.fonts.ready);
			// Each chord inside its bar: from the bar line to the next.
			const outside = await inChart(page, (root) =>
				[...root.querySelectorAll(".bm-grid>.bm-row>.bm-bar")].flatMap((bar) => {
					const box = bar.getBoundingClientRect();
					return [...bar.querySelectorAll(".bm-chord")]
						.map((c) => c.getBoundingClientRect())
						.filter((c) => c.left < box.left - 0.5 || c.right > box.right + 0.5)
						.map((c) => [c.left, c.right, box.left, box.right]);
				}),
			);
			expect(outside, `${css}${numbers} at ${width}px`).toEqual([]);
		}
	});

	/** Every bar of every system, as boxes. */
	const systemBars = (page: Page) =>
		inChart(page, (root) =>
			[...root.querySelectorAll(".bm-system .bm-bar")].map((b) =>
				b.getBoundingClientRect().toJSON(),
			),
		) as Promise<Box[]>;

	/**
	 * A line's label and number placed: above its first bar, inside the line's
	 * width from its left edge, the number (if any) just before the label (a
	 * small gap, never over it), nothing inside the line.
	 */
	const placedAbove = (line: Line, label: Text) => {
		const before = label.left - (line.number?.right ?? label.left - 1);
		return [
			[label.bottom > 0.5, "label not above its bar"],
			[label.left < line.bar.left - 0.5, "label left of its bar"],
			[(line.number?.bottom ?? 0) > 0.5, "number not above its bar"],
			[before < 0.5 || before > 12, `number ${before.toFixed(1)}px before its label`],
			[line.others > 0, "text inside the line"],
		] as const;
	};

	/** A line's label and number: its part's label, placed above its bars. */
	const lineAbove = (line: Line, part: string, where: string) => {
		const label = line.label;
		if (label?.text !== part || !label) return [`${where} shows ${label?.text}`];
		return placedAbove(line, label).flatMap(([bad, what]) => (bad ? [`${where}: ${what}`] : []));
	};

	/** A line's label and number, as boxes on the page. */
	const textsOf = (line: Line) =>
		[line.label, line.number].flatMap((t) =>
			t?.text ? [{ ...t, top: t.top + line.bar.top, bottom: t.bottom + line.bar.top }] : [],
		);

	/**
	 * Every part row's lines show its label, above its first bar and from its
	 * left edge; no label or number overlaps a bar or another label or number.
	 * The problems found, as text.
	 */
	const labelsAbove = async (page: Page, at: string) => {
		const parts = await inChart(page, (root) =>
			[...root.querySelectorAll(".bm-part-row")].map(
				(row) => row.querySelector(".bm-part-label")?.textContent ?? "",
			),
		);
		const rows = ((await inChart(page, linesIn)) as Line[][]).slice(-parts.length);
		const bars = await systemBars(page);
		// One slot for the number on every part's line: the labels line up.
		const lefts = rows.flat().map((l) => l.label?.left ?? 0);
		const unaligned =
			Math.max(...lefts) - Math.min(...lefts) > 0.5 ? [`${at}: labels start at ${lefts}`] : [];
		const texts = rows.flat().flatMap(textsOf);
		const crossing = texts.flatMap((t, i) =>
			[...bars, ...texts.slice(i + 1)]
				.filter((b) => overlap(t, b))
				.map(() => `${at}: ${t.text} overlaps`),
		);
		return [
			...rows.flatMap((lines, p) =>
				lines.flatMap((line, k) =>
					lineAbove(line, parts[p] ?? "", `${at}: ${parts[p]} line ${k + 1}`),
				),
			),
			...crossing,
			...unaligned,
		];
	};

	/** Shenandoah's lead part's numbers by line, and whether its chart scrolls, at a width and with options. */
	const shenandoahAt = async (page: Page, width: number, options = "") => {
		await openAt(page, `file=shenandoah${options}`, width);
		const rows = (await inChart(page, linesIn)) as Line[][];
		return { numbers: numbers(rows[0] ?? []), scrolls: await chartScrolls(page) };
	};

	test("Shenandoah at 320px: no sideways scroll, each part's label above its first bar on every line", async ({
		page,
	}) => {
		for (const width of [320, 340]) {
			const drawn = await shenandoahAt(page, width);
			expect(drawn.scrolls, `${width}px`).toBe(false);
			expect(await labelsAbove(page, `${width}px`)).toEqual([]);
			// The lead part's number on every line: its first bar's (a pickup first, unnumbered).
			expect(drawn.numbers).toEqual([null, "1", "2", "3"]);
		}
	});

	// The estimate runs a little high: in Chromium Shenandoah keeps its label column from 391px (it scrolled up to between 340 and 360px).
	test("where the label column fits, the labels stay in it, left of the bars", async ({ page }) => {
		for (const width of [400, 600]) {
			await openAt(page, "file=shenandoah", width);
			expect(await chartScrolls(page), `${width}px`).toBe(false);
			for (const lines of (await inChart(page, linesIn)) as Line[][])
				for (const line of lines) {
					expect(line.label?.right ?? 0, `${width}px`).toBeLessThan(line.bar.left);
					expect(line.label?.top ?? 0, `${width}px`).toBeGreaterThan(0);
				}
		}
	});

	/** A system of three parts, one with a long label, and bars of mixed widths, counted. */
	const LONG =
		"# Long\npart: Gtr = Guitar\npart: Keyboards2Lh = Keyboard\npart: Bs = Bass\n## A\nGtr |: C | Ebmaj7(#11) | G | Am7(b5)/G | F :| x3\nKeyboards2Lh |: {C3} | {E3} | {G3} | {A3} | {F3} :| x3\nBs |: {C2} | {E2} | {G1} | {A1} | {F1} :| x3\n";

	test("a long label: above its bars on every line, from 240 to 320px, with no sideways scroll", async ({
		page,
	}) => {
		for (const options of ["", "&columns=row", "&numbers=off"])
			for (const width of [240, 280, 320]) {
				await openAt(page, `text=${encodeURIComponent(LONG)}${options}`, width);
				const at = `${options || "default"} at ${width}px`;
				expect(await chartScrolls(page), at).toBe(false);
				expect(await labelsAbove(page, at)).toEqual([]);
			}
	});

	test("with played numbers each line's label and played numbers are above its bars", async ({
		page,
	}) => {
		for (const width of [320, 360]) {
			const drawn = await shenandoahAt(page, width, "&numbers=played");
			expect(drawn.scrolls, `${width}px`).toBe(false);
			expect(await labelsAbove(page, `played at ${width}px`)).toEqual([]);
			expect(drawn.numbers.slice(1)).toEqual(["1", "2", "3"]);
		}
	});

	// An unreadable part row (a line of bars the others do not have) spans the system's line: it must
	// neither open the emptied label column again nor stretch the columns until the cells after the last
	// bar run past the box.
	const SHORT_ROW =
		"# Short\npart: Ah = Part 0\npart: BuxcWwGZOOtlLc = Part 1\npart: C = Part 2\npart: DvSHnheEDIeo = Part 3\n## A\n| C | F | G | C |\nAh |: G | Am | G | D7 | Cmaj9 Fmaj9 Dm11 G13 | ... :| x3\nBuxcWwGZOOtlLc |: Am7 D7 | {C2} | C | Ebmaj7(#11) Abmaj7 | ... :| x3\nC |: G7 C | C | Am | Am | Ebmaj7(#11) Abmaj7 | ... :| x3\nDvSHnheEDIeo |: C / G / | F | Am7 D7 | F | Am7(b5)/G D7(b9)/F# | ... :| x3\n";

	const SHORT_LINE =
		"# Short\npart: Afem = Part 0\npart: BtSbWwuaBetd = Part 1\npart: CE = Part 2\npart: DMoIeCSoPJdylm = Part 3\n## A\nAfem | Cmaj7 | C / G / | {G1} {D2} | D7 | {G1} {D2} | ... |\nBtSbWwuaBetd | {C2} | G7 C | D7 | Am7(b5)/G D7(b9)/F# | G7 C | ... |\nCE | {C2} | Am7 D7 | Am7(b5)/G D7(b9)/F# | Cmaj7 | Am | ... |\nDMoIeCSoPJdylm | G7 C | Ebmaj7(#11) Abmaj7 | D7 | Ebmaj7(#11) Abmaj7 | ... |\n";

	test("with an unreadable part row, the labels are above and the bars start at the box's left edge", async ({
		page,
	}) => {
		for (const [chart, options, width] of [
			[SHORT_ROW, "", 400],
			[SHORT_ROW, "&numbers=played", 420],
			[SHORT_ROW, "&columns=row&numbers=played", 400],
			[SHORT_LINE, "&columns=row&numbers=played", 360],
		] as const) {
			await openAt(page, `text=${encodeURIComponent(chart)}${options}`, width);
			const at = `${options || "default"} at ${width}px`;
			expect(await chartScrolls(page), at).toBe(false);
			expect(await labelsAbove(page, at)).toEqual([]);
			// Within a bar line's width or two: the emptied label column takes none of the box.
			expect(Math.abs(await barsFromEdge(page)), at).toBeLessThanOrEqual(4);
		}
	});

	test("with the labels above, the bars a line are counted from the box's whole width", async ({
		page,
	}) => {
		const bars = "| C | F | G | Am | Dm | G |";
		const text = `# Whole\npart: Keyboards2Left = Keys\npart: Bs = Bass\n## A\nKeyboards2Left ${bars}\nBs ${bars}\n`;
		await openAt(page, `text=${encodeURIComponent(text)}`, 280);
		expect(await chartScrolls(page)).toBe(false);
		expect(await labelsAbove(page, "280px")).toEqual([]);
		// Past the 14-character label column there is room for no bar; across the box, three.
		const [keys, bass] = ((await inChart(page, linesIn)) as Line[][]).map(counts1);
		expect(keys).toEqual([3, 3]);
		expect(bass).toEqual([3, 3]);
	});

	/** The site's voice-line chart: a part's chords, and its melody with words. */
	const VOICE =
		"# Voice\npart: Vox = Voice\n## A\nVox | G | C |\nVox.Mel | {G4}:la / {B4}:la / | {C5}:la |\n";

	/** How far the system's bars start from the chart's left edge, inside its padding. */
	const barsFromEdge = (page: Page) =>
		inChart(page, (root) => {
			const chart = root.querySelector(".bm-chart") as HTMLElement;
			const left =
				chart.getBoundingClientRect().left + Number.parseFloat(getComputedStyle(chart).paddingLeft);
			const bars = [...root.querySelectorAll(".bm-system .bm-bar")];
			return Math.min(...bars.map((b) => b.getBoundingClientRect().left)) - left;
		});

	test("a page's rules on the bar-number and part-label parts bring no label column back with the labels above", async ({
		page,
	}) => {
		const rules =
			"barmark-chart::part(bar-number){font-size:12px;padding:0 6px;border:2px solid;margin:4px;width:80px}barmark-chart::part(part-label){font-size:14px;margin:4px}";
		for (const [query, width] of [
			["file=shenandoah", 320],
			["file=shenandoah&numbers=played", 360],
			[`text=${encodeURIComponent(VOICE)}`, 240],
		] as const) {
			await openAt(page, query, width);
			const own = await barsFromEdge(page);
			await openAt(page, query, width, rules);
			const at = `${query.slice(0, 20)} at ${width}px`;
			expect(await chartScrolls(page), at).toBe(false);
			expect(await labelsAbove(page, at)).toEqual([]);
			// The gutter is drawn nowhere a reader sees, and takes none of the box.
			const seen = await inChart(page, (root) => {
				const chart = (root.querySelector(".bm-chart") as Element).getBoundingClientRect();
				return [...root.querySelectorAll(".bm-system .bm-bar-number")]
					.map((g) => g.getBoundingClientRect())
					.filter((r) => r.right > chart.left && r.left < chart.right && r.width * r.height > 0)
					.map((r) => r.toJSON());
			});
			expect(seen, at).toEqual([]);
			expect(Math.abs((await barsFromEdge(page)) - own), at).toBeLessThanOrEqual(0.5);
		}
	});

	test("with the labels above, the number sits in its slot before the label, and labels line up", async ({
		page,
	}) => {
		const bars = "| C | F | G | Am |";
		const long = `# Long\npart: Keyboards2Left = Keys\npart: Bs = Bass\n## A\nKeyboards2Left ${bars}\nBs ${bars}\n`;
		for (const [text, options] of [
			[VOICE, ""],
			[VOICE, "&numbers=played"],
			[VOICE, "&numbers=off"],
			[long, "&numbers=played"],
			[long, "&columns=row&numbers=played"],
			[long, "&numbers=off"],
		] as const)
			for (const width of text === VOICE ? [240, 280, 320] : [240, 280]) {
				await openAt(page, `text=${encodeURIComponent(text)}${options}`, width);
				const at = `${text.slice(2, 6)}${options} at ${width}px`;
				expect(await chartScrolls(page), at).toBe(false);
				expect(await labelsAbove(page, at)).toEqual([]);
				// With no numbers there is no slot: each label starts at its line's left edge.
				if (options === "&numbers=off")
					for (const line of ((await inChart(page, linesIn)) as Line[][]).flat())
						expect(Math.abs((line.label?.left ?? 0) - line.bar.left), at).toBeLessThanOrEqual(8);
			}
	});

	/** A sung part with verses 1, 2, 10 and 11. */
	const VERSES =
		"# V\npart: Vocals = Voice\npart: Gtr = Guitar\n## B\nVocals | {G3}:Oh {C4}:Shen- {C4}:an- {E4}:do- | {G4}:I {G4}:long {E4}:to {C4}:hear |\nGtr | C | F |\nlyrics 2: | sev- en long years | since last I saw |\nlyrics 10: | sev- en long years | since last I saw |\nlyrics 11: | sev- en long years | since last I saw |\n";

	// Where the first bar and the numbers both fit, by the estimate with a tenth to spare: this chart's
	// first bar alone is 211px wide in Chromium, 247 in Firefox, so below about 320px they do not.
	test("with the labels above, verse numbers to 99 are inside the chart's box, with no padding too", async ({
		page,
	}) => {
		for (const element of ["", "&element"])
			for (const padding of ["", "0"])
				for (const width of padding ? [300, 320] : [320, 340, 360]) {
					await openAt(page, `text=${encodeURIComponent(VERSES)}${element}`, width);
					const at = `${element || "server"} padding ${padding || "own"} at ${width}px`;
					const out = await inChart(
						page,
						new Function(
							"root",
							`const chart = root.querySelector(".bm-chart");
							if (${JSON.stringify(padding)}) chart.style.padding = ${JSON.stringify(padding)};
							const system = root.querySelector(".bm-system");
							if (!(Number.parseFloat(getComputedStyle(system).paddingTop) > 0)) return ["labels not above"];
							const box = chart.getBoundingClientRect();
							const verses = [...root.querySelectorAll(".bm-verse")];
							if (verses.length < 4) return ["verses missing"];
							return verses
								.map((v) => [v.textContent, v.getBoundingClientRect()])
								.filter(([, r]) => r.left < box.left - 0.01 || r.right > box.right + 0.01)
								.map(([t, r]) => t + " at " + (r.left - box.left).toFixed(1));`,
						) as (root: ShadowRoot) => string[],
					);
					expect(out, at).toEqual([]);
					expect(await chartScrolls(page), at).toBe(false);
				}
	});

	/** Verse numbers that are cut by the chart's box: their text and how far, by the box's edges. */
	const versesOut = (page: Page) =>
		inChart(page, (root) => {
			const box = (root.querySelector(".bm-chart") as Element).getBoundingClientRect();
			return [...root.querySelectorAll(".bm-verse")]
				.map((v) => [v.textContent, v.getBoundingClientRect()] as const)
				.filter(([, r]) => r.left < box.left - 0.01 || r.right > box.right + 0.01)
				.map(([t, r]) => `${t} by ${Math.max(box.left - r.left, r.right - box.right).toFixed(1)}`);
		});

	/** A voice line with two verses over two bars, and a guitar line; `rows` for the rest. */
	const sung = (
		rows: string,
		voice = "Vocalist | {C4}:Shen- {C4}:an- {E4}:do- {G4}:ah | {C2}:la |",
	) =>
		`# R\npart: Vocalist = Voice\npart: Gtr = Guitar\npart: Bs = Bass\n## A\n${voice}\n${rows}lyrics 2: | da da da da | da |\n`;

	test("with the labels above, the room for verse numbers widens nothing past the box, whatever rows the system holds", async ({
		page,
	}) => {
		const charts = {
			unreadable: sung(
				"Gtr | C | G |\nBs | C | G | Am7(b5)/G D7(b9)/F# | C | C | F | G | Am | Dm |\n",
			),
			tutti: sung("Gtr | C | G |\nBs | C | G |\n").replace("## A\n", "## A\n| C | F | G | C |\n"),
			counted: sung(
				"Gtr |: C | G :| x3\nBs |: C | G :| x3\n",
				"Vocalist |: {C4}:Shen- {C4}:an- {E4}:do- {G4}:ah | {C2}:la :| x3",
			),
			trailing: sung(
				"Gtr | C | G | ... | D.C. |\nBs | C | G | ... | D.C. |\n",
				"Vocalist | {C4}:Shen- {C4}:an- {E4}:do- {G4}:ah | {C2}:la | ... | D.C. |",
			),
		};
		for (const [name, text] of Object.entries(charts))
			for (const width of [240, 280, 320, 340, 360, 380, 400]) {
				await openAt(page, `text=${encodeURIComponent(text)}`, width);
				const at = `${name} at ${width}px`;
				expect(await chartScrolls(page), at).toBe(false);
				expect(await labelsAbove(page, at)).toEqual([]);
			}
	});

	// A lyric row under a chord part numbers its verses too; where the bars leave room, numbers to 99
	// are inside the box, and a verse's one digit is wherever the chart has its own padding.
	test("with the labels above, a voice line's and a lyric row's verse numbers are inside the box where there is room", async ({
		page,
	}) => {
		const lyricRow =
			"# C\npart: Vocalist12 = Voice\npart: Gtr = Guitar\n## A\nVocalist12 | C | F | G | C |\nGtr | C | F | G | C |\nlyrics 10: | la la | la la | la | la |\nlyrics 11: | la la | la la | la | la |\n";
		const tutti = sung("Gtr | C | G |\nBs | C | G |\n").replace(
			"## A\n",
			"## A\n| C | F | G | C |\n",
		);
		for (const [name, text, widths] of [
			["lyric row", lyricRow, [260, 280, 300]],
			["voice line", VERSES, [280, 300]],
			["one digit", tutti, [240, 260, 280, 300]],
		] as const)
			for (const width of widths) {
				await openAt(page, `text=${encodeURIComponent(text)}`, width);
				const at = `${name} at ${width}px`;
				expect(await versesOut(page), at).toEqual([]);
				expect(await chartScrolls(page), at).toBe(false);
			}
	});

	// The count stays beside its line's last bar only with a tenth to spare on the bar: here, in a 300px
	// box, it has not, and it goes under the bar (beside it, Firefox, drawing the bar wider, scrolls).
	test("with the labels above, a count with less than a tenth to spare goes under its bar", async ({
		page,
	}) => {
		const text = sung("Gtr |: C :| x3\n", "Vocalist |: {C4}:Shen- {C4}:an- {E4}:do- {G4}:ah :| x3");
		await openAt(page, `text=${encodeURIComponent(text)}`, 300);
		expect(await chartScrolls(page)).toBe(false);
		const below = await inChart(page, (root) =>
			[...root.querySelectorAll(".bm-system>.bm-row:has(.bm-repeat)")].map((row) => {
				const bar = (row.querySelector(".bm-bar") as Element).getBoundingClientRect();
				const count = (row.querySelector(".bm-repeat") as Element).getBoundingClientRect();
				return count.top >= bar.bottom - 0.5;
			}),
		);
		expect(below.length).toBeGreaterThanOrEqual(2);
		expect(below.every(Boolean)).toBe(true);
	});

	test("with the labels above, a label longer than the box is cut at its edge", async ({
		page,
	}) => {
		// Sixteen of the widest letter: wider than the box with the number's slot, though its estimated
		// column (0.62 a character) fits, so the system is otherwise drawn within the box.
		const long = "W".repeat(16);
		const text = `# Cut\npart: ${long} = Keys\npart: Bs = Bass\n## A\n${long} | C | F | G | Am |\nBs | C | F | G | Am |\n`;
		for (const width of [240, 260]) {
			await openAt(page, `text=${encodeURIComponent(text)}`, width);
			const at = `${width}px`;
			expect(await chartScrolls(page), at).toBe(false);
			// The label's box, each line's: none past the chart's content edge.
			const past = await inChart(page, (root) => {
				const chart = root.querySelector(".bm-chart") as Element;
				const edge =
					chart.getBoundingClientRect().right -
					Number.parseFloat(getComputedStyle(chart).paddingRight);
				if (
					!(
						Number.parseFloat(
							getComputedStyle(root.querySelector(".bm-system") as Element).paddingTop,
						) > 0
					)
				)
					return ["labels not above"];
				return [...root.querySelectorAll(".bm-part-row .bm-bar-body")].flatMap((body) => {
					const style = getComputedStyle(body, "::before");
					if (Number(style.opacity) === 0) return [];
					const right =
						(body.closest(".bm-bar") as Element).getBoundingClientRect().left +
						Number.parseFloat(style.left) +
						Number.parseFloat(style.width);
					return right > edge + 0.5
						? [`label to ${(right - edge).toFixed(1)}px past the edge`]
						: [];
				});
			});
			expect(past, at).toEqual([]);
		}
	});

	/** A chart at 320px on a right-to-left page, which must not scroll. */
	const openRtl = async (page: Page, query: string) => {
		await openAt(page, query, 320);
		await page.evaluate(() => document.documentElement.setAttribute("dir", "rtl"));
		expect(await chartScrolls(page)).toBe(false);
	};

	// Each label starts in its line's first bar, at its right, and stays inside the box.
	test("on a right-to-left page, the labels above stay inside the box", async ({ page }) => {
		await openRtl(page, "file=shenandoah");
		const out = await inChart(page, (root) => {
			const box = (root.querySelector(".bm-chart") as Element).getBoundingClientRect();
			if (
				!(
					Number.parseFloat(
						getComputedStyle(root.querySelector(".bm-system") as Element).paddingTop,
					) > 0
				)
			)
				return ["labels not above"];
			const shown = [...root.querySelectorAll(".bm-part-row .bm-bar-body")].flatMap((body) => {
				const style = getComputedStyle(body, "::before");
				if (Number(style.opacity) === 0) return [];
				// Placed from the line's start, its right edge here (with both insets set, the end's is ignored).
				const bar = (body.closest(".bm-bar") as Element).getBoundingClientRect().right;
				const right = bar - Number.parseFloat(style.right);
				return [[right - Number.parseFloat(style.width), right, bar]];
			});
			if (shown.length < 3) return ["labels missing"];
			return shown
				.filter(
					([l = 0, r = 0, bar = 0]) => l < box.left - 0.5 || r > Math.min(box.right, bar) + 0.5,
				)
				.map(([l = 0, r = 0]) => `label at ${l.toFixed(1)} to ${r.toFixed(1)}`);
		});
		expect(out).toEqual([]);
	});

	// The gutter's text is placed from the line's end (`inset-inline-end`), outside the gate too: on a
	// right-to-left page a later line's number is at the line's start, in the gutter, not over a bar
	// (its box reaches about 2px over its bar line, known: see FINDINGS).
	test("on a right-to-left page, a wrapped plain row's later number sits at its line's start", async ({
		page,
	}) => {
		const text = "# Plain\n## A\n| C | F | G | Am | Dm | G7 | C | F | G | Am | Dm | G7 |\n";
		await openRtl(page, `text=${encodeURIComponent(text)}`);
		const out = await inChart(page, (root) => {
			const box = (root.querySelector(".bm-chart") as Element).getBoundingClientRect();
			const shown = [...root.querySelectorAll(".bm-grid>.bm-row>.bm-bar")].flatMap((bar) => {
				const style = getComputedStyle(bar.querySelector(".bm-bar-body") as Element, "::after");
				if (Number(style.opacity) === 0 || !style.content.startsWith('"')) return [];
				const r = bar.getBoundingClientRect();
				const left = r.left + Number.parseFloat(style.left);
				return [[left, left + Number.parseFloat(style.width), r.right]];
			});
			if (shown.length < 1) return ["no later number"];
			return shown
				.filter(([l = 0, r = 0, bar = 0]) => l < bar - 3 || r > box.right + 0.5)
				.map(
					([l = 0, r = 0, bar = 0]) =>
						`number at ${l.toFixed(1)} to ${r.toFixed(1)}, its bar ends at ${bar.toFixed(1)}`,
				);
		});
		expect(out).toEqual([]);
	});

	/** A system with a repeat count and cells after its last bar, every part. */
	const TAILED =
		"# Tailed\npart: Gtr = N0\npart: Keys = N1\npart: Keyboards2Lh = N2\n## A\nGtr |: C | {C2} | Am7 D7 | G | G7 C | ... | D.C. :| x12\nKeys |: Am | {C2} | F | Am7(b5)/G D7(b9)/F# | {G1} {D2} | ... | D.C. :| x12\nKeyboards2Lh |: {G1} {D2} | Cmaj7 | C / G / | Ebmaj7(#11) Abmaj7 | C / G / | ... | D.C. :| x3\n";

	// The widths are estimates, and a browser can draw bars wider than estimated (Firefox some 12 to 15
	// percent wider than Chromium; here a page's spacing does it): with the room the label column gave
	// up, the cells after the last bar and the count stay on its line only with a tenth to spare.
	test("with the labels above, bars drawn wider than estimated keep the cells after the last bar and the count inside the box", async ({
		page,
	}) => {
		for (const options of ["", "&columns=row"]) {
			await openAt(
				page,
				`text=${encodeURIComponent(TAILED)}${options}`,
				400,
				"barmark-chart::part(chord){letter-spacing:.06em}",
			);
			const at = `${options || "default"} at 400px`;
			expect(await labelsAbove(page, at)).toEqual([]);
			expect(await chartScrolls(page), at).toBe(false);
		}
	});

	test("printed on a narrow page, the labels are above the bars too", async ({ page }) => {
		await page.emulateMedia({ media: "print" });
		await openAt(page, "file=shenandoah", 320);
		expect(await labelsAbove(page, "print at 320px")).toEqual([]);
		const right = await inChart(page, (root) => {
			const chart = (root.querySelector(".bm-chart") as Element).getBoundingClientRect();
			const bars = [...root.querySelectorAll(".bm-bar")].map((b) => b.getBoundingClientRect());
			return Math.max(...bars.map((b) => b.right)) - chart.right;
		});
		expect(right).toBeLessThanOrEqual(0);
	});

	test("on one line nothing more is shown", async ({ page }) => {
		for (const chart of ["four", "eight", "wideParts", "jump"]) {
			await openAt(page, `chart=${chart}`, 1200);
			const rows = (await inChart(page, linesIn)) as Line[][];
			for (const lines of rows) {
				expect(lines, chart).toHaveLength(1);
				expect(lines[0]?.others, chart).toBe(0);
			}
		}
	});

	test("with bar numbers off the labels repeat and no line shows a number", async ({ page }) => {
		await openAt(page, "chart=wideParts&numbers=off", 360);
		const [gtr, pno] = await wideParts(page);
		for (const part of [gtr, pno] as Line[][]) expect(numbers(part).filter(Boolean)).toEqual([]);
		await openAt(page, "chart=eight&numbers=off", 360);
		const [lines] = (await inChart(page, linesIn)) as Line[][];
		// No gutter, so more bars a line than with numbers (3, 3, 2): still wrapped.
		expect(counts([lines as Line[]])).toEqual([[4, 4]]);
		expect(numbers(lines as Line[]).filter(Boolean)).toEqual([]);
	});

	test("in a wrapped row, chord notes still open on hover and on focus", async ({ page }) => {
		await openAt(page, "chart=four&notes", 360);
		const third = page.locator(".bm-grid .bm-bar").nth(2);
		const label = third.locator(".bm-noted>.bm-cn");
		await expect(label).toBeHidden();
		// Bar 3 opens the second line: its own chord, pointed at where the gutter text is beside it.
		await third.locator(".bm-noted>.bm-chord").hover();
		await expect(label).toBeVisible();
		await page.mouse.move(2, 2);
		await expect(label).toBeHidden();
		await third.focus();
		await expect(third.locator(".bm-bar-notes")).toBeVisible();
		// The second bar's last chord, under where bar 3's generated text would be on line 1.
		await openAt(page, "chart=eight&notes", 1200);
		const second = page.locator(".bm-grid .bm-bar").nth(1);
		await second
			.locator(".bm-noted>.bm-chord")
			.last()
			.hover({ position: { x: 3, y: 5 } });
		await expect(second.locator(".bm-noted>.bm-cn").last()).toBeVisible();
	});

	test("a browser without subgrid, mod() and round() wraps a plain row by flex, with no text repeated", async ({
		page,
	}) => {
		await openAt(page, "chart=eight&unwrapped", 360);
		const drawn = await inChart(page, (root) => {
			const row = root.querySelector(".bm-grid>.bm-row") as Element;
			const after = [...row.querySelectorAll(".bm-bar-body")].map(
				(b) => getComputedStyle(b, "::after").content,
			);
			return { display: getComputedStyle(row).display, after };
		});
		expect(drawn.display).toBe("flex");
		for (const content of drawn.after) expect(["none", "normal"]).toContain(content);
	});

	/** Chromium's own accessibility tree: every node's role and name, in order. */
	const axTree = async (page: Page) => {
		const cdp = await page.context().newCDPSession(page);
		const { nodes } = (await cdp.send("Accessibility.getFullAXTree")) as {
			nodes: { ignored: boolean; role?: { value: string }; name?: { value: string } }[];
		};
		await cdp.detach();
		return nodes
			.filter((n) => !n.ignored)
			.map((n) => `${n.role?.value}: ${n.name?.value ?? ""}`)
			.join("\n");
	};

	for (const chart of ["eight", "wideParts", "thrice&numbers=played"])
		test(`what a screen reader is given is the same as before (${chart})`, async ({
			page,
			browserName,
		}) => {
			await openAt(page, `chart=${chart}&unwrapped`, 360);
			const aria = await page.locator("barmark-chart").ariaSnapshot();
			const tree = browserName === "chromium" ? await axTree(page) : "";
			await openAt(page, `chart=${chart}`, 360);
			const lines = (await inChart(page, linesIn)) as Line[][];
			expect(lines[0]?.length ?? 0).toBeGreaterThan(1);
			expect(await page.locator("barmark-chart").ariaSnapshot()).toBe(aria);
			if (browserName === "chromium") expect(await axTree(page)).toBe(tree);
		});
});

test.describe("show-part", () => {
	test("changing it redraws the chart as that part, and removing it brings the whole chart back", async ({
		page,
	}) => {
		await page.goto("/element");
		const systems = page.locator("#inline .bm-system");
		const meta = page.locator("#inline [part=meta]");
		await page.evaluate(() => {
			const el = document.querySelector("#inline") as HTMLElement & { text: string | null };
			el.text = "part: Gtr = Guitar\npart: Pno = Piano\nGtr | G | C |\nPno | Em | C |";
		});
		await expect(systems).toHaveCount(1);
		await page.evaluate(() => {
			(document.querySelector("#inline") as HTMLElement & { showPart: string | null }).showPart =
				"Pno";
		});
		await expect(page.locator("#inline")).toHaveAttribute("show-part", "Pno");
		await expect(systems).toHaveCount(0);
		await expect(meta).toHaveText("Piano");
		await page.evaluate(() => document.querySelector("#inline")?.removeAttribute("show-part"));
		await expect(systems).toHaveCount(1);
	});
});

/** Each drawn row's bars (bar-number gutter excluded): left, right and top, in px. */
type Bar = { left: number; right: number; top: number };
const barsOf = (page: Page, selector = "barmark-chart") =>
	inChart(
		page,
		(root) =>
			[...root.querySelectorAll(".bm-row")].map((row) =>
				[...row.querySelectorAll(":scope>.bm-bar")].map((bar) => {
					const r = bar.getBoundingClientRect();
					return { left: r.left, right: r.right, top: r.top };
				}),
			),
		selector,
	) as Promise<Bar[][]>;
/** Row r's bar i (from the end when negative), which the test expects to be there. */
function barAt(rows: Bar[][], r: number, i: number): Bar {
	const bar = rows[r]?.at(i);
	if (!bar) throw new Error(`no bar ${i} in row ${r}`);
	return bar;
}
const width = (bar: Bar) => bar.right - bar.left;
/** The chart at `path`, its font loaded, as rows of bars. */
async function drawnBars(page: Page, path: string): Promise<Bar[][]> {
	await page.goto(path);
	await page.evaluate(() => document.fonts.ready);
	return barsOf(page);
}

test.describe("columns", () => {
	test.beforeEach(async ({ page }) => {
		await page.setViewportSize({ width: 1600, height: 900 });
	});

	test("shared: a busy bar widens its column in every row of the section, as before", async ({
		page,
	}) => {
		const rows = await drawnBars(page, "/chart?chart=columns");
		expect(width(barAt(rows, 0, 1))).toBeGreaterThan(2 * width(barAt(rows, 0, 0)));
		for (const i of [0, 1, 2, 3])
			expect(Math.abs(barAt(rows, 1, i).right - barAt(rows, 0, i).right)).toBeLessThan(1);
	});

	for (const odd of ["bogus", "ROW", ""])
		test(`an unknown value ("${odd}") lays out as shared`, async ({ page }) => {
			const shared = await drawnBars(page, "/chart?chart=columns");
			expect(await drawnBars(page, `/chart?chart=columns&columns=${odd}`)).toEqual(shared);
		});

	test("row: a busy bar widens only its own row", async ({ page }) => {
		const rows = await drawnBars(page, "/chart?chart=columns&columns=row");
		const [busy, plain] = [barAt(rows, 0, 1), barAt(rows, 1, 1)];
		expect(width(busy)).toBeGreaterThan(2 * width(barAt(rows, 0, 0)));
		// The plain row's second bar is as narrow as its first, far narrower than the busy one.
		expect(Math.abs(width(plain) - width(barAt(rows, 1, 0)))).toBeLessThan(1);
		expect(width(plain)).toBeLessThan(width(busy) / 2);
		// Its bar lines no longer line up with the busy row's, but both start at the first barline.
		expect(Math.abs(barAt(rows, 1, 0).left - barAt(rows, 0, 0).left)).toBeLessThan(1);
		expect(barAt(rows, 1, -1).right).toBeLessThan(barAt(rows, 0, -1).right - 50);
	});

	test("row: every row stays one line of bars, touching end to end", async ({ page }) => {
		const rows = await drawnBars(page, "/chart?chart=columns&columns=row");
		expect(rows.map((r) => r.length)).toEqual([4, 4, 2, 2, 2, 2, 8]);
		for (const row of rows)
			for (const [i, bar] of row.entries()) {
				expect(Math.abs(bar.top - (row[0]?.top ?? 0))).toBeLessThan(1);
				if (i > 0) expect(Math.abs(bar.left - (row[i - 1]?.right ?? 0))).toBeLessThan(1);
			}
	});

	test("row: endings, %, an unreadable slot and an error box still draw", async ({ page }) => {
		await page.goto("/chart?chart=columns&columns=row");
		await page.evaluate(() => document.fonts.ready);
		const drawn = await inChart(page, (root) => {
			const box = (s: string) => (root.querySelector(s) as Element).getBoundingClientRect();
			const style = (s: string) => getComputedStyle(root.querySelector(s) as Element);
			const ending = root.querySelector(".bm-ending>.bm-bar") as Element;
			const error = box(".bm-error");
			const rows = [...root.querySelectorAll(".bm-section:nth-of-type(2) .bm-row")];
			return {
				endingTop: getComputedStyle(ending).borderTopStyle,
				endingLabel: getComputedStyle(ending, "::after").content,
				repeatStart: style(".bm-row>div.bm-bar[data-repeat-start]").borderLeftStyle,
				simile: box(".bm-ending .bm-hold, .bm-ending .bm-chord").width > 0,
				unread: style(".bm-unread").textDecorationStyle,
				error: { width: error.width, height: error.height, top: error.top },
				rowAbove: (rows[3] as Element).getBoundingClientRect().bottom,
				rowBelow: (rows[4] as Element).querySelector(".bm-bar")?.getBoundingClientRect().top,
			};
		});
		expect(drawn.endingTop).toBe("solid");
		expect(drawn.endingLabel).toBe('"1."');
		expect(drawn.repeatStart).toBe("double");
		expect(drawn.simile).toBe(true);
		expect(drawn.unread).toBe("wavy");
		expect(drawn.error.width).toBeGreaterThan(50);
		expect(drawn.error.height).toBeGreaterThan(5);
		expect(drawn.error.top).toBeGreaterThanOrEqual(drawn.rowAbove - 1);
		expect(drawn.rowBelow ?? 0).toBeGreaterThanOrEqual(drawn.error.top + drawn.error.height - 1);
	});

	test("row: a system's parts keep their bar lines together", async ({ page }) => {
		for (const path of ["/chart?chart=piano&columns=row", "/chart?chart=parts&columns=row"]) {
			await page.goto(path);
			await page.evaluate(() => document.fonts.ready);
			const systems = await inChart(page, (root) =>
				[...root.querySelectorAll(".bm-system")].map((system) =>
					[...system.querySelectorAll(":scope>.bm-row")].map((row) =>
						[...row.querySelectorAll(":scope>.bm-bar")].map(
							(bar) => bar.getBoundingClientRect().right,
						),
					),
				),
			);
			expect(systems.length).toBeGreaterThan(0);
			for (const rows of systems)
				for (const row of rows)
					for (const [i, right] of row.entries())
						expect(Math.abs(right - (rows[0]?.[i] ?? 0))).toBeLessThan(1);
		}
	});

	const phone = async (page: Page, query: string) => {
		await page.setViewportSize({ width: 360, height: 800 });
		await page.goto(
			`/chart?${query}&css=${encodeURIComponent("body{margin:0}barmark-chart{margin:0}")}`,
		);
		await page.evaluate(() => document.fonts.ready);
		return page.evaluate(() => ({
			scroll: document.documentElement.scrollWidth,
			client: document.documentElement.clientWidth,
		}));
	};
	for (const chart of ["columns", "long", "busy"])
		test(`row: ${chart} wraps on a phone without scrolling sideways`, async ({ page }) => {
			const { scroll, client } = await phone(page, `chart=${chart}&columns=row`);
			expect(scroll).toBeLessThanOrEqual(client);
		});
	// Morning Song's widest system is wider than a phone in either layout. It used to scroll inside the
	// chart's box (a system did not wrap); now it wraps whole in both, so neither chart scrolls, and
	// row's widest system is still no wider than shared's.
	test("row: systems on a phone are no wider than shared", async ({ page }) => {
		const widths = () =>
			inChart(page, (root) => {
				const chart = root.querySelector(".bm-chart") as Element;
				const systems = [...root.querySelectorAll(".bm-system")].map(
					(s) => s.getBoundingClientRect().width,
				);
				return {
					scroll: chart.scrollWidth,
					client: chart.clientWidth,
					widest: Math.max(...systems),
				};
			});
		await phone(page, "chart=parts");
		const shared = await widths();
		await phone(page, "chart=parts&columns=row");
		const row = await widths();
		expect(shared.scroll).toBeLessThanOrEqual(shared.client);
		expect(row.scroll).toBeLessThanOrEqual(row.client);
		expect(row.widest).toBeLessThanOrEqual(shared.widest + 0.5);
	});

	test("row: a screen reader hears the same chart", async ({ page }) => {
		const heard = () =>
			page
				.locator("barmark-chart")
				.first()
				.evaluate((el) =>
					[...(el.shadowRoot?.querySelectorAll(".bm-sr, [aria-label], [role]") ?? [])].map(
						(e) => `${e.getAttribute("role")}|${e.getAttribute("aria-label")}|${e.textContent}`,
					),
				);
		for (const chart of ["columns", "parts", "lead"]) {
			await page.goto(`/chart?chart=${chart}`);
			const shared = await heard();
			await page.goto(`/chart?chart=${chart}&columns=row`);
			expect(await heard()).toEqual(shared);
		}
	});

	test("the element takes columns as an attribute, server-rendered or not", async ({ page }) => {
		await page.goto("/element");
		await expect(page.locator("#inline .bm-heading")).toHaveText("Verse");
		await page.evaluate(() => {
			(document.querySelector("#inline") as HTMLElement & { columns: string }).columns = "row";
			document.querySelector("#columns")?.setAttribute("columns", "row");
		});
		await expect(page.locator("#inline .bm-chart")).toHaveAttribute("data-columns", "row");
		await expect(page.locator("#columns .bm-chart")).toHaveAttribute("data-columns", "row");
		const rowed = await barsOf(page, "#columns");
		expect(width(barAt(rowed, 1, 0))).toBeLessThan(width(barAt(rowed, 0, 0)) / 2);
		await page.evaluate(() => document.querySelector("#columns")?.setAttribute("columns", "x"));
		await expect(page.locator("#columns .bm-chart")).not.toHaveAttribute("data-columns", /.*/);
		const shared = await barsOf(page, "#columns");
		expect(Math.abs(width(barAt(shared, 1, 0)) - width(barAt(shared, 0, 0)))).toBeLessThan(1);
	});
});

test.describe("chord diagrams", () => {
	/** The colour a probe with this CSS colour computes to, on this page. */
	const computed = (page: Page, css: string) =>
		page.evaluate((c) => {
			const probe = document.createElement("span");
			probe.style.color = c;
			document.body.append(probe);
			const value = getComputedStyle(probe).color;
			probe.remove();
			return value;
		}, css);

	/** A dot's fill and a string's stroke, in the chart's first diagram. */
	const drawn = (page: Page) =>
		inChart(page, (root) => ({
			dot: getComputedStyle(root.querySelector(".bm-dg-dot, .bm-dg-barre") as Element).fill,
			string: getComputedStyle(root.querySelector(".bm-dg-grid") as Element).stroke,
		}));

	for (const [scheme, ink, rule] of [
		["light", "rgb(29, 29, 31)", "rgb(74, 74, 74)"],
		["dark", "rgb(236, 232, 224)", "rgb(143, 137, 127)"],
	] as const)
		test(`in ${scheme}, a dot is the ink colour and a string the rule colour`, async ({ page }) => {
			await page.emulateMedia({ colorScheme: scheme });
			await page.goto(`/chart?chart=peaceful&diagrams=guitar&theme=${scheme}`);
			expect(await drawn(page)).toEqual({ dot: ink, string: rule });
		});

	test("printing, the strip uses the light palette", async ({ page }) => {
		await page.emulateMedia({ colorScheme: "dark", media: "print" });
		await page.goto("/chart?chart=peaceful&diagrams=guitar");
		expect(await drawn(page)).toEqual({ dot: "rgb(29, 29, 31)", string: "rgb(74, 74, 74)" });
	});

	test("in forced colours, dots and strings take the system text colour", async ({ page }) => {
		await page.emulateMedia({ forcedColors: "active" });
		await page.goto("/chart?chart=peaceful&diagrams=guitar");
		const text = await computed(page, "CanvasText");
		expect(await drawn(page)).toEqual({ dot: text, string: text });
	});

	for (const [name, width, css] of [
		["400% zoom", 320, ""],
		["large text on a phone", 360, "barmark-chart{--barmark-size:2.5rem}"],
	] as const)
		test(`on ${name} the strip wraps in rows without scrolling sideways`, async ({ page }) => {
			await page.setViewportSize({ width, height: 800 });
			await page.goto(
				`/chart?chart=peaceful&diagrams=guitar&css=${encodeURIComponent(`body{margin:0}barmark-chart{margin:0}${css}`)}`,
			);
			await page.evaluate(() => document.fonts.ready);
			const { scroll, client } = await page.evaluate(() => ({
				scroll: document.documentElement.scrollWidth,
				client: document.documentElement.clientWidth,
			}));
			expect(scroll).toBeLessThanOrEqual(client);
			const tops = await inChart(page, (root) => [
				...new Set(
					[...root.querySelectorAll(".bm-diagram")].map((d) => d.getBoundingClientRect().top),
				),
			]);
			expect(tops.length).toBeGreaterThan(1);
		});

	test("the element draws the strip when chord-diagrams is set, and removes it with the attribute", async ({
		page,
	}) => {
		await page.goto("/element");
		const strip = page.locator("#diagrams .bm-diagrams");
		await expect(page.locator("#diagrams .bm-heading")).toHaveText("Verse");
		await expect(strip).toHaveCount(0);
		await page.evaluate(() =>
			document.querySelector("#diagrams")?.setAttribute("chord-diagrams", "guitar"),
		);
		await expect(strip).toHaveCount(1);
		await expect(page.locator("#diagrams .bm-diagram")).toHaveCount(3);
		await page.evaluate(() =>
			document.querySelector("#diagrams")?.removeAttribute("chord-diagrams"),
		);
		await expect(strip).toHaveCount(0);
	});

	test("diagram-hand moves the muted string to the right half", async ({ page }) => {
		await page.goto("/element");
		await page.evaluate(() =>
			document.querySelector("#diagrams")?.setAttribute("chord-diagrams", "guitar"),
		);
		// Am is x02210: its muted string is the low one, a cross.
		const cross = () =>
			page.locator("#diagrams").evaluate((el) => {
				const svg = el.shadowRoot?.querySelectorAll(".bm-diagram-svg")[1] as SVGSVGElement;
				const box = (svg.querySelector("path.bm-dg-mark") as SVGGraphicsElement).getBBox();
				const view = svg.viewBox.baseVal;
				return box.x + box.width / 2 - (view.x + view.width / 2);
			});
		await page.waitForFunction(() =>
			document.querySelector("#diagrams")?.shadowRoot?.querySelector(".bm-diagram-svg"),
		);
		expect(await cross()).toBeLessThan(0);
		await page.evaluate(() =>
			document.querySelector("#diagrams")?.setAttribute("diagram-hand", "left"),
		);
		await expect.poll(cross).toBeGreaterThan(0);
	});

	test("a server-rendered chart with no source ignores chord-diagrams, like numerals", async ({
		page,
	}) => {
		const errors: Error[] = [];
		page.on("pageerror", (e) => errors.push(e));
		await page.goto("/element");
		await expect(page.locator("#server .bm-heading")).toHaveText("Verse");
		await page.evaluate(() => {
			const el = document.querySelector("#server") as HTMLElement & {
				chordDiagrams: string | null;
				numerals: string | null;
			};
			el.numerals = "nashville";
			el.chordDiagrams = "guitar";
		});
		// The theme is restyled in the same pass, so once it shows, the diagrams were left alone.
		await page.evaluate(() => {
			(document.querySelector("#server") as HTMLElement & { theme: string }).theme = "dark";
		});
		await expect(page.locator("#server .bm-chart")).toHaveAttribute("data-theme", "dark");
		await expect(page.locator("#server .bm-diagrams")).toHaveCount(0);
		await expect(page.locator("#server .bm-heading")).toHaveText("Verse");
		expect(errors).toEqual([]);
	});

	test("the properties reflect their attributes, and read them back", async ({ page }) => {
		await page.goto("/element");
		const el = (p: Page) => p.locator("#diagrams");
		await expect(page.locator("#diagrams .bm-heading")).toHaveText("Verse");
		await el(page).evaluate((e) => {
			const chart = e as HTMLElement & { chordDiagrams: string | null; diagramHand: string };
			chart.chordDiagrams = "guitar";
			chart.diagramHand = "left";
		});
		await expect(el(page)).toHaveAttribute("chord-diagrams", "guitar");
		await expect(el(page)).toHaveAttribute("diagram-hand", "left");
		await expect(page.locator("#diagrams .bm-diagrams")).toHaveCount(1);
		await el(page).evaluate((e) => {
			(e as HTMLElement & { diagramHand: string }).diagramHand = "right";
		});
		await expect(el(page)).not.toHaveAttribute("diagram-hand");
		await el(page).evaluate((e) => {
			(e as HTMLElement & { chordDiagrams: string | null }).chordDiagrams = null;
		});
		await expect(el(page)).not.toHaveAttribute("chord-diagrams");
		await expect(page.locator("#diagrams .bm-diagrams")).toHaveCount(0);
		const read = await el(page).evaluate((e) => {
			const chart = e as HTMLElement & { chordDiagrams: string | null; diagramHand: string };
			const out = [chart.chordDiagrams, chart.diagramHand];
			chart.setAttribute("chord-diagrams", "guitar");
			chart.setAttribute("diagram-hand", "left");
			out.push(chart.chordDiagrams, chart.diagramHand);
			chart.setAttribute("chord-diagrams", "banjo");
			chart.setAttribute("diagram-hand", "up");
			out.push(chart.chordDiagrams, chart.diagramHand);
			return out;
		});
		expect(read).toEqual([null, "right", "guitar", "left", null, "right"]);
	});

	test("a fret number at the twelfth fret lies inside its drawing, left of the barre and the strings", async ({
		page,
	}) => {
		await page.goto("/chart?chart=high&diagrams=guitar");
		const found = await inChart(page, (root) => {
			const svg = root.querySelector(".bm-dg-fr") as SVGSVGElement;
			const label = (svg.querySelector(".bm-dg-fret") as SVGTextElement).getBBox();
			const view = svg.viewBox.baseVal;
			const grid = (svg.querySelector(".bm-dg-grid") as SVGGraphicsElement).getBBox();
			const barre = svg.querySelector(".bm-dg-barre") as SVGGraphicsElement | null;
			const bar = barre?.getBBox();
			return {
				text: svg.querySelector(".bm-dg-fret")?.textContent,
				hasBarre: barre !== null,
				inside:
					label.x >= view.x &&
					label.y >= view.y &&
					label.x + label.width <= view.x + view.width &&
					label.y + label.height <= view.y + view.height,
				clearOfStrings: label.x + label.width < grid.x,
				clearOfBarre: bar !== undefined && label.x + label.width < bar.x,
			};
		});
		expect(found).toEqual({
			text: "12fr",
			hasBarre: true,
			inside: true,
			clearOfStrings: true,
			clearOfBarre: true,
		});
	});
});

/**
 * Each numbered gutter: whether its text is on one line, and how far it
 * stops short of the row's first cell (negative where they overlap).
 */
const gutterFit = (root: Document | ShadowRoot) =>
	[...root.querySelectorAll(".bm-bar-number")]
		.filter((g) => g.lastChild?.nodeType === Node.TEXT_NODE && g.lastChild.textContent)
		.map((g) => {
			const range = document.createRange();
			range.selectNodeContents(g.lastChild as Text);
			const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
			const text = range.getBoundingClientRect();
			const cell = (g.nextElementSibling as Element).getBoundingClientRect();
			const sameLine = cell.top < text.bottom && cell.bottom > text.top;
			return {
				label: g.lastChild?.textContent ?? "",
				lines,
				// A first bar wrapped below its numbers is no fit.
				gap: sameLine ? cell.left - text.right : Number.NEGATIVE_INFINITY,
				clipped: g.scrollWidth > g.clientWidth + 0.5,
			};
		});

test.describe("played bar numbers", () => {
	const LABELS = ["1", "~3 … ~87", "~9 … ~93", "~99 · ~101 · ~103"];

	for (const width of [375, 1000]) {
		test(`the gutter fits the longest label on one line, clear of the first bar (${width}px)`, async ({
			page,
		}) => {
			await page.setViewportSize({ width, height: 900 });
			// A phone's page, 16px each side: the chart is 343px wide at 375. With the
			// test page's 2em margins (247px) a three-pass label and a bar no longer fit
			// on one line, and the bar wraps below the numbers.
			const phone = encodeURIComponent("body{margin:16px}barmark-chart{margin:0}");
			for (const path of [
				"/chart?chart=played&numbers=played",
				"/chart?chart=played&numbers=played&columns=row",
				"/chart?chart=playedParts&numbers=played",
			]) {
				await page.goto(`${path}&css=${phone}`);
				await page.evaluate(() => document.fonts.ready);
				const fit = await inChart(page, gutterFit);
				if (!path.includes("Parts")) expect(fit.map((f) => f.label)).toEqual(LABELS);
				else expect(fit.length).toBe(4);
				for (const f of fit) {
					expect(f.lines, `${path} ${f.label}`).toBe(1);
					expect(f.gap, `${path} ${f.label}`).toBeGreaterThan(0);
					expect(f.clipped, `${path} ${f.label}`).toBe(false);
				}
			}
		});

		test(`in the light DOM and in the element, too (${width}px)`, async ({ page }) => {
			await page.setViewportSize({ width, height: 900 });
			await page.goto("/light?chart=played&numbers=played");
			await page.evaluate(() => document.fonts.ready);
			const light = await page.evaluate(
				`(${gutterFit.toString()})(document.querySelector("#light"))`,
			);
			await page.goto("/element");
			await expect(page.locator("#played .bm-title")).toHaveText("Played");
			await page.evaluate(() => document.fonts.ready);
			const element = await inChart(page, gutterFit, "#played");
			for (const fit of [light, element] as Awaited<ReturnType<typeof gutterFit>>[]) {
				expect(fit.map((f) => f.label)).toEqual(LABELS);
				for (const f of fit) {
					expect(f.lines).toBe(1);
					expect(f.gap).toBeGreaterThan(0);
				}
			}
		});
	}

	/**
	 * The left edges of the headings, text lines and directives, and where
	 * each row's first bar starts: its margin edge, the gutter's end. A
	 * wrapped row pulls its bars left by their border (.075em, 1.2px at
	 * 16px) so neighbours share one line, and the lines sit at the gutter's
	 * end in written mode, so that is the edge they are held to.
	 */
	const indents = (root: Document | ShadowRoot) => {
		const left = (e: Element) => e.getBoundingClientRect().left;
		const start = (bar: Element) => left(bar) - Number.parseFloat(getComputedStyle(bar).marginLeft);
		return {
			lines: [...root.querySelectorAll(".bm-heading, .bm-text, .bm-directive")].map(left),
			bars: [...root.querySelectorAll(".bm-row")].map((r) =>
				start(r.querySelector(".bm-bar") as Element),
			),
		};
	};
	const lineUp = (m: { lines: number[]; bars: number[] }, what: string) => {
		expect(m.lines.length, what).toBe(5);
		for (const x of [...m.lines, ...m.bars])
			expect(Math.abs(x - (m.bars[0] ?? 0)), what).toBeLessThanOrEqual(1);
	};

	for (const width of [375, 1000])
		test(`headings, text lines and directives start at the first bar line, written and played (${width}px)`, async ({
			page,
		}) => {
			await page.setViewportSize({ width, height: 900 });
			// A phone's page: a 16px side gutter, so the chart is 343px wide at 375.
			const phone = encodeURIComponent("body{margin:16px}barmark-chart{margin:0}");
			for (const numbers of ["", "played"]) {
				await page.goto(`/chart?chart=played&numbers=${numbers}&css=${phone}`);
				await page.evaluate(() => document.fonts.ready);
				lineUp(await inChart(page, indents), `renderChart ${numbers || "written"}`);
			}
			await page.goto("/element");
			await expect(page.locator("#played .bm-title")).toHaveText("Played");
			await page.evaluate(() => document.fonts.ready);
			lineUp(await inChart(page, indents, "#played"), "element played");
			await page.evaluate(() => {
				(document.querySelector("#played") as HTMLElement & { barNumbers: unknown }).barNumbers =
					true;
			});
			await expect(page.locator("#played .bm-chart")).not.toHaveAttribute("data-bar-numbers");
			lineUp(await inChart(page, indents, "#played"), "element written");
		});

	test("every section fits its chart or wraps, at each width a phone or a tablet has", async ({
		page,
	}) => {
		const page16 = encodeURIComponent("body{margin:16px}barmark-chart{margin:0}");
		for (const chart of ["wrapVamp", "wrapPlain", "wrapParts"])
			for (const numbers of ["", "played"])
				for (let width = 400; width <= 700; width += 30) {
					await page.setViewportSize({ width, height: 900 });
					await page.goto(`/chart?chart=${chart}&numbers=${numbers}&css=${page16}`);
					await page.evaluate(() => document.fonts.ready);
					const m = await inChart(page, (root) => {
						const box = (root.querySelector(".bm-chart") as Element).getBoundingClientRect();
						const right = Math.max(
							...[...root.querySelectorAll(".bm-bar")].map((b) => b.getBoundingClientRect().right),
						);
						return { past: right - box.right };
					});
					const scroll = await page.evaluate(
						() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
					);
					const what = `${chart} ${numbers || "written"} at ${width}px`;
					expect(m.past, what).toBeLessThanOrEqual(0.5);
					expect(scroll, what).toBe(0);
				}
	});

	test("sections and rows start their bars together", async ({ page }) => {
		await page.setViewportSize({ width: 1000, height: 900 });
		await page.goto("/chart?chart=played&numbers=played");
		const lefts = await inChart(page, (root) =>
			[...root.querySelectorAll(".bm-bar-number")].map((g) =>
				Math.round((g.nextElementSibling as Element).getBoundingClientRect().left),
			),
		);
		expect(new Set(lefts).size).toBe(1);
	});

	test("the element's property: played, written, off", async ({ page }) => {
		await page.goto("/element");
		await expect(page.locator("#played .bm-chart")).toHaveAttribute("data-bar-numbers", "played");
		const read = await page.evaluate(() => {
			const el = document.querySelector("#played") as HTMLElement & { barNumbers: unknown };
			const seen = [el.barNumbers];
			el.barNumbers = true;
			seen.push(el.barNumbers, el.getAttribute("bar-numbers"));
			el.barNumbers = false;
			seen.push(el.barNumbers, el.getAttribute("bar-numbers"));
			el.barNumbers = "played";
			seen.push(el.barNumbers, el.getAttribute("bar-numbers"));
			el.barNumbers = "off";
			seen.push(el.barNumbers, el.getAttribute("bar-numbers"));
			// An untyped falsy value hides them, as false does.
			for (const value of [0, "", null]) {
				el.barNumbers = "played";
				el.barNumbers = value;
				seen.push(el.barNumbers, el.getAttribute("bar-numbers"));
			}
			return seen;
		});
		expect(read).toEqual([
			"played",
			true,
			null,
			false,
			"off",
			"played",
			"played",
			false,
			"off",
			false,
			"off",
			false,
			"off",
			false,
			"off",
		]);
		// The second row tells the modes apart: written 3, played after the vamp.
		const second = page.locator("#played .bm-bar-number").nth(1);
		await page.evaluate(() => {
			(document.querySelector("#played") as HTMLElement & { barNumbers: unknown }).barNumbers =
				true;
		});
		await expect(second).toHaveText("3");
		await page.evaluate(() => {
			(document.querySelector("#played") as HTMLElement & { barNumbers: unknown }).barNumbers =
				"played";
		});
		await expect(second).toHaveText("~3 … ~87");
	});

	test("a server-rendered chart keeps the numbers it was drawn with when they are hidden and shown", async ({
		page,
	}) => {
		await page.goto("/element");
		const chart = page.locator("#serverPlayed .bm-chart");
		await expect(chart).toHaveAttribute("data-bar-numbers", "played");
		await page.evaluate(() => {
			(
				document.querySelector("#serverPlayed") as HTMLElement & { barNumbers: unknown }
			).barNumbers = false;
		});
		await expect(chart).toHaveAttribute("data-bar-numbers", "off");
		await page.evaluate(() => {
			(
				document.querySelector("#serverPlayed") as HTMLElement & { barNumbers: unknown }
			).barNumbers = true;
		});
		await expect(chart).toHaveAttribute("data-bar-numbers", "played");
		await expect(page.locator("#serverPlayed .bm-bar-number")).toHaveText("1 · 3");
	});
});

test.describe("chord notes", () => {
	const URL = "/chart?chart=notes&notes";
	/** The chart's bars, in order (not the cells between bars). */
	const bars = (page: Page) => page.locator(".bm-grid .bm-bar");
	const box = (page: Page, i: number) => bars(page).nth(i).locator(".bm-bar-notes");
	const rect = async (l: ReturnType<Page["locator"]>) => {
		const b = await l.boundingBox();
		if (!b) throw new Error("not shown");
		return b;
	};
	/** Every bar's box, rounded to the pixel. */
	const barBoxes = (page: Page) =>
		inChart(page, (root) =>
			[...root.querySelectorAll(".bm-bar")].map((b) => {
				const r = b.getBoundingClientRect();
				return [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10);
			}),
		);

	test("pointing at a chord shows its notes under it; they stay while the pointer is on them, and go when it leaves", async ({
		page,
	}) => {
		await page.goto(URL);
		const noted = page.locator(".bm-noted").first();
		const label = noted.locator(".bm-cn");
		await expect(label).toBeHidden();
		await noted.locator(".bm-chord").hover();
		await expect(label).toBeVisible();
		await expect(label).toHaveText("C E G B♭");
		const chord = await rect(noted.locator(".bm-chord"));
		const shown = await rect(label);
		// Under the chord, never on it.
		expect(shown.y).toBeGreaterThanOrEqual(chord.y + chord.height - 0.5);
		// The pointer moves down onto the notes, crossing no gap.
		await page.mouse.move(shown.x + 4, shown.y + shown.height / 2, { steps: 12 });
		await expect(label).toBeVisible();
		await page.mouse.move(2, 2);
		await expect(label).toBeHidden();
	});

	test("Tab reaches each bar with a chord symbol and shows all its chords' notes; Tab onward hides them; a bar of holds, N.C. and a note set is skipped", async ({
		page,
	}) => {
		await page.goto(URL);
		await page.keyboard.press("Tab");
		await expect(bars(page).nth(0)).toBeFocused();
		await expect(box(page, 0)).toBeVisible();
		await expect(box(page, 0).locator(".bm-cn")).toHaveText(["C E G B♭", "F A C", "G B D"]);
		await page.keyboard.press("Tab");
		await expect(bars(page).nth(2)).toBeFocused();
		await expect(box(page, 0)).toBeHidden();
		await expect(box(page, 2)).toBeVisible();
		await expect(bars(page).nth(1)).not.toHaveAttribute("tabindex");
	});

	test("labels shown together do not overlap each other or the chords, and the grid does not move", async ({
		page,
	}) => {
		await page.goto(URL);
		await page.evaluate(() => document.fonts.ready);
		const before = await barBoxes(page);
		await bars(page).nth(0).focus();
		const items = box(page, 0).locator(".bm-bar-note");
		const shown = await Promise.all([0, 1, 2].map((i) => rect(items.nth(i))));
		for (const [i, a] of shown.entries())
			for (const b of shown.slice(i + 1))
				expect(
					a.x + a.width <= b.x + 0.5 ||
						b.x + b.width <= a.x + 0.5 ||
						a.y + a.height <= b.y + 0.5 ||
						b.y + b.height <= a.y + 0.5,
				).toBe(true);
		// The box opens under the bar.
		const whole = await rect(box(page, 0));
		const bar = await rect(bars(page).nth(0));
		expect(whole.y).toBeGreaterThanOrEqual(bar.y + bar.height - 0.5);
		expect(await barBoxes(page)).toEqual(before);
		await page.locator(".bm-noted").nth(3).hover();
		expect(await barBoxes(page)).toEqual(before);
		// And the option changes no bar's place at all.
		await page.goto("/chart?chart=notes");
		await page.evaluate(() => document.fonts.ready);
		expect(await barBoxes(page)).toEqual(before);
	});

	test("on a 360px phone every label stays on the screen, at either end of a row", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 360, height: 740 });
		await page.goto(URL);
		await page.evaluate(() => document.fonts.ready);
		const inside = (r: { x: number; width: number }) => {
			expect(r.x).toBeGreaterThanOrEqual(0);
			expect(r.x + r.width).toBeLessThanOrEqual(360);
		};
		for (const i of [0, 2, 3, 4, 7]) {
			await bars(page).nth(i).focus();
			const shown = await rect(box(page, i));
			inside(shown);
			// Each chord's notes wrap inside the box, never past it.
			for (const item of await box(page, i).locator(".bm-bar-note").all()) {
				const r = await rect(item);
				expect(r.x + r.width).toBeLessThanOrEqual(shown.x + shown.width + 0.5);
			}
		}
		await page.locator("h2").first().click();
		const noted = page.locator(".bm-noted");
		for (let i = 0; i < (await noted.count()); i++) {
			// Away first: the label just shown may lie over the next chord, as it would for a reader.
			await page.mouse.move(1, 1);
			await noted.nth(i).locator(".bm-chord").hover();
			inside(await rect(noted.nth(i).locator(".bm-cn")));
		}
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
			360,
		);
	});

	test("inside a chart that scrolls sideways, a focused bar's notes stay within the chart's box", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 360, height: 740 });
		// A system wraps whole now, so wideParts scrolls only where the wrap's rules are not supported: drawn
		// without them (`unwrapped`), as such a browser draws it.
		await page.goto("/chart?chart=wideParts&notes&unwrapped");
		await page.evaluate(() => document.fonts.ready);
		const chart = await rect(page.locator(".bm-chart"));
		expect(await chartScrolls(page)).toBe(true);
		for (const i of [0, 3, 4, 7]) {
			const bar = bars(page).nth(i);
			await bar.focus();
			// Scrolled fully into the chart's view, as a reader would, the bar's notes are all in view too.
			await bar.evaluate((b) => b.scrollIntoView({ block: "nearest", inline: "nearest" }));
			const shown = await rect(box(page, i));
			const at = await rect(bar);
			expect(shown.y).toBeGreaterThanOrEqual(chart.y);
			expect(shown.x).toBeGreaterThanOrEqual(Math.max(chart.x, at.x) - 0.5);
			expect(shown.x + shown.width).toBeLessThanOrEqual(
				Math.min(chart.x + chart.width, at.x + at.width) + 0.5,
			);
		}
	});

	test("the notes' text meets 4.5:1 on its label, light and dark", async ({ page }) => {
		const ratio = (fg: string, bg: string) => {
			const lum = (c: string) => {
				const [r, g, b] = (c.match(/[\d.]+/g) ?? []).slice(0, 3).map((v) => {
					const s = Number(v) / 255;
					return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
				});
				return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
			};
			const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
			return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
		};
		for (const theme of ["light", "dark"]) {
			await page.goto(`${URL}&theme=${theme}`);
			await bars(page).nth(0).focus();
			const [fg, bg] = await box(page, 0).evaluate((b) => [
				getComputedStyle(b.querySelector(".bm-cn") as Element).color,
				getComputedStyle(b).backgroundColor,
			]);
			expect(ratio(fg ?? "", bg ?? "")).toBeGreaterThanOrEqual(4.5);
			const label = page.locator(".bm-noted").first();
			await label.locator(".bm-chord").hover();
			const [lfg, lbg] = await label
				.locator(".bm-cn")
				.evaluate((l) => [getComputedStyle(l).color, getComputedStyle(l).backgroundColor]);
			expect(ratio(lfg ?? "", lbg ?? "")).toBeGreaterThanOrEqual(4.5);
		}
	});

	test("a printed chart shows no notes, even for a focused bar", async ({ page }) => {
		await page.goto(URL);
		await bars(page).nth(0).focus();
		await expect(box(page, 0)).toBeVisible();
		await page.emulateMedia({ media: "print" });
		await expect(box(page, 0)).toBeHidden();
	});

	/** Focus the first bar, see its notes, press Escape: the notes go and the bar keeps focus. */
	const escapeKeepsFocus = async (page: Page, barAt: string, notesAt: string) => {
		const bar = page.locator(barAt).first();
		await bar.focus();
		const shown = page.locator(notesAt).first();
		await expect(shown).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(shown).toBeHidden();
		await expect(bar).toBeFocused();
	};

	test("the element: Escape hides the notes and focus stays on the bar", async ({ page }) => {
		await page.goto("/element");
		await escapeKeepsFocus(page, "#notes .bm-bar", "#notes .bm-bar-notes");
		// Hovered notes go too, and come back on the next chord pointed at.
		const chords = page.locator("#notes .bm-noted");
		await chords.nth(1).locator(".bm-chord").hover();
		await expect(chords.nth(1).locator(".bm-cn")).toBeHidden(); // the bar still has focus: its box speaks for it
		await page
			.locator("#notes")
			.evaluate((el) =>
				((el as HTMLElement).shadowRoot?.activeElement as HTMLElement | null)?.blur(),
			);
		await chords.nth(0).locator(".bm-chord").hover();
		await expect(chords.nth(0).locator(".bm-cn")).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(chords.nth(0).locator(".bm-cn")).toBeHidden();
	});

	/**
	 * Focuses bar `i`, scrolls its box into view as a reader would (the page,
	 * or the chart that scrolls), and returns the box and the area it must be
	 * inside: the viewport, and the chart's box when the chart scrolls.
	 */
	async function reach(page: Page, i: number) {
		await bars(page).nth(i).focus();
		await box(page, i).scrollIntoViewIfNeeded();
		const shown = await rect(box(page, i));
		const view = page.viewportSize() ?? { width: 0, height: 0 };
		return { shown, view };
	}
	const inView = (
		r: { x: number; y: number; width: number; height: number },
		v: { width: number; height: number },
	) => {
		expect(r.x).toBeGreaterThanOrEqual(-0.5);
		expect(r.y).toBeGreaterThanOrEqual(-0.5);
		expect(r.x + r.width).toBeLessThanOrEqual(v.width + 0.5);
		expect(r.y + r.height).toBeLessThanOrEqual(v.height + 0.5);
	};
	const AT_TOP = `css=${encodeURIComponent("body{margin:0}barmark-chart{margin:0}")}`;
	/** A chart with its notes on, at the page's very top, 360px wide, its fonts loaded. */
	const atTop = async (page: Page, chart: string, more = "") => {
		await page.setViewportSize({ width: 360, height: 640 });
		await page.goto(`/chart?chart=${chart}&notes${more}&${AT_TOP}`);
		await page.evaluate(() => document.fonts.ready);
	};

	test("a first-row bar with no title above: its box can be seen whole, at 360px with the chart at the page's top", async ({
		page,
	}) => {
		await atTop(page, "topBusy");
		const { shown, view } = await reach(page, 0);
		inView(shown, view);
	});

	test("a last-row bar and a narrow bar: their boxes can be scrolled into view whole", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 360, height: 400 });
		await page.goto(`/chart?chart=notes&notes&${AT_TOP}`);
		await page.evaluate(() => document.fonts.ready);
		const last = (await bars(page).count()) - 1;
		const lastRow = await reach(page, last);
		inView(lastRow.shown, lastRow.view);
		await page.goto(`/chart?chart=narrow&notes&${AT_TOP}`);
		await page.evaluate(() => document.fonts.ready);
		const narrow = await reach(page, 0);
		inView(narrow.shown, narrow.view);
	});

	test("in a chart that scrolls (a system, 360px), every box can be scrolled into view inside the chart, and no bar moves", async ({
		page,
	}) => {
		// Drawn without the wrap's rules (`unwrapped`), as a browser without them draws it: it scrolls.
		await atTop(page, "wideParts", "&unwrapped");
		const relative = () =>
			inChart(page, (root) => {
				const all = [...root.querySelectorAll(".bm-bar")].map((b) => b.getBoundingClientRect());
				const first = all[0] as DOMRect;
				return all.map((r) => [r.x - first.x, r.y - first.y, r.width, r.height].map(Math.round));
			});
		const before = await relative();
		const count = await bars(page).count();
		for (let i = 0; i < count; i++) {
			const { shown, view } = await reach(page, i);
			inView(shown, view);
			const chart = await rect(page.locator(".bm-chart"));
			expect(shown.y).toBeGreaterThanOrEqual(chart.y - 0.5);
			// Scrolled to whole pixels: within one.
			expect(shown.y + shown.height).toBeLessThanOrEqual(chart.y + chart.height + 1);
			expect(await relative()).toEqual(before);
		}
	});

	test("an item in the box breaks only when it alone is wider than the box", async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 640 });
		await page.goto("/chart?chart=wideParts&notes");
		await page.evaluate(() => document.fonts.ready);
		for (const i of [0, 1, 2, 3, 4, 5, 6, 7]) {
			await bars(page).nth(i).focus();
			const broken = await box(page, i).evaluate(
				(b) =>
					[...b.querySelectorAll(".bm-bar-note")].filter((item) => {
						const one = item.getBoundingClientRect();
						const probe = item.cloneNode(true) as HTMLElement;
						probe.style.cssText =
							"position:absolute;width:max-content;max-width:none;visibility:hidden";
						b.append(probe);
						const natural = probe.getBoundingClientRect();
						probe.remove();
						const room = b.clientWidth - Number.parseFloat(getComputedStyle(b).paddingLeft) * 2;
						return one.height > natural.height + 1 && natural.width <= room;
					}).length,
			);
			expect(broken).toBe(0);
		}
	});

	test("a keyboard-focused bar shows a focus ring; data-quiet hides the notes", async ({
		page,
	}) => {
		await page.goto(URL);
		await page.keyboard.press("Tab");
		const ring = await bars(page)
			.nth(0)
			.evaluate((b) => getComputedStyle(b).outlineStyle);
		expect(ring).not.toBe("none");
		await expect(box(page, 0)).toBeVisible();
		await inChart(page, (root) => root.querySelector(".bm-chart")?.setAttribute("data-quiet", ""));
		await expect(box(page, 0)).toBeHidden();
	});

	test("the element: Escape hides a focused bar's notes inside another shadow root, focus staying", async ({
		page,
	}) => {
		await page.goto("/element");
		await escapeKeepsFocus(page, "#nested .bm-grid .bm-bar", "#nested .bm-bar-notes");
	});

	test("the element: pointed at, Escape, gone in one jump and back: the chord's notes show again", async ({
		page,
	}) => {
		await page.goto("/element");
		const chord = page.locator("#notes .bm-noted").first();
		await chord.locator(".bm-chord").hover();
		await expect(chord.locator(".bm-cn")).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(chord.locator(".bm-cn")).toBeHidden();
		const at = await rect(chord.locator(".bm-chord"));
		await page.mouse.move(1, 1);
		await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
		await expect(chord.locator(".bm-cn")).toBeVisible();
	});

	test("the element: a new theme keeps focus on the bar that had it", async ({ page }) => {
		await page.goto("/element");
		const bar = page.locator("#notes .bm-grid .bm-bar").first();
		await bar.focus();
		await page.evaluate(() => document.querySelector("#notes")?.setAttribute("theme", "dark"));
		await expect(page.locator("#notes .bm-chart")).toHaveAttribute("data-theme", "dark");
		await expect(page.locator("#notes .bm-grid .bm-bar").first()).toBeFocused();
	});

	test("the element without chord-notes: pointer and Escape change nothing", async ({ page }) => {
		await page.goto("/element");
		const el = page.locator("#inline");
		await expect(el.locator(".bm-heading")).toHaveText("Verse");
		const markup = () => el.evaluate((e) => (e as HTMLElement).shadowRoot?.innerHTML);
		const before = await markup();
		await el.locator(".bm-chord").first().hover();
		await page.keyboard.press("Escape");
		await el.locator(".bm-bar").first().click();
		await page.keyboard.press("Escape");
		for (const key of ["ArrowRight", "ArrowDown", "Home", "End"]) await page.keyboard.press(key);
		expect(await markup()).toBe(before);
		expect(await el.locator(".bm-chart").evaluate((c) => c.hasAttribute("data-quiet"))).toBe(false);
	});

	test.describe("touch", () => {
		test.use({ hasTouch: true, viewport: { width: 360, height: 740 } });
		test("a tap on a bar shows its notes, a tap elsewhere hides them", async ({ page }) => {
			await page.goto(URL);
			await bars(page).nth(0).tap();
			await expect(bars(page).nth(0)).toBeFocused();
			await expect(box(page, 0)).toBeVisible();
			// Below the chart: the box over the bar may cover the title on a phone.
			await page.touchscreen.tap(180, 720);
			await expect(box(page, 0)).toBeHidden();
		});
	});
});

test.describe("forced colours: every sign the chart draws", () => {
	/** A fermata, a segno, a coda, repeat signs and guitar diagrams. */
	const SIGNS =
		"# Signs\n|: C | Segno | F :|\n| G | To Coda | Am | ... |\n| Coda | C | D.S. al Coda |";

	/** Each drawn SVG shape's paint, stroke or fill, wherever it is not "none"; and the system text colour. */
	const paints = (page: Page) =>
		inChart(page, (root) => {
			const probe = document.createElement("span");
			probe.style.color = "CanvasText";
			document.body.append(probe);
			const text = getComputedStyle(probe).color;
			probe.remove();
			const shapes = [
				...root.querySelectorAll(
					".bm-fermata-glyph *, .bm-sign *, .bm-diagram-svg :is(path,circle,line,rect)",
				),
			];
			const found = shapes.flatMap((s) => {
				const cs = getComputedStyle(s);
				const owner = (s.closest("svg") as Element).getAttribute("class") ?? "";
				// An open path with no fill of its own (the segno's slash, the coda's cross)
				// fills no area: its initial black fill is never seen.
				const open =
					s.localName === "path" &&
					!s.hasAttribute("fill") &&
					!/z/i.test(s.getAttribute("d") ?? "");
				return [cs.stroke, open ? "none" : cs.fill]
					.filter((p) => p !== "none")
					.map((paint) => ({ owner: owner.split(" ")[0], paint }));
			});
			return { text, found };
		});

	for (const colorScheme of ["light", "dark"] as const)
		for (const theme of ["light", "dark"] as const)
			test(`${colorScheme} palette, ${theme} chart: each sign is drawn in the system text colour`, async ({
				page,
			}) => {
				await page.emulateMedia({ forcedColors: "active", colorScheme });
				await page.goto(`/chart?diagrams=guitar&theme=${theme}&text=${encodeURIComponent(SIGNS)}`);
				const { text, found } = await paints(page);
				const owners = new Set(found.map((f) => f.owner));
				expect([...owners].sort()).toEqual(["bm-diagram-svg", "bm-fermata-glyph", "bm-sign"]);
				expect(found.filter((f) => f.paint !== text)).toEqual([]);
			});
});

test.describe("chord notes: Escape dismisses one bar, not the rest", () => {
	/** The element page's chord-notes chart, given three bars with chords. */
	async function threeBars(page: Page) {
		await page.goto("/element");
		await page.locator("#notes").evaluate((el) => {
			(el as HTMLElement & { text: string }).text = "| C | F | G |";
		});
		const bars = page.locator("#notes .bm-bar[tabindex]");
		await expect(bars).toHaveCount(3);
		return bars;
	}
	const notesOf = (bars: ReturnType<Page["locator"]>, i: number) =>
		bars.nth(i).locator(".bm-bar-notes");

	test("by keyboard: Escape hides this bar's notes, Right to the next shows its own", async ({
		page,
	}) => {
		const bars = await threeBars(page);
		await bars.nth(0).focus();
		await expect(notesOf(bars, 0)).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(notesOf(bars, 0)).toBeHidden();
		await expect(bars.nth(0)).toBeFocused();
		await page.keyboard.press("ArrowRight");
		await expect(bars.nth(1)).toBeFocused();
		await expect(notesOf(bars, 1)).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(notesOf(bars, 1)).toBeHidden();
		await page.keyboard.press("ArrowLeft");
		await expect(bars.nth(0)).toBeFocused();
		await expect(notesOf(bars, 0)).toBeVisible();
	});

	test("focus already in a bar when the notes are turned on: Escape still hides one bar only", async ({
		page,
	}) => {
		const source = await threeBars(page);
		await expect(source).toHaveCount(3);
		// A chart drawn elsewhere (a shadow root and no text), a bar focused, then `chord-notes` set:
		// the element starts listening with focus already inside its root.
		await page.evaluate(() => {
			const from = document.querySelector("#notes");
			const el = document.createElement("barmark-chart");
			el.id = "drawn";
			el.attachShadow({ mode: "open" }).innerHTML = from?.shadowRoot?.innerHTML ?? "";
			document.body.append(el);
			el.shadowRoot?.querySelector<HTMLElement>(".bm-bar[tabindex]")?.focus();
			el.setAttribute("chord-notes", "");
		});
		const bars = page.locator("#drawn .bm-bar[tabindex]");
		await expect(bars.nth(0)).toBeFocused();
		await expect(notesOf(bars, 0)).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(notesOf(bars, 0)).toBeHidden();
		await page.keyboard.press("ArrowRight");
		await expect(bars.nth(1)).toBeFocused();
		await expect(notesOf(bars, 1)).toBeVisible();
	});

	test("by touch: after Escape, a tap on another bar shows its notes", async ({ browser }) => {
		const context = await browser.newContext({ hasTouch: true });
		const page = await context.newPage();
		const bars = await threeBars(page);
		await bars.nth(0).tap();
		await expect(notesOf(bars, 0)).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(notesOf(bars, 0)).toBeHidden();
		await bars.nth(2).tap();
		await expect(bars.nth(2)).toBeFocused();
		await expect(notesOf(bars, 2)).toBeVisible();
		await context.close();
	});
});

test.describe("chord notes in the element: one tab stop, moved through with the arrow keys", () => {
	/** Two sections and a bar of N.C. between chords: eleven bars hold chords (the `%` copies its bar). */
	const SONG = "# Song\n## A\n| C | F | N.C. | G |\n| Am | % | D | E |\n## B\n| F | G | C | D |";
	const PARTS =
		"# Parts\npart: Gtr = Guitar\npart: Pno = Piano\n## A\nGtr | C | D | E | F |\nPno | Am | Bm | Cm | Dm |";

	/**
	 * A `<barmark-chart chord-notes>` with `text`, between a button before it and
	 * one after, at the top of the element page, in a box `width` px wide if given.
	 * Returns its noted bars, in order.
	 */
	async function chart(page: Page, text: string, width = 0) {
		await page.goto("/element");
		await page.evaluate(
			([text, width]) => {
				const box = document.createElement("div");
				if (width) box.style.width = `${width}px`;
				const button = (id: string) =>
					Object.assign(document.createElement("button"), { id, textContent: id });
				const el = document.createElement("barmark-chart") as HTMLElement & { text: string };
				el.id = "rove";
				el.setAttribute("chord-notes", "");
				el.text = String(text);
				box.append(button("before"), el, button("after"));
				document.body.prepend(box);
			},
			[text, width] as const,
		);
		const bars = page.locator("#rove .bm-bar[tabindex]");
		await expect(bars.first()).toBeAttached();
		await page.evaluate(() => document.fonts.ready);
		return bars;
	}
	/** The noted bars' tabindex values, in order. */
	const stops = (page: Page, host = "#rove") =>
		page
			.locator(host)
			.evaluate((h) =>
				[...(h.shadowRoot?.querySelectorAll(".bm-bar[tabindex]") ?? [])].map((b) =>
					b.getAttribute("tabindex"),
				),
			);
	/** The index among the noted bars of the one with focus, or -1. */
	const focusedAt = (page: Page, host = "#rove") =>
		page.locator(host).evaluate((h) => {
			const all = [...(h.shadowRoot?.querySelectorAll(".bm-bar[tabindex]") ?? [])];
			return all.indexOf(h.shadowRoot?.activeElement as Element);
		});
	/** Presses `key` and says whether the page's own keydown saw its default prevented. */
	const press = async (page: Page, key: string) => {
		await page.evaluate(() => {
			document.addEventListener(
				"keydown",
				(e) => {
					(window as { prevented?: boolean }).prevented = e.defaultPrevented;
				},
				{ once: true },
			);
		});
		await page.keyboard.press(key);
		return page.evaluate(() => (window as { prevented?: boolean }).prevented);
	};
	/** Presses each key in turn: each must move focus (its default prevented) to the noted bar given. */
	const moves = async (page: Page, steps: [string, number][]) => {
		for (const [key, to] of steps) {
			expect(await press(page, key), key).toBe(true);
			expect(await focusedAt(page), key).toBe(to);
		}
	};
	/** Each noted bar's box: left, top, right, bottom. */
	const boxes = (page: Page) =>
		page.locator("#rove").evaluate((h) =>
			[...(h.shadowRoot?.querySelectorAll(".bm-bar[tabindex]") ?? [])].map((b) => {
				const r = b.getBoundingClientRect();
				return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
			}),
		);

	test("Tab reaches the chart once, on its first noted bar, and the next Tab leaves it; Shift+Tab comes back to it", async ({
		page,
	}) => {
		const bars = await chart(page, SONG);
		expect(await bars.count()).toBe(11);
		expect(await stops(page)).toEqual(["0", ...Array(10).fill("-1")]);
		await page.locator("#before").focus();
		await page.keyboard.press("Tab");
		await expect(bars.nth(0)).toBeFocused();
		await expect(bars.nth(0).locator(".bm-bar-notes")).toBeVisible();
		await page.keyboard.press("Tab");
		await expect(page.locator("#after")).toBeFocused();
		await page.keyboard.press("Shift+Tab");
		await expect(bars.nth(0)).toBeFocused();
	});

	test("Right and Left move through the noted bars in order, across rows and sections; Home and End go to the ends", async ({
		page,
	}) => {
		const bars = await chart(page, SONG);
		await bars.nth(0).focus();
		const seen = [];
		for (let i = 1; i < 11; i++) {
			expect(await press(page, "ArrowRight")).toBe(true);
			seen.push(await focusedAt(page));
		}
		expect(seen).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
		// The bar moved to shows its notes, and is now the chart's one stop.
		await expect(bars.nth(10).locator(".bm-bar-notes")).toBeVisible();
		expect(await stops(page)).toEqual([...Array(10).fill("-1"), "0"]);
		await moves(page, [
			["ArrowLeft", 9],
			["Home", 0],
			["End", 10],
		]);
	});

	test("at the ends nothing moves and the page keeps the key", async ({ page }) => {
		const bars = await chart(page, SONG);
		await bars.nth(0).focus();
		for (const key of ["ArrowLeft", "ArrowUp", "Home"]) {
			expect(await press(page, key)).toBe(false);
			expect(await focusedAt(page)).toBe(0);
		}
		await bars.nth(10).focus();
		for (const key of ["ArrowRight", "ArrowDown", "End"]) {
			expect(await press(page, key)).toBe(false);
			expect(await focusedAt(page)).toBe(10);
		}
	});

	test("with Ctrl, Alt, Meta or Shift held, no arrow, Home or End is the chart's", async ({
		page,
	}) => {
		const bars = await chart(page, SONG);
		await bars.nth(4).focus();
		for (const modifier of ["Control", "Alt", "Meta", "Shift"])
			for (const key of ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"]) {
				expect(await press(page, `${modifier}+${key}`)).toBe(false);
				expect(await focusedAt(page)).toBe(4);
			}
	});

	test("Down and Up move to the nearest bar on the line below and above", async ({ page }) => {
		const bars = await chart(page, SONG);
		await bars.nth(2).focus();
		// Bar 3's N.C. holds no chord, so the third noted bar is bar 4 (G), over bar 8 (E).
		await moves(page, [["ArrowDown", 6]]);
		// Past the heading, to the next section's fourth bar (D).
		await moves(page, [
			["ArrowDown", 10],
			["ArrowUp", 6],
			["ArrowUp", 2],
		]);
	});

	test("in a row wrapped in a narrow box, Down goes to the wrapped line, under the bar", async ({
		page,
	}) => {
		const bars = await chart(page, "| C | F | G | Am | D | E | F | G |", 300);
		const at = await boxes(page);
		// Wrapped: the first line is shorter than the row.
		const first = at.filter((b) => Math.abs(b.top - (at[0]?.top ?? 0)) < 1).length;
		expect(first).toBeGreaterThan(1);
		expect(first).toBeLessThan(8);
		await bars.nth(1).focus();
		expect(await press(page, "ArrowDown")).toBe(true);
		const below = await focusedAt(page);
		// The next line's bar under bar 2: on the next line, nearest by centre.
		expect(below).toBe(first + 1);
		await moves(page, [["ArrowUp", 1]]);
		// Right from the end of the first line goes on to the wrapped line's first bar.
		await bars.nth(first - 1).focus();
		await moves(page, [["ArrowRight", first]]);
	});

	test("in a system, Down goes to the next part's bar under it, and Up back", async ({ page }) => {
		const bars = await chart(page, PARTS);
		expect(await bars.count()).toBe(8);
		await bars.nth(2).focus();
		await moves(page, [["ArrowDown", 6]]);
		expect(await press(page, "ArrowDown")).toBe(false);
		await moves(page, [["ArrowUp", 2]]);
		// Right from the guitar's last bar goes on to the piano's first, as the markup reads.
		await bars.nth(3).focus();
		await moves(page, [["ArrowRight", 4]]);
	});

	test("in a system wrapped in a narrow box, Down goes from the guitar to the piano under it, then to the guitar's next line", async ({
		page,
	}) => {
		const bars = await chart(page, PARTS, 330);
		const at = await boxes(page);
		// Wrapped two bars a line: the guitar's third bar is on a line below the piano's first.
		expect(at[2]?.top ?? 0).toBeGreaterThan(at[4]?.bottom ?? 0);
		await bars.nth(1).focus();
		await moves(page, [
			["ArrowDown", 5],
			["ArrowDown", 3],
			["ArrowUp", 5],
			["ArrowUp", 1],
		]);
	});

	test("a clicked bar becomes the stop: Shift+Tab out and Tab back returns to it", async ({
		page,
	}) => {
		const bars = await chart(page, SONG);
		await bars.nth(5).click();
		await expect(bars.nth(5)).toBeFocused();
		expect(await stops(page)).toEqual([...Array(5).fill("-1"), "0", ...Array(5).fill("-1")]);
		await page.keyboard.press("Shift+Tab");
		await expect(page.locator("#before")).toBeFocused();
		await page.keyboard.press("Tab");
		await expect(bars.nth(5)).toBeFocused();
	});

	test("a redraw keeps the focused bar and one stop; a redraw without focus keeps the stop", async ({
		page,
	}) => {
		const bars = await chart(page, SONG);
		await bars.nth(3).focus();
		await page.locator("#rove").evaluate((h) => h.setAttribute("theme", "dark"));
		await expect(page.locator("#rove .bm-chart")).toHaveAttribute("data-theme", "dark");
		await expect(bars.nth(3)).toBeFocused();
		expect(await stops(page)).toEqual([...Array(3).fill("-1"), "0", ...Array(7).fill("-1")]);
		await page.locator("#after").focus();
		await page.locator("#rove").evaluate((h) => h.setAttribute("bar-numbers", "off"));
		await expect(page.locator("#rove .bm-chart")).toHaveAttribute("data-bar-numbers", "off");
		expect(await stops(page)).toEqual([...Array(3).fill("-1"), "0", ...Array(7).fill("-1")]);
		await page.keyboard.press("Shift+Tab");
		await expect(bars.nth(3)).toBeFocused();
		// New text with fewer noted bars: the stop is the last there is.
		await page.locator("#rove").evaluate((h) => {
			(h as HTMLElement & { text: string }).text = "| C | D |";
		});
		await expect(bars).toHaveCount(2);
		expect(await stops(page)).toEqual(["-1", "0"]);
	});

	test("removing chord-notes takes the stops and the keys away; put back, they return", async ({
		page,
	}) => {
		const bars = await chart(page, SONG);
		await bars.nth(2).focus();
		await page.locator("#rove").evaluate((h) => h.removeAttribute("chord-notes"));
		await expect(bars).toHaveCount(0);
		await page.locator("#before").focus();
		await page.keyboard.press("Tab");
		await expect(page.locator("#after")).toBeFocused();
		await page.locator("#rove").evaluate((h) => h.setAttribute("chord-notes", ""));
		await expect(bars).toHaveCount(11);
		expect((await stops(page)).filter((s) => s === "0")).toHaveLength(1);
	});

	test("a chart drawn on the server is one stop once the element takes it over; without chord-notes every bar is a stop again and the keys do nothing", async ({
		page,
	}) => {
		await page.goto("/chart?chart=notes&notes&element");
		const host = "barmark-chart";
		await expect.poll(() => stops(page, host)).toEqual(["0", ...Array(6).fill("-1")]);
		const bars = page.locator(".bm-bar[tabindex]");
		await page.keyboard.press("Tab");
		await expect(bars.nth(0)).toBeFocused();
		await page.keyboard.press("ArrowRight");
		await expect(bars.nth(1)).toBeFocused();
		await page.keyboard.press("End");
		await expect(bars.nth(6)).toBeFocused();
		// No text of its own: the markup stays, and goes back to what the server drew.
		await page.locator(host).evaluate((h) => h.removeAttribute("chord-notes"));
		expect(await stops(page, host)).toEqual(Array(7).fill("0"));
		expect(await press(page, "Home")).toBe(false);
		expect(await focusedAt(page, host)).toBe(6);
		// Turned on again with no drawing and no focus in the chart: one stop at once, the last bar focused.
		await page
			.locator(host)
			.evaluate((h) => (h.shadowRoot?.activeElement as HTMLElement | null)?.blur());
		await page.locator(host).evaluate((h) => h.setAttribute("chord-notes", ""));
		expect(await stops(page, host)).toEqual([...Array(6).fill("-1"), "0"]);
	});

	for (const split of ["before", "mid"])
		test(`a chart drawn on the server and parsed after the element is defined (${split}) is one stop once the page is parsed`, async ({
			page,
		}) => {
			// The server sends the chart (all of it, or from its fourth bar) only once the element is defined.
			await page.goto(`/stream?split=${split}&id=${split}-${Date.now()}-${Math.random()}`);
			const host = "barmark-chart";
			expect(await stops(page, host)).toEqual(["0", ...Array(6).fill("-1")]);
			await page.locator("#after").focus();
			await page.keyboard.press("Shift+Tab");
			await expect(page.locator(".bm-bar[tabindex]").first()).toBeFocused();
		});

	test("taken out of the page and put back, or moved, the chart is still one stop and Right moves one bar", async ({
		page,
	}) => {
		const bars = await chart(page, SONG);
		await bars.nth(1).focus();
		await moves(page, [["ArrowRight", 2]]);
		await page.locator("#rove").evaluate((h) => {
			const parent = h.parentElement as HTMLElement;
			h.remove();
			parent.insertBefore(h, parent.lastElementChild);
		});
		expect(await stops(page)).toEqual(["-1", "-1", "0", ...Array(8).fill("-1")]);
		await bars.nth(2).focus();
		await moves(page, [["ArrowRight", 3]]);
		// Moved elsewhere in the document in one step (disconnected and connected again).
		await page.locator("#rove").evaluate((h) => document.body.append(h));
		expect(await stops(page)).toEqual([...Array(3).fill("-1"), "0", ...Array(7).fill("-1")]);
		await bars.nth(3).focus();
		await moves(page, [["ArrowRight", 4]]);
		await page.locator("#before").focus();
		await page.keyboard.press("Tab");
		await expect(page.locator("#after")).toBeFocused();
	});

	test("the static HTML from renderChart, with no element script, keeps every noted bar a stop", async ({
		page,
	}) => {
		await page.goto("/chart?chart=notes&notes");
		expect(await stops(page, "barmark-chart")).toEqual(Array(7).fill("0"));
		const bars = page.locator(".bm-bar[tabindex]");
		await page.keyboard.press("Tab");
		await expect(bars.nth(0)).toBeFocused();
		await page.keyboard.press("Tab");
		await expect(bars.nth(1)).toBeFocused();
		await page.keyboard.press("ArrowRight");
		await expect(bars.nth(1)).toBeFocused();
	});

	test("in Chromium's accessibility tree a focused bar is a group named by its sentence, described by its notes", async ({
		page,
	}) => {
		const bars = await chart(page, "| C7 F | Asus4 |");
		await bars.nth(0).focus();
		await page.keyboard.press("ArrowRight");
		const cdp = await page.context().newCDPSession(page);
		const { nodes } = await cdp.send("Accessibility.getFullAXTree");
		const focused = nodes.filter(
			(n) =>
				n.role?.value === "group" &&
				n.properties?.some((p) => p.name === "focused" && p.value.value === true),
		);
		expect(focused.map((n) => [n.role?.value, n.name?.value, n.description?.value])).toEqual([
			["group", "bar 2: A sus four", "A sus four: A, D, E"],
		]);
	});
});
