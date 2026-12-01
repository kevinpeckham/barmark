/**
 * A package's README as HTML for its page on barmark.dev: GitHub-flavoured Markdown with the
 * README's own title dropped, raw HTML shown as text, headings given ids that cannot meet the
 * page's own, links pointed at the site or at GitHub at the package's release tag, and wide
 * tables and code blocks scrolling inside themselves.
 */
import { Marked, Renderer, type Token, type Tokens } from "marked";
import { PACKAGES } from "../start.js";

/** The package whose README it is, as the site installs it. */
export interface ReadmePackage {
	name: string;
	/** Its folder under packages/ in the repository. */
	dir: string;
	version: string;
}

export interface ReadmeHeading {
	id: string;
	text: string;
}

/** Every README heading's id starts with this, so none can collide with an id the page uses. */
export const HEADING_PREFIX = "readme-";

export const REPO = "https://github.com/kevinpeckham/barmark";
const RAW = "https://raw.githubusercontent.com/kevinpeckham/barmark";

/** The package's release tag: `<dir>-v<version>` (`barmark-v0.29.0`, `score-v0.11.0`). */
export const releaseTag = (pkg: Pick<ReadmePackage, "dir" | "version">) =>
	`${pkg.dir}-v${pkg.version}`;

const escapeHtml = (text: string) =>
	text
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");

/** A heading's text with its markup gone: code spans and emphasis as their words. */
function plain(tokens: Token[]): string {
	return tokens
		.map((t) => {
			if ("tokens" in t && Array.isArray(t.tokens) && t.tokens.length) return plain(t.tokens);
			return "text" in t && typeof t.text === "string" ? t.text : "";
		})
		.join("");
}

/** GitHub's heading slug: lower case, punctuation gone, each space a hyphen. */
const slug = (text: string) =>
	text
		.toLowerCase()
		.replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
		.replace(/ /g, "-");

/** A heading fragment as the page writes it; GitHub's own `#readme` means the top. */
const fragment = (hash: string) =>
	!hash || hash === "#" || hash === "#readme" ? "" : `#${HEADING_PREFIX}${hash.slice(1)}`;

const absolute = (href: string) => /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//");

const byDir = new Map(PACKAGES.map((p) => [p.dir, p.slug]));
const byName = new Map(PACKAGES.map((p) => [p.name, p.slug]));

/** A path in the repository (`packages/render/README.md`) that is one of our packages' pages. */
function packagePage(path: string, hash: string): string | null {
	const m = /^packages\/([a-z-]+)\/?(?:README\.md)?$/.exec(path);
	const page = m ? byDir.get(m[1] ?? "") : undefined;
	return page ? `/packages/${page}${fragment(hash)}` : null;
}

const GITHUB =
	/^https:\/\/github\.com\/kevinpeckham\/barmark\/(?:tree|blob)\/[^/]+\/([^#?]*)(#.*)?$/;
const NPM = /^https:\/\/(?:www\.)?npmjs\.com\/package\/((?:@barmark\/)?[a-z-]+)\/?(?:#.*)?$/;
const SITE = /^https:\/\/(?:www\.)?barmark\.dev(\/.*)?$/;

/** A relative link: against the package's folder on GitHub, at its release tag. */
function relative(href: string, pkg: ReadmePackage): string {
	const tag = releaseTag(pkg);
	const root = `${REPO}/blob/${tag}/`;
	const url = new URL(href, `${root}packages/${pkg.dir}/`);
	const path = url.href.slice(root.length).replace(/[?#].*$/, "");
	const page = packagePage(path, url.hash);
	if (page) return page;
	const view = path === "" || path.endsWith("/") ? "tree" : "blob";
	return `${REPO}/${view}/${tag}/${path}${url.search}${url.hash}`;
}

/** Where a README link goes on the site. */
export function rewriteHref(href: string, pkg: ReadmePackage): string {
	if (href.startsWith("#")) return fragment(href) || "#";
	const github = GITHUB.exec(href);
	if (github) return packagePage(github[1] ?? "", github[2] ?? "") ?? href;
	const npm = NPM.exec(href);
	if (npm) {
		const page = byName.get(npm[1] ?? "");
		return page ? `/packages/${page}` : href;
	}
	const site = SITE.exec(href);
	if (site) return site[1] || "/";
	return absolute(href) ? href : relative(href, pkg);
}

/** An image's source: a relative one from GitHub's raw files at the release tag. */
const imageSrc = (href: string, pkg: ReadmePackage) =>
	absolute(href) ? href : new URL(href, `${RAW}/${releaseTag(pkg)}/packages/${pkg.dir}/`).href;

/** The README as HTML, and its second-level headings for the page's "On this page". */
export function renderReadme(
	markdown: string,
	pkg: ReadmePackage,
): { html: string; headings: ReadmeHeading[] } {
	const headings: ReadmeHeading[] = [];
	const seen = new Map<string, number>();
	let titleDropped = false;
	const uniqueId = (text: string) => {
		const base = slug(text);
		const count = seen.get(base) ?? 0;
		seen.set(base, count + 1);
		return `${HEADING_PREFIX}${count ? `${base}-${count}` : base}`;
	};
	const defaults = new Renderer();
	const title = (t: string | null | undefined) => (t ? ` title="${escapeHtml(t)}"` : "");

	const marked = new Marked({
		gfm: true,
		renderer: {
			heading({ tokens, depth }: Tokens.Heading) {
				if (depth === 1 && !titleDropped) {
					titleDropped = true;
					return "";
				}
				const level = Math.max(depth, 2);
				const text = plain(tokens);
				const id = uniqueId(text);
				if (level === 2) headings.push({ id, text });
				return `<h${level} id="${id}">${this.parser.parseInline(tokens)}</h${level}>\n`;
			},
			// Raw HTML is shown as the text it is, never passed through as markup.
			html(token: Tokens.HTML | Tokens.Tag) {
				const shown = escapeHtml(token.text);
				return "block" in token && token.block ? `<p>${shown.trimEnd()}</p>\n` : shown;
			},
			code({ text }: Tokens.Code) {
				return `<pre class="readme-scroll" tabindex="0"><code>${escapeHtml(text)}</code></pre>\n`;
			},
			table(token: Tokens.Table) {
				defaults.parser = this.parser;
				return `<div class="readme-scroll" tabindex="0">${defaults.table(token)}</div>\n`;
			},
			link({ href, title: t, tokens }: Tokens.Link) {
				const to = escapeHtml(rewriteHref(href, pkg));
				return `<a href="${to}"${title(t)}>${this.parser.parseInline(tokens)}</a>`;
			},
			image({ href, title: t, text }: Tokens.Image) {
				const src = escapeHtml(imageSrc(href, pkg));
				return `<img src="${src}" alt="${escapeHtml(text)}"${title(t)} loading="lazy">`;
			},
		},
	});
	return { html: marked.parse(markdown, { async: false }), headings };
}
