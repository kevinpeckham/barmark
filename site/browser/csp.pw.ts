/**
 * The Content-Security-Policy each page carries (vite.config.ts) blocks nothing the page uses:
 * every page loads, and the pages with a score engrave it, with no violation reported.
 */
import { expect, type Page, test } from "@playwright/test";
import { PACKAGES } from "../src/lib/start.ts";

const PAGES = [
	"/",
	"/syntax",
	"/try",
	"/try?q=%7C%20C%20%7C%20G%20%7C",
	"/get-started",
	"/faq",
	"/packages",
	...PACKAGES.map((p) => `/packages/${p.slug}`),
];

/** Records every violation the page reports, from the document or a shadow root, and every CSP console message. */
async function watch(page: Page): Promise<string[]> {
	const seen: string[] = [];
	await page.exposeFunction("__cspViolation", (text: string) => seen.push(text));
	await page.addInitScript(() => {
		document.addEventListener(
			"securitypolicyviolation",
			(e) =>
				(window as unknown as { __cspViolation: (t: string) => void }).__cspViolation(
					`${e.effectiveDirective} blocked ${e.blockedURI || "inline"} (${e.sourceFile}:${e.lineNumber}) ${e.sample}`,
				),
			true,
		);
	});
	page.on("console", (m) => {
		if (/content security policy/i.test(m.text())) seen.push(`console: ${m.text()}`);
	});
	page.on("pageerror", (e) => {
		if (/content security policy/i.test(e.message)) seen.push(`error: ${e.message}`);
	});
	return seen;
}

/** The first score on the page, engraved: its Score radio pressed until the SVG is drawn. */
const engrave = (page: Page) =>
	expect(async () => {
		await page
			.locator("main")
			.getByRole("radiogroup", { name: "View" })
			.first()
			.getByRole("radio", { name: "Score" })
			.click();
		await expect
			.poll(
				() =>
					page.evaluate(
						() =>
							document
								.querySelector("main barmark-score")
								?.shadowRoot?.querySelector(".bms-score svg")?.textContent ?? "",
					),
				{ timeout: 15_000 },
			)
			.not.toBe("");
	}).toPass({ timeout: 40_000 });

test.describe("the Content-Security-Policy blocks nothing", () => {
	test("every page carries the policy", async ({ page }) => {
		await page.goto("/");
		await expect(page.locator('meta[http-equiv="content-security-policy"]')).toHaveCount(1);
	});

	for (const path of PAGES)
		test(`${path} loads with no violation`, async ({ page }) => {
			const seen = await watch(page);
			await page.goto(path);
			await page.waitForLoadState("networkidle");
			expect(seen).toEqual([]);
		});

	for (const path of ["/", "/packages/score"])
		test(`${path}: the score engraves with no violation`, async ({ page }) => {
			test.setTimeout(60_000);
			const seen = await watch(page);
			await page.goto(path);
			await engrave(page);
			await page.waitForLoadState("networkidle");
			expect(seen).toEqual([]);
		});

	test("a violation is seen: an inline script the policy does not hash is blocked and reported", async ({
		page,
	}) => {
		const seen = await watch(page);
		await page.goto("/");
		await page.evaluate(() => {
			const s = document.createElement("script");
			s.textContent = "window.__ran = true";
			document.head.append(s);
		});
		await expect.poll(() => seen.length).toBeGreaterThan(0);
		expect(await page.evaluate(() => "__ran" in window)).toBe(false);
	});
});
