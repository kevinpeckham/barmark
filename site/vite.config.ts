import { createHash } from "node:crypto";
import adapter from "@sveltejs/adapter-vercel";
import { sveltekit } from "@sveltejs/kit/vite";
import UnoCSS from "unocss/vite";
import { defineConfig } from "vite";
import { withToolbar } from "./src/lib/csp.ts";
import { SHARED_LINK_SCRIPT } from "./src/lib/try/shared-link.ts";

/** A CSP hash source for an inline script SvelteKit does not write itself. */
const sha256 = (script: string) =>
	`sha256-${createHash("sha256").update(script).digest("base64")}` as const;

/**
 * On a Vercel preview build (VERCEL_ENV is "preview" there) the page policy also allows the
 * Vercel toolbar's hosts, so comments work on previews (Kevin, 2026-12-02). A production
 * build, and a build anywhere else, names no host but its own.
 */
type Csp = NonNullable<NonNullable<Parameters<typeof sveltekit>[0]>["csp"]>;
type Directives = NonNullable<Csp["directives"]>;
const forThisBuild = (directives: Directives): Directives =>
	process.env.VERCEL_ENV === "preview"
		? (withToolbar(directives as Record<string, readonly string[]>) as Directives)
		: directives;

export default defineConfig({
	// An ES worker keeps stock Verovio in a chunk of its own, loaded only if the lighter build
	// (@barmark/engraver, its .wasm beside the worker) fails; as iife (the default) Vite inlines
	// stock into the worker, about 3.5 MB gzipped in all against about 1.1 MB.
	worker: { format: "es" },
	plugins: [
		UnoCSS(),
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes("node_modules") ? undefined : true,
			},
			adapter: adapter(),
			// Content-Security-Policy. Every page is prerendered, so SvelteKit writes this as a
			// <meta http-equiv> tag with a hash of each inline script it emits (its start-up script):
			// no 'unsafe-inline' for scripts. A meta policy cannot carry frame-ancestors, so framing
			// is refused by headers instead (vercel.json: X-Frame-Options, and a CSP header holding
			// only frame-ancestors). vercel.json cannot hold comments: its other headers are
			// X-Content-Type-Options: nosniff (no MIME sniffing), Referrer-Policy:
			// strict-origin-when-cross-origin (other sites see the origin only), and a
			// Permissions-Policy refusing camera, microphone, geolocation, payment and usb, none of
			// which the site uses. HSTS is Vercel's own and is left alone.
			csp: {
				mode: "hash",
				directives: forThisBuild({
					"default-src": ["self"],
					// The app's own chunks; Vercel Analytics and Speed Insights load their scripts from
					// this origin, at the paths the build's observability config gives them (seen in
					// production as /<id>/script.js; /_vercel/insights and /_vercel/speed-insights
					// without that config). /try's shared-link
					// script is ours, written by {@html}, so SvelteKit cannot hash it: its hash is
					// added here. No 'wasm-unsafe-eval': Verovio compiles its WebAssembly in the
					// score's Worker, and a Worker loaded from this origin takes its policy from its
					// own response, not from the page's meta tag (browser/csp.pw.ts engraves a score).
					"script-src": ["self", sha256(SHARED_LINK_SCRIPT)],
					// Inline styles stay allowed ('unsafe-inline'): the Edwin @font-face <style> in
					// +layout, and the <style> elements and style attributes <barmark-chart> and
					// <barmark-score> write into their shadow roots, which no build-time hash can
					// cover. With 'unsafe-inline' here SvelteKit adds no style hashes (a hash would
					// switch 'unsafe-inline' off).
					"style-src": ["self", "unsafe-inline"],
					// data: for UnoCSS's icons, drawn as data: SVG images.
					"img-src": ["self", "data:"],
					// data: for the music font Verovio embeds in the engraved score as a data: woff2.
					"font-src": ["self", "data:"],
					// Fetches from this origin: the charts the pages load, and Analytics and Speed
					// Insights reporting to their own paths on it.
					"connect-src": ["self"],
					// The score's module Worker, a file of this origin.
					"worker-src": ["self"],
					"object-src": ["none"],
					"base-uri": ["self"],
					"form-action": ["self"],
					// Ignored in a page's meta tag, honoured where SvelteKit sends the policy as a
					// header: the 404 page, which the fallback function renders, and whose own
					// Content-Security-Policy header replaces vercel.json's there.
					"frame-ancestors": ["self"],
				}),
			},
		}),
	],
});
