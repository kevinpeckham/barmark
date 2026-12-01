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
/** barmark.dev, its path starting with one slash (two would make it another host's). */
const SITE = /^https:\/\/(?:www\.)?barmark\.dev(\/(?!\/).*)?$/;

/** A base no README link can name: a link that resolves against it and stays on it is relative. */
const PROBE = "https://relative.invalid/a/b/c/";

/**
 * A link's kind: relative (no scheme, no host: resolved against the package's folder), or an
 * absolute URL of a scheme we allow. Anything else (javascript:, data:, a protocol-relative
 * URL, a root-absolute path) is null: not a link we write.
 */
function classify(href: string, schemes: readonly string[]): "relative" | "absolute" | null {
	// Protocol-relative (//host/…): another host, whatever the page's scheme.
	if (/^\s*[\\/]{2}/.test(href)) return null;
	let url: URL;
	try {
		url = new URL(href, PROBE);
	} catch {
		return null;
	}
	if (url.origin === new URL(PROBE).origin)
		return /^\s*[\\/]/.test(href) || /^[a-z][a-z0-9+.-]*:/i.test(href.trim()) ? null : "relative";
	return schemes.includes(url.protocol) ? "absolute" : null;
}

/** A relative path resolved under `root` (which ends in a slash), or null if it climbs out. */
function under(root: string, start: string, href: string): URL | null {
	const url = new URL(href, `${root}${start}`);
	return url.href.startsWith(root) ? url : null;
}

/** A relative link: against the package's folder on GitHub, at its release tag. */
function relative(href: string, pkg: ReadmePackage): string | null {
	const tag = releaseTag(pkg);
	const root = `${REPO}/blob/${tag}/`;
	const url = under(root, `packages/${pkg.dir}/`, href);
	if (!url) return null;
	const path = url.href.slice(root.length).replace(/[?#].*$/, "");
	const page = packagePage(path, url.hash);
	if (page) return page;
	const view = path === "" || path.endsWith("/") ? "tree" : "blob";
	return `${REPO}/${view}/${tag}/${path}${url.search}${url.hash}`;
}

/**
 * Where a README link goes on the site, or null when it is not a link we write: only https,
 * http and mailto URLs, fragments, and the site-relative paths this module makes come out.
 */
export function rewriteHref(href: string, pkg: ReadmePackage): string | null {
	if (href.startsWith("#")) return fragment(href) || "#";
	const kind = classify(href, ["https:", "http:", "mailto:"]);
	if (kind === "relative") return relative(href, pkg);
	if (kind === null) return null;
	const github = GITHUB.exec(href);
	if (github) return packagePage(github[1] ?? "", github[2] ?? "") ?? href;
	const npm = NPM.exec(href);
	if (npm) {
		const page = byName.get(npm[1] ?? "");
		return page ? `/packages/${page}` : href;
	}
	const site = SITE.exec(href);
	if (site) return site[1] || "/";
	return href;
}

/** An image's source: https only, a relative one from GitHub's raw files at the release tag. */
export function imageSrc(href: string, pkg: ReadmePackage): string | null {
	const kind = classify(href, ["https:"]);
	if (kind === "absolute") return href;
	if (kind === null) return null;
	return under(`${RAW}/${releaseTag(pkg)}/`, `packages/${pkg.dir}/`, href)?.href ?? null;
}

const ENTITIES: Record<string, string> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
	nbsp: " ",
};

/** Text with its HTML entities read, as a browser shows it. */
const decode = (text: string) =>
	text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (all, name: string) => {
		if (name[0] === "#") {
			const code =
				name[1] === "x" || name[1] === "X"
					? Number.parseInt(name.slice(2), 16)
					: Number(name.slice(1));
			return Number.isFinite(code) && code > 0 && code <= 0x10ffff
				? String.fromCodePoint(code)
				: all;
		}
		return ENTITIES[name.toLowerCase()] ?? all;
	});

/** The README as HTML, and its second-level headings for the page's "On this page". */
export function renderReadme(
	markdown: string,
	pkg: ReadmePackage,
): { html: string; headings: ReadmeHeading[] } {
	const headings: ReadmeHeading[] = [];
	const seen = new Map<string, number>();
	const used = new Set<string>();
	let titleDropped = false;
	/** GitHub's numbering (use, use-1), never giving an id twice; no slug at all is numbered alone. */
	const uniqueId = (base: string) => {
		let count = seen.get(base) ?? 0;
		let id = base && !count ? base : base ? `${base}-${count}` : String(count + 1);
		while (used.has(id)) {
			count += 1;
			id = base ? `${base}-${count}` : String(count + 1);
		}
		seen.set(base, count + 1);
		used.add(id);
		return `${HEADING_PREFIX}${id}`;
	};
	/** The README heading the renderer last wrote, to name the scrolling boxes under it. */
	let near = "";
	const region = (kind: string) =>
		`class="readme-scroll" role="region" aria-label="${escapeHtml(near ? `${kind}: ${near}` : kind)}"`;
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
				const text = decode(plain(tokens)).trim();
				const base = slug(text);
				const id = uniqueId(base);
				if (level === 2 && base) headings.push({ id, text });
				near = text;
				return `<h${level} id="${id}">${this.parser.parseInline(tokens)}</h${level}>\n`;
			},
			// Raw HTML is shown as the text it is, never passed through as markup.
			html(token: Tokens.HTML | Tokens.Tag) {
				const shown = escapeHtml(token.text);
				return "block" in token && token.block ? `<p>${shown.trimEnd()}</p>\n` : shown;
			},
			code({ text }: Tokens.Code) {
				return `<pre ${region("Code")}><code>${escapeHtml(text)}</code></pre>\n`;
			},
			table(token: Tokens.Table) {
				defaults.parser = this.parser;
				return `<div ${region("Table")}>${defaults.table(token)}</div>\n`;
			},
			link({ href, title: t, tokens }: Tokens.Link) {
				const inner = this.parser.parseInline(tokens);
				const to = rewriteHref(href, pkg);
				return to === null ? inner : `<a href="${escapeHtml(to)}"${title(t)}>${inner}</a>`;
			},
			image({ href, title: t, text }: Tokens.Image) {
				const src = imageSrc(href, pkg);
				if (src === null) return escapeHtml(text);
				return `<img src="${escapeHtml(src)}" alt="${escapeHtml(text)}"${title(t)} loading="lazy">`;
			},
		},
	});
	return { html: marked.parse(markdown, { async: false }), headings };
}
