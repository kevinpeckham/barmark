import { LINKS } from "#lib/site.js";

/** Written at build, like every page. */
export const prerender = true;

type Entries = () => Record<string, string>[] | Promise<Record<string, string>[]>;

/**
 * Every page, from the routes themselves: each +page.svelte is one page, and a route with
 * parameters is one page for each of the entries its +page.server.ts gives the prerender (the
 * package pages, from PACKAGES). A new page needs nothing added here.
 */
const pages = Object.keys(import.meta.glob("/src/routes/**/+page.svelte"));
const servers = import.meta.glob<{ entries?: Entries }>("/src/routes/**/+page.server.ts", {
	eager: true,
});

/** /src/routes/packages/[slug]/+page.svelte is /packages/[slug]; groups such as (app) drop out. */
const routeOf = (file: string) =>
	file
		.replace(/^\/src\/routes/, "")
		.replace(/\/\+page\.svelte$/, "")
		.replace(/\/\([^)]+\)/g, "") || "/";

async function paths(): Promise<string[]> {
	const all: string[] = [];
	for (const file of pages) {
		const route = routeOf(file);
		if (!route.includes("[")) {
			all.push(route);
			continue;
		}
		const entries = servers[file.replace(/\.svelte$/, ".server.ts")]?.entries;
		if (!entries) throw new Error(`${route} has parameters but no entries to list`);
		for (const params of await entries())
			all.push(route.replace(/\[(\w+)\]/g, (_, name: string) => params[name] ?? ""));
	}
	return all.sort();
}

/** The sitemap: each page's URL as its canonical writes it, and nothing else (no lastmod). */
export async function GET(): Promise<Response> {
	const urls = (await paths())
		.map((path) => `\t<url>\n\t\t<loc>${LINKS.origin}${path}</loc>\n\t</url>`)
		.join("\n");
	const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
	return new Response(xml, { headers: { "Content-Type": "application/xml" } });
}
