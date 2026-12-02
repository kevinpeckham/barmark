/** What search engines read: the sitemap, robots.txt, each page's head and its structured data. */
import { beforeAll, describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { jsonLdScript } from "../src/lib/jsonld.ts";
import { LINKS } from "../src/lib/site.ts";
import { PACKAGES } from "../src/lib/start.ts";
import { ALL_PAGES, build, out, page, site } from "./built.ts";

beforeAll(build, 120_000);

/** Every page in the built output, found by walking it (not ALL_PAGES, so a new page counts). */
function builtPages(dir = out): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return builtPages(path);
		return entry.name.endsWith(".html") ? [relative(out, path)] : [];
	});
}

/** The path a built file is served at: index.html is /, packages/x.html is /packages/x. */
const servedAt = (file: string) =>
	`/${file.replace(/(^|\/)index\.html$/, "").replace(/\.html$/, "")}`;

const canonical = (doc: Document) =>
	doc.querySelector('link[rel="canonical"]')?.getAttribute("href");
const meta = (doc: Document, selector: string) =>
	doc.querySelector(selector)?.getAttribute("content");

const indexable = (doc: Document) =>
	![...doc.querySelectorAll('meta[name="robots"], meta[name="googlebot"]')].some((m) =>
		/noindex/i.test(m.getAttribute("content") ?? ""),
	);

/** A page's JSON-LD blocks, parsed. */
function jsonLd(doc: Document): Record<string, unknown>[] {
	return [...doc.querySelectorAll('script[type="application/ld+json"]')].map((s) =>
		JSON.parse(s.textContent ?? ""),
	);
}

const ofType = (doc: Document, type: string) =>
	jsonLd(doc).filter((block) => block["@type"] === type);

const installed = (name: string) =>
	JSON.parse(readFileSync(join(site, "node_modules", name, "package.json"), "utf8")) as {
		version: string;
		license: string;
	};

describe("the built output", () => {
	test("holds exactly the pages the tests know of", () => {
		expect(builtPages().sort()).toEqual([...ALL_PAGES].sort());
	});
});

describe("/sitemap.xml", () => {
	const sitemap = () => readFileSync(join(out, "sitemap.xml"), "utf8");
	const locs = () => [...sitemap().matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1] as string);

	test("is prerendered, as XML with the sitemap namespace", () => {
		expect(existsSync(join(out, "sitemap.xml"))).toBe(true);
		expect(sitemap()).toStartWith('<?xml version="1.0" encoding="UTF-8"?>');
		expect(sitemap()).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
		expect(sitemap().match(/<url>/g)?.length).toBe(locs().length);
	});

	test("lists exactly the indexable pages, each by its own canonical", () => {
		const pages = builtPages();
		const expected = pages
			.map((file) => page(file))
			.filter(indexable)
			.map((doc) => canonical(doc));
		expect([...locs()].sort()).toEqual([...expected].sort() as string[]);
		expect(new Set(locs()).size).toBe(locs().length);
		for (const loc of locs()) {
			const file = pages.find((f) => `${LINKS.origin}${servedAt(f)}` === loc);
			expect({ loc, file: file ?? null }).not.toEqual({ loc, file: null });
			expect(canonical(page(file as string))).toBe(loc);
		}
	});

	test("lists every package page, from the same list the prerender uses", () => {
		for (const p of PACKAGES) expect(locs()).toContain(`${LINKS.origin}/packages/${p.slug}`);
	});

	test("has absolute www URLs, no query strings and no lastmod", () => {
		for (const loc of locs()) {
			expect(loc).toStartWith(`${LINKS.origin}/`);
			expect(loc).not.toContain("?");
		}
		expect(sitemap()).not.toContain("<lastmod>");
	});
});

describe("/robots.txt", () => {
	const robots = () => readFileSync(join(out, "robots.txt"), "utf8");
	test("allows everything and names the sitemap", () => {
		expect(robots()).toContain("User-agent: *");
		expect(robots()).toContain("Allow: /");
		expect(robots()).not.toMatch(/^Disallow:\s*\S/m);
		expect(robots()).toContain(`Sitemap: ${LINKS.origin}/sitemap.xml`);
	});
});

describe("production is indexable", () => {
	test("no page carries a noindex", () => {
		for (const file of builtPages()) {
			const html = readFileSync(join(out, file), "utf8");
			expect({ file, noindex: /noindex/i.test(html) }).toEqual({ file, noindex: false });
		}
	});
	test("the deployment's own config sends no X-Robots-Tag", () => {
		const config = readFileSync(join(site, ".vercel/output/config.json"), "utf8");
		expect(config).not.toMatch(/x-robots-tag/i);
	});
});

