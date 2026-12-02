/**
 * The Vercel toolbar (comments on a preview deployment) and what a page's
 * Content-Security-Policy must allow for it, as Vercel documents it
 * (vercel.com/docs/vercel-toolbar/managing-toolbar, "Using a Content Security
 * Policy"). The toolbar is offered on preview deployments, so only a preview
 * build's pages carry these: production's policy names no host but its own.
 */
export const TOOLBAR_SOURCES: Record<string, string[]> = {
	"script-src": ["https://vercel.live"],
	"connect-src": ["https://vercel.live", "wss://ws-us3.pusher.com"],
	"img-src": ["https://vercel.live", "https://vercel.com", "data:", "blob:"],
	"frame-src": ["https://vercel.live"],
	"style-src": ["https://vercel.live", "unsafe-inline"],
	"font-src": ["https://vercel.live", "https://assets.vercel.com"],
};

/**
 * `directives` with the toolbar's sources added to each directive it needs,
 * none twice. A directive the policy leaves to `default-src` (the toolbar's
 * frame) starts from `self`, as `default-src` gave it.
 */
export function withToolbar<T extends Record<string, readonly string[]>>(
	directives: T,
): Record<string, string[]> {
	const out: Record<string, string[]> = {};
	for (const [name, sources] of Object.entries(directives)) out[name] = [...sources];
	for (const [name, sources] of Object.entries(TOOLBAR_SOURCES)) {
		const had = out[name] ?? ["self"];
		out[name] = [...had, ...sources.filter((source) => !had.includes(source))];
	}
	return out;
}
