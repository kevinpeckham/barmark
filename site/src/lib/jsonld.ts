/** Structured data (schema.org JSON-LD) for a page's head, built from data the page already has. */
import { LINKS } from "./site.js";

/**
 * A JSON-LD script element, for `{@html}` in `<svelte:head>`. `<`, `>` and `&` (and the two line
 * separators JavaScript once refused in strings) are written as \u escapes, which JSON reads back
 * unchanged, so no value can close the element or open another.
 */
export function jsonLdScript(data: Record<string, unknown>): string {
	const json = JSON.stringify({ "@context": "https://schema.org", ...data }).replace(
		/[<>&\u2028\u2029]/g,
		(c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
	);
	return `<script type="application/ld+json">${json}</script>`;
}

/** The home page: the site itself. */
export const webSite = (description: string) => ({
	"@type": "WebSite",
	name: "Barmark",
	url: `${LINKS.origin}/`,
	description,
});

/** A package page's trail: Packages, then the package. */
export const packageBreadcrumbs = (name: string, url: string) => ({
	"@type": "BreadcrumbList",
	itemListElement: [
		{ "@type": "ListItem", position: 1, name: "Packages", item: `${LINKS.origin}/packages` },
		{ "@type": "ListItem", position: 2, name, item: url },
	],
});

/**
 * A package as SoftwareSourceCode: an npm library is code a developer builds with, not an
 * application a user installs (SoftwareApplication, whose rich results want ratings and offers).
 * The licence is the SPDX identifier from the installed package.json, as its SPDX page.
 */
export const packageSourceCode = (pkg: {
	name: string;
	description: string;
	version: string;
	license: string;
	url: string;
	npm: string;
	source: string;
}) => ({
	"@type": "SoftwareSourceCode",
	name: pkg.name,
	description: pkg.description,
	version: pkg.version,
	license: `https://spdx.org/licenses/${pkg.license}.html`,
	url: pkg.url,
	sameAs: pkg.npm,
	codeRepository: pkg.source,
});