describe("every page's head", () => {
	for (const file of ALL_PAGES)
		test(`${file}: one of each tag, and og:url is the canonical`, () => {
			const doc = page(file);
			const count = (selector: string) => doc.querySelectorAll(selector).length;
			expect({
				title: count("title"),
				description: count('meta[name="description"]'),
				canonical: count('link[rel="canonical"]'),
				ogType: count('meta[property="og:type"]'),
				ogTitle: count('meta[property="og:title"]'),
				ogDescription: count('meta[property="og:description"]'),
				ogUrl: count('meta[property="og:url"]'),
				ogImage: count('meta[property="og:image"]'),
				twitterCard: count('meta[name="twitter:card"]'),
			}).toEqual({
				title: 1,
				description: 1,
				canonical: 1,
				ogType: 1,
				ogTitle: 1,
				ogDescription: 1,
				ogUrl: 1,
				ogImage: 1,
				twitterCard: 1,
			});
			expect(canonical(doc)).toBe(`${LINKS.origin}${servedAt(file)}`);
			expect(meta(doc, 'meta[property="og:url"]')).toBe(canonical(doc));
			for (const selector of ['meta[name="description"]', 'meta[property="og:title"]'])
				expect(meta(doc, selector)?.trim()).not.toBe("");
			expect(doc.querySelector("title")?.textContent?.trim()).not.toBe("");
		});
});

describe("structured data", () => {
	test("every block on every page parses and names schema.org", () => {
		for (const file of ALL_PAGES)
			for (const block of jsonLd(page(file))) expect(block["@context"]).toBe("https://schema.org");
	});

	test("the home page is a WebSite at its canonical", () => {
		const doc = page("index.html");
		const [site] = ofType(doc, "WebSite");
		expect(ofType(doc, "WebSite")).toHaveLength(1);
		expect(site?.url).toBe(canonical(doc));
		expect(site?.name).toBe("Barmark");
		expect(site?.description).toBe(meta(doc, 'meta[name="description"]'));
	});

	test("only the home page has the WebSite block", () => {
		for (const file of ALL_PAGES.filter((f) => f !== "index.html"))
			expect(ofType(page(file), "WebSite")).toHaveLength(0);
	});

	for (const p of PACKAGES)
		test(`packages/${p.slug}: breadcrumbs and the package as source code`, () => {
			const doc = page(`packages/${p.slug}.html`);
			const url = canonical(doc);

			const crumbs = ofType(doc, "BreadcrumbList");
			expect(crumbs).toHaveLength(1);
			expect(crumbs[0]?.itemListElement).toEqual([
				{ "@type": "ListItem", position: 1, name: "Packages", item: `${LINKS.origin}/packages` },
				{ "@type": "ListItem", position: 2, name: p.name, item: url },
			]);

			const code = ofType(doc, "SoftwareSourceCode");
			expect(code).toHaveLength(1);
			const pkg = installed(p.name);
			expect(code[0]).toMatchObject({
				name: p.name,
				description: p.does,
				version: pkg.version,
				license: `https://spdx.org/licenses/${pkg.license}.html`,
				url,
				sameAs: `https://www.npmjs.com/package/${p.name}`,
			});
			expect(code[0]?.codeRepository).toStartWith(`${LINKS.github}/tree/`);
			expect(code[0]?.codeRepository).toEndWith(`/packages/${p.dir}`);
		});

	test("the engraver is LGPL and the rest MIT, as their own package.json files say", () => {
		const licence = (slug: string) =>
			ofType(page(`packages/${slug}.html`), "SoftwareSourceCode")[0]?.license;
		expect(licence("engraver")).toBe("https://spdx.org/licenses/LGPL-3.0-only.html");
		expect(licence("barmark")).toBe("https://spdx.org/licenses/MIT.html");
	});

	test("a value that tries to close the element is escaped and reads back unchanged", () => {
		const hostile = "</script><script>alert(1)</script> & <!-- \u2028";
		const script = jsonLdScript({ name: hostile });
		const body = script.slice('<script type="application/ld+json">'.length, -"</script>".length);
		expect(body).not.toMatch(/[<>&\u2028]/);
		expect(JSON.parse(body).name).toBe(hostile);
	});

	test("no value can close its script element", () => {
		for (const file of ALL_PAGES) {
			const html = readFileSync(join(out, file), "utf8");
			for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g))
				expect(m[1]).not.toMatch(/<|>|&/);
		}
	});
});
