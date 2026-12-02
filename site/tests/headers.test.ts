/** The headers every response carries (vercel.json) and the policy every page carries (its meta tag). */
import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ALL_PAGES, build, page, site } from "./built.ts";

beforeAll(build, 120_000);

type Rule = { source: string; headers: { key: string; value: string }[] };
const config = () =>
	JSON.parse(readFileSync(join(site, "vercel.json"), "utf8")) as { headers?: Rule[] };

describe("vercel.json", () => {
	test("one rule, for every path", () => {
		expect(config().headers?.map((rule) => rule.source)).toEqual(["/(.*)"]);
	});

	test("holds each header once, with its value", () => {
		const headers = config().headers?.[0]?.headers ?? [];
		const keys = headers.map((h) => h.key.toLowerCase());
		expect(new Set(keys).size).toBe(keys.length);
		expect(Object.fromEntries(headers.map((h) => [h.key, h.value]))).toEqual({
			"X-Content-Type-Options": "nosniff",
			"Referrer-Policy": "strict-origin-when-cross-origin",
			"Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
			"X-Frame-Options": "SAMEORIGIN",
			"Content-Security-Policy": "frame-ancestors 'self'",
		});
	});

	test("leaves HSTS to Vercel", () => {
		expect(readFileSync(join(site, "vercel.json"), "utf8")).not.toMatch(/strict-transport/i);
	});
});

/** A page's policy, as directive name to its sources. */
function policy(path: string): Map<string, string[]> {
	const metas = page(path).querySelectorAll('meta[http-equiv="content-security-policy"]');
	expect({ path, metas: metas.length }).toEqual({ path, metas: 1 });
	return new Map(
		(metas[0]?.getAttribute("content") ?? "")
			.split(";")
			.map((d) => d.trim().split(/\s+/))
			.filter((parts) => parts[0])
			.map(([name, ...sources]) => [name as string, sources]),
	);
}

describe("every page's Content-Security-Policy", () => {
	for (const path of ALL_PAGES)
		test(`${path}: scripts by origin and hash only, no plugins, no other base`, () => {
			const csp = policy(path);
			const scripts = csp.get("script-src") ?? [];
			expect(scripts).toContain("'self'");
			expect(scripts).not.toContain("'wasm-unsafe-eval'");
			expect(scripts.some((s) => s.startsWith("'sha256-"))).toBe(true);
			expect(scripts).not.toContain("'unsafe-inline'");
			expect(scripts).not.toContain("'unsafe-eval'");
			expect(csp.get("default-src")).toEqual(["'self'"]);
			expect(csp.get("object-src")).toEqual(["'none'"]);
			expect(csp.get("base-uri")).toEqual(["'self'"]);
			// Each inline script the browser runs is one the policy hashes (a data block, such as a
			// chart in <script type="text/barmark">, is never run).
			const hashes = scripts.filter((s) => s.startsWith("'sha256-")).map((s) => s.slice(8, -1));
			const runs = (type: string | null) =>
				!type || /^(module|(text|application)\/javascript)$/i.test(type);
			for (const script of page(path).querySelectorAll("script:not([src])")) {
				if (!runs(script.getAttribute("type"))) continue;
				const digest = new Bun.CryptoHasher("sha256")
					.update(script.textContent ?? "")
					.digest("base64");
				expect(hashes).toContain(digest);
			}
		});
});
