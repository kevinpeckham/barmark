/** The Vercel toolbar's sources join the page policy on preview builds only. */
import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TOOLBAR_SOURCES, withToolbar } from "../src/lib/csp.ts";
import { ALL_PAGES, build, site } from "./built.ts";

beforeAll(build, 120_000);

describe("withToolbar", () => {
	const base = {
		"default-src": ["self"],
		"script-src": ["self", "sha256-abc"],
		"style-src": ["self", "unsafe-inline"],
		"img-src": ["self", "data:"],
		"font-src": ["self", "data:"],
		"connect-src": ["self"],
		"frame-ancestors": ["self"],
	};
	test("adds what Vercel documents for the toolbar, and keeps what was there", () => {
		expect(withToolbar(base)).toEqual({
			"default-src": ["self"],
			"script-src": ["self", "sha256-abc", "https://vercel.live"],
			"style-src": ["self", "unsafe-inline", "https://vercel.live"],
			"img-src": ["self", "data:", "https://vercel.live", "https://vercel.com", "blob:"],
			"font-src": ["self", "data:", "https://vercel.live", "https://assets.vercel.com"],
			"connect-src": ["self", "https://vercel.live", "wss://ws-us3.pusher.com"],
			"frame-ancestors": ["self"],
			// The page had no frame-src (default-src covered it): the toolbar's frame needs one.
			"frame-src": ["self", "https://vercel.live"],
		});
	});
	test("names only Vercel's hosts, and never loosens scripts beyond one host", () => {
		const hosts = Object.values(TOOLBAR_SOURCES)
			.flat()
			.filter((source) => source.includes("://"));
		for (const host of hosts)
			expect(host).toMatch(
				/^(https:\/\/(vercel\.live|vercel\.com|assets\.vercel\.com)|wss:\/\/ws-us3\.pusher\.com)$/,
			);
		expect(TOOLBAR_SOURCES["script-src"]).toEqual(["https://vercel.live"]);
	});
	test("does not change the policy it is given", () => {
		const before = JSON.stringify(base);
		withToolbar(base);
		expect(JSON.stringify(base)).toBe(before);
	});
});

describe("a build that is not a Vercel preview", () => {
	test("allows none of the toolbar's hosts on any page", () => {
		for (const path of ALL_PAGES) {
			const html = readFileSync(join(site, ".svelte-kit/output/prerendered/pages", path), "utf8");
			const policy = /http-equiv="content-security-policy" content="([^"]*)"/.exec(html)?.[1] ?? "";
			expect(policy).toContain("default-src 'self'");
			expect([path, /vercel\.live|vercel\.com|pusher/.test(policy)]).toEqual([path, false]);
		}
	});
});
