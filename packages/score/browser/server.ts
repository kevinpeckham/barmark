/**
 * Serves the score suite's pages: `<barmark-score>` elements loading the
 * built packages through an import map, and a server-drawn score.
 *
 *   bun packages/score/browser/server.ts   (PORT, default 5261)
 *
 * It needs @barmark/engraver's compiled module in packages/engraver/dist
 * (`bun run compile` there, or CI's engraver-dist artifact).
 */
import { join } from "node:path";
import { fontFaceCss } from "@barmark/render";
import type { BunPlugin } from "bun";
import { renderScoreHtml } from "../src/server.js";
import { type ScoreView, viewOf } from "../src/switch.js";
import {
	ENGRAVER_CDN_INTEGRITY,
	ENGRAVER_WASM_INTEGRITY,
	VEROVIO_CDN_INTEGRITY,
} from "../src/verovio.js";

const root = join(import.meta.dir, "../../..");

/** Sixteen bars: enough systems that a narrower page needs more of them. */
const CHART = `# Sixteen Bars
key: G, time: 4/4

## Verse
| G | Em | C | D7 |
| G | Em | Am7 | D7 |
## Chorus
| C | D | Bm7 | Em |
| Am7 | D7 | G | G |
`;

/** Charts the pages draw, by name: `sharps` has accidentals and a tempo mark, Leipzig's glyphs. */
const CHARTS: Record<string, string> = {
	sharps: "# Sharps\ntempo: 120\n| C#m7 | Bb | F#7 | Ebmaj7 |\n",
};

/*
 * A document's import map does not reach a module worker, and worker.js
 * imports bare specifiers (verovio/*, @barmark/engraver, barmark,
 * @barmark/musicxml). So /score/worker.js is served as one bundle with all
 * of them inlined, built once here; the page itself loads dist/ through the
 * import map, as render's suite does. Stock Verovio embeds its wasm; the
 * lighter build's glue asks for `verovio-module.wasm` beside the worker,
 * which Bun.build does not emit: the server answers it (WASM_ANSWERS).
 */
async function bundleWorker(plugins: BunPlugin[] = []): Promise<string> {
	const built = await Bun.build({
		entrypoints: [join(root, "packages/score/dist/worker.js")],
		target: "browser",
		format: "esm",
		plugins,
	});
	const [bundle] = built.outputs;
	if (!built.success || !bundle) throw new Error(`worker bundle failed: ${built.logs.join("\n")}`);
	return bundle.text();
}

const DEADLINE_LINE = "export const LITE_DEADLINE_MS = 20_000;";
/** The `hang` scenario's lighter-build deadline: short, so a test waits 1.5 s, not 20. */
const HANG_DEADLINE_LINE = "export const LITE_DEADLINE_MS = 1_500;";

/**
 * The worker bundle with the lighter build's deadline at 1.5 s: built
 * dist/verovio.js has its one deadline line rewritten as it is bundled. No
 * runtime option: the package's own worker has no way to shorten it.
 */
async function hangWorker(): Promise<string> {
	const target = join(root, "packages/score/dist/verovio.js");
	let replaced = 0;
	const shortDeadline: BunPlugin = {
		name: "hang-deadline",
		setup(build) {
			build.onLoad({ filter: new RegExp(`${RegExp.escape(target)}$`) }, async ({ path }) => {
				const text = await Bun.file(path).text();
				replaced += text.split(DEADLINE_LINE).length - 1;
				return { contents: text.replace(DEADLINE_LINE, HANG_DEADLINE_LINE), loader: "js" };
			});
		},
	};
	const bundle = await bundleWorker([shortDeadline]);
	if (replaced !== 1)
		throw new Error(
			`hang worker: expected one "${DEADLINE_LINE}" in ${target}, replaced ${replaced}`,
		);
	return bundle;
}

const worker = await bundleWorker();
const hang = await hangWorker();

const IMPORTS = {
	barmark: "/barmark/index.js",
	"@barmark/fretboard": "/fretboard/index.js",
	"@barmark/render": "/render/index.js",
	"@barmark/render/element": "/render/element.js",
};
/** The import map and the element's script, from `/score/`, or `/<scenario>/score/` under a scenario's prefix. */
const elementScripts = (prefix = "") =>
	`<script type="importmap">${JSON.stringify({ imports: IMPORTS })}</script>
<script type="module" src="${prefix}/score/element.js"></script>`;
const ELEMENT = elementScripts();

const html = (head: string, body: string) =>
	new Response(
		`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{margin:1em}barmark-score{display:block}</style>${head}</head><body>${body}</body></html>`,
		{ headers: { "content-type": "text/html; charset=utf-8" } },
	);

const escapeAttr = (s: string) => s.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

/*
 * The failure cases' verovio-url, by name: the page never takes a module URL
 * from the query, since the worker would import whatever it named.
 */
const ENGINES: Record<string, string> = {
	missing: "/nope/verovio.mjs",
	data: "data:text/javascript,export default async () => ({})",
	// The installed Verovio module, as served (Content-Length, no encoding) and gzipped.
	local: "/verovio/verovio-module.mjs",
	gzip: "/verovio-gz/verovio-module.mjs",
	// Gzipped from another origin (localhost, not 127.0.0.1), with CORS but Content-Encoding not exposed.
	"gzip-cross": `http://localhost:${process.env.PORT ?? 5261}/verovio-gz-cors/verovio-module.mjs`,
};

/** The verovio-integrity values, by name: the module's own digest, and another. */
const DIGESTS: Record<string, string> = {
	good: VEROVIO_CDN_INTEGRITY,
	bad: "sha384-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
};
/*
 * The lite build (@barmark/engraver), by name: its verovio-url, with both
 * digests, except `nowasmintegrity`, which sets only the module's. `badwasm`
 * serves a .wasm with its last byte flipped; `nowasm` serves none.
 */
const LITE: Record<string, { url: string; wasmIntegrity?: string }> = {
	ok: { url: "/engraver/ok/verovio-module.mjs", wasmIntegrity: ENGRAVER_WASM_INTEGRITY },
	badwasm: { url: "/engraver/badwasm/verovio-module.mjs", wasmIntegrity: ENGRAVER_WASM_INTEGRITY },
	nowasm: { url: "/engraver/nowasm/verovio-module.mjs", wasmIntegrity: ENGRAVER_WASM_INTEGRITY },
	nowasmintegrity: { url: "/engraver/ok/verovio-module.mjs" },
};
const PRELOADS = new Set(["none", "intent", "idle"]);
const MAX_COUNT = 4;
/** The verovio-wasm-integrity values, by name: the lite build's, for an `engine` that never asks for a .wasm. */
const WASM_DIGESTS: Record<string, string> = { lite: ENGRAVER_WASM_INTEGRITY };
const ALLOWED = new Set([
	"theme",
	"engine",
	"count",
	"chart",
	"integrity",
	"preload",
	"switch",
	"lite",
	"wasmintegrity",
]);

const inRange = (n: number) => Number.isInteger(n) && n >= 1 && n <= MAX_COUNT;
const named = (table: Record<string, unknown>, name: string | null) =>
	name === null || Object.hasOwn(table, name);

/** Each check on the query, with what it says when the query fails it. */
const CHECKS: [(p: URLSearchParams) => boolean, (p: URLSearchParams) => string][] = [
	(() => {
		const unknown = (p: URLSearchParams) => [...p.keys()].find((k) => !ALLOWED.has(k));
		return [(p) => !unknown(p), (p) => `unknown parameter: ${unknown(p)}`];
	})(),
	[(p) => named(ENGINES, p.get("engine")), (p) => `unknown engine: ${p.get("engine")}`],
	[(p) => named(CHARTS, p.get("chart")), (p) => `unknown chart: ${p.get("chart")}`],
	[(p) => named(DIGESTS, p.get("integrity")), (p) => `unknown integrity: ${p.get("integrity")}`],
	[(p) => named(LITE, p.get("lite")), (p) => `unknown lite: ${p.get("lite")}`],
	[
		(p) => named(WASM_DIGESTS, p.get("wasmintegrity")),
		(p) => `unknown wasmintegrity: ${p.get("wasmintegrity")}`,
	],
	[(p) => !(p.has("lite") && p.has("wasmintegrity")), () => "lite sets its own wasm digest"],
	[(p) => !(p.has("lite") && p.has("engine")), () => "lite and engine are both a verovio-url"],
	[(p) => !p.has("switch") || p.get("switch") === "off", () => "unknown switch"],
	[(p) => !p.has("preload") || PRELOADS.has(p.get("preload") ?? ""), () => "unknown preload"],
	[(p) => inRange(Number(p.get("count") ?? "1")), () => `count must be 1 to ${MAX_COUNT}`],
];

/** Why the query is refused, or null: only known parameters, a named engine and chart, a small count. */
function refusal(p: URLSearchParams): string | null {
	const failed = CHECKS.find(([ok]) => !ok(p));
	return failed ? failed[1](p) : null;
}

const attr = (name: string, value: string | null | undefined) =>
	value == null ? "" : ` ${name}="${escapeAttr(value)}"`;

/** The named lite copy's three attributes: its URL, its module digest and, if it has one, its wasm digest. */
function liteAttrs(name: string): string {
	const copy = LITE[name];
	if (!copy) return "";
	return (
		attr("verovio-url", copy.url) +
		attr("verovio-integrity", ENGRAVER_CDN_INTEGRITY) +
		attr("verovio-wasm-integrity", copy.wasmIntegrity)
	);
}

/** The element's attributes: `theme`, `preload` and `switch` as given, the named engine's verovio-url and the named digest, or a lite copy's. */
const attrsOf = (p: URLSearchParams) => {
	const q = (key: string) => p.get(key) ?? "";
	return (
		attr("theme", p.get("theme")) +
		attr("preload", p.get("preload")) +
		attr("switch", p.get("switch")) +
		attr("verovio-url", ENGINES[q("engine")]) +
		attr("verovio-integrity", DIGESTS[q("integrity")]) +
		attr("verovio-wasm-integrity", WASM_DIGESTS[q("wasmintegrity")]) +
		liteAttrs(q("lite"))
	);
};

/** The chart `chart` names, or the sixteen bars. */
const chartOf = (p: URLSearchParams) => CHARTS[p.get("chart") ?? ""] ?? CHART;

/** The i-th `<barmark-score>` of a page, with these attributes and chart. */
const scoreElement = (attrs: string, chart: string) => (i: number) =>
	`<barmark-score id="s${i}"${attrs}><script type="text/barmark">${chart}</script></barmark-score>`;

/**
 * `count` elements (1 to MAX_COUNT, default 1), each with `theme` and the
 * named `engine`'s verovio-url when given; under a scenario's `prefix`,
 * the element (and so its worker) loads from there.
 */
function scorePage(url: URL, prefix = ""): Response {
	const p = url.searchParams;
	const why = refusal(p);
	if (why) return new Response(why, { status: 400 });
	const one = scoreElement(attrsOf(p), chartOf(p));
	const count = Number(p.get("count") ?? "1");
	return html(elementScripts(prefix), Array.from({ length: count }, (_, i) => one(i)).join(""));
}

/** A server-drawn score, in `view` if given; with `element`, the element's script loads and takes it over. */
const serverPage = (url: URL) =>
	html(
		`<style>${fontFaceCss("/render/fonts/Edwin-Roman.otf")}</style>${url.searchParams.has("element") ? ELEMENT : ""}`,
		renderScoreHtml(CHART, { theme: "dark", view: viewOf(url.searchParams.get("view")) }),
	);

/*
 * The early pages: `<barmark-score>` defined before the parser reaches its
 * markup, for real. The response is written in chunks: the head, whose async
 * module imports the element and then asks for /early-ready/<token>; the
 * markup only once that request has come (or after EARLY_WAIT_MS); with
 * `hold`, the document's end only once the page asks for
 * /early-release/<token> (`window.release()`), so a test can look at the
 * page while it is still being parsed. A classic script before the markup
 * records whether the element was defined there (`window.definedAtMarkup`),
 * and one after each element records when its end tag was parsed and when
 * its grid, then its first bar, were first drawn (`window.marks[id]`).
 */
const EARLY_WAIT_MS = 10_000;
const waiting = new Map<string, () => void>();

/** A promise settled when `/early-<what>/<token>` is asked for, or after the wait. */
function heard(what: string, token: string, ms = EARLY_WAIT_MS): Promise<void> {
	return new Promise((resolve) => {
		const done = () => {
			waiting.delete(`${what}/${token}`);
			resolve();
		};
		waiting.set(`${what}/${token}`, done);
		setTimeout(done, ms);
	});
}

/** Answers `/early-ready/<token>` and `/early-release/<token>`, settling what waits on it. */
function early(req: Request): Response {
	const [, what, token] =
		/^\/early-(ready|release)\/([\w-]+)$/.exec(new URL(req.url).pathname) ?? [];
	waiting.get(`${what}/${token}`)?.();
	return new Response(null, { status: 204 });
}

/**
 * Called after each element's end tag: records when that was, then when its
 * grid and its first bar were first drawn (checked every task), in
 * `window.marks[id]`.
 */
const MARK = `<script>window.marks={};window.mark=(id)=>{const el=document.getElementById(id);const m={end:performance.now(),grid:null,bars:null};window.marks[id]=m;const look=()=>{const at=(s)=>el.shadowRoot?.querySelector(s)?performance.now():null;m.grid??=at(".bm-chart");m.bars??=at(".bm-bar");if(m.bars===null)setTimeout(look,0)};look()}</script>`;
/**
 * Counts, from the head on, each shadow root attached to a `<barmark-score>`
 * and each write of a whole root or grid inside one (`window.writes`):
 * a server-drawn root taken over has neither.
 */
const COUNT_WRITES = `<script>window.writes={attach:0,root:0,grid:0};(()=>{const a=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){if(this.localName==="barmark-score")writes.attach++;return a.call(this,o)};const hostOf=(n)=>n.getRootNode().host;for(const P of [Element.prototype,ShadowRoot.prototype]){const d=Object.getOwnPropertyDescriptor(P,"innerHTML");Object.defineProperty(P,"innerHTML",{...d,set(v){if(this instanceof ShadowRoot&&this.host.localName==="barmark-score")writes.root++;else if(this.classList?.contains("bms-grid")&&hostOf(this)?.localName==="barmark-score")writes.grid++;d.set.call(this,v)}})}})()</script>`;
const marked = (id: string, markup: string) =>
	`${markup}<script>window.mark(${JSON.stringify(id)})</script>`;

/** A server-drawn chart, with an id so a test and `window.marks` can name it. */
const drawn = (id: string, view: ScoreView = "grid") =>
	marked(
		id,
		renderScoreHtml(CHART, { theme: "dark", view }).replace(
			"<barmark-score",
			`<barmark-score id="${id}"`,
		),
	);

/** What each early page draws, by `kind`. */
const EARLY: Record<string, string> = {
	server: drawn("a"),
	"server-score": drawn("a", "score"),
	two: drawn("a") + drawn("b"),
	empty: marked("e", '<barmark-score id="e"></barmark-score>'),
	script: marked("c", scoreElement("", CHART)(0).replace('id="s0"', 'id="c"')),
	src: marked("c", '<barmark-score id="c" src="/chart.md"></barmark-score>'),
	text: marked(
		"c",
		`<barmark-score id="c"></barmark-score><script>document.getElementById("c").text=${JSON.stringify(CHART)}</script>`,
	),
	// Taken out of the page while it waits for a source; kept on window to look at.
	removed: `<barmark-score id="r"></barmark-score><script>window.removed=document.getElementById("r");window.removed.remove()</script>`,
};

/**
 * The `split` page: a server-drawn chart written up to its `</template>`,
 * the element defined only then (the head's module asks for
 * /early-go/<token>, answered once that part is written), and the rest, its
 * `<script type="text/barmark">` child, once it is. What the element held
 * when it was defined is `window.atDefine`.
 */
const SPLIT = drawn("a");
const SPLIT_AT = SPLIT.indexOf("</template>") + "</template>".length;
const gates = new Map<string, Promise<void>>();

/** Answers `/early-go/<token>` once the page's first part is written. */
const go = async (req: Request) => {
	const token = new URL(req.url).pathname.split("/").at(-1) ?? "";
	await gates.get(token);
	return new Response(null, { status: 204 });
};

/** The head's module: the element imported at once, or for `split` once the server says go. */
const defineScript = (token: string, split: boolean) =>
	split
		? `<script type="module" async>await fetch("/early-go/${token}");await import("/score/element.js");const el=document.getElementById("a");window.atDefine={root:!!el?.shadowRoot,script:!!el?.querySelector("script")};fetch("/early-ready/${token}")</script>`
		: `<script type="module" async>import "/score/element.js";fetch("/early-ready/${token}")</script>`;

function earlyPage(url: URL): Response {
	const p = url.searchParams;
	const kind = p.get("kind") ?? "";
	const split = kind === "split";
	const markup = split ? SPLIT : EARLY[kind];
	if (markup === undefined) return new Response("unknown kind", { status: 400 });
	const token = crypto.randomUUID();
	const encoder = new TextEncoder();
	const head = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{margin:1em}barmark-score{display:block}${fontFaceCss("/render/fonts/Edwin-Roman.otf")}</style><script type="importmap">${JSON.stringify({ imports: IMPORTS })}</script>${defineScript(token, split)}<script>window.release=()=>fetch("/early-release/${token}")</script>${COUNT_WRITES}${MARK}</head><body>`;
	const ready = heard("ready", token);
	const released = p.has("hold") ? heard("release", token, 30_000) : Promise.resolve();
	let open = () => {};
	gates.set(token, new Promise<void>((r) => (open = r)));
	const body = new ReadableStream<Uint8Array>({
		async start(controller) {
			controller.enqueue(encoder.encode(head));
			if (split) {
				controller.enqueue(encoder.encode(markup.slice(0, SPLIT_AT)));
				open();
				await ready;
				controller.enqueue(encoder.encode(markup.slice(SPLIT_AT)));
			} else {
				open();
				await ready;
				controller.enqueue(
					encoder.encode(
						`<script>window.definedAtMarkup=!!customElements.get("barmark-score")</script>${markup}`,
					),
				);
			}
			gates.delete(token);
			await released;
			controller.enqueue(encoder.encode("<p>end</p></body></html>"));
			controller.close();
		},
	});
	return new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
}

/*
 * The loading scenarios, a closed list: how each answers the lighter
 * build's .wasm beside its worker. `ok` serves it as application/wasm;
 * `nowasm` answers 404; `hang` never answers; `badwasm` serves it cut
 * short (an upload cut off: the magic bytes, then not enough to compile);
 * `plain` serves it as text/plain.
 */
const SCENARIOS = ["ok", "nowasm", "hang", "badwasm", "plain"] as const;
type Scenario = (typeof SCENARIOS)[number];

const STATIC: [string, string][] = [
	["/score/", "packages/score/dist/"],
	...SCENARIOS.map((s): [string, string] => [`/${s}/score/`, "packages/score/dist/"]),
	// element.js finds Edwin at ../../render/fonts/ from itself, as under node_modules/@barmark/.
	["/render/fonts/", "packages/render/fonts/"],
	["/render/", "packages/render/dist/"],
	["/barmark/", "packages/barmark/dist/"],
	["/fretboard/", "packages/fretboard/dist/"],
];

/** A file under the first STATIC directory whose prefix matches and that has it, or a 404. */
async function staticFile(req: Request): Promise<Response> {
	const { pathname } = new URL(req.url);
	for (const [prefix, dir] of STATIC) {
		if (!pathname.startsWith(prefix)) continue;
		const file = Bun.file(join(root, dir, pathname.slice(prefix.length)));
		if (await file.exists()) return new Response(file);
	}
	return new Response("not found", { status: 404 });
}

const verovio = join(root, "packages/score/node_modules/verovio/dist/verovio-module.mjs");
const gzipped = Bun.gzipSync(await Bun.file(verovio).bytes());
const JS = "text/javascript; charset=utf-8";

/** @barmark/engraver's compiled module and .wasm, or an exit saying how to get them. */
async function engraverDist(): Promise<{
	module: Uint8Array<ArrayBuffer>;
	wasm: Uint8Array<ArrayBuffer>;
}> {
	const dist = join(root, "packages/engraver/dist");
	const [module, wasm] = [
		Bun.file(join(dist, "verovio-module.mjs")),
		Bun.file(join(dist, "verovio-module.wasm")),
	];
	if (!((await module.exists()) && (await wasm.exists()))) {
		console.error(
			"packages/engraver/dist has no compiled module: run `cd packages/engraver && bun run compile`, or download CI's engraver-dist artifact",
		);
		process.exit(1);
	}
	return { module: await module.bytes(), wasm: await wasm.bytes() };
}

const engraver = await engraverDist();
/** The .wasm with its last byte flipped: the same size, another digest. */
const badWasm = engraver.wasm.slice();
badWasm[badWasm.length - 1] = (badWasm.at(-1) ?? 0) ^ 0xff;
/** The .wasm's first half: a plausible corruption, and one that cannot compile. */
const cutWasm = engraver.wasm.slice(0, Math.floor(engraver.wasm.length / 2));
const WASM = "application/wasm";
const engraverModule = () => new Response(engraver.module, { headers: { "content-type": JS } });

const WASM_ANSWERS: Record<Scenario, () => Response | Promise<Response>> = {
	ok: () => new Response(engraver.wasm, { headers: { "content-type": WASM } }),
	nowasm: () => new Response("not found", { status: 404 }),
	// A promise that never settles: the request is never answered.
	hang: () => new Promise<Response>(() => {}),
	badwasm: () => new Response(cutWasm, { headers: { "content-type": WASM } }),
	plain: () => new Response(engraver.wasm, { headers: { "content-type": "text/plain" } }),
};

/** Each scenario's page, worker and .wasm, under `/<scenario>/`; only `hang`'s worker differs. */
const scenarioRoutes = Object.fromEntries(
	SCENARIOS.flatMap((s) => [
		[`/${s}/score`, (req: Request) => scorePage(new URL(req.url), `/${s}`)],
		[
			`/${s}/score/worker.js`,
			new Response(s === "hang" ? hang : worker, { headers: { "content-type": JS } }),
		],
		[`/${s}/score/verovio-module.wasm`, WASM_ANSWERS[s]],
	]),
);

const server = Bun.serve({
	// Loopback only: nothing off this machine needs the suite's pages.
	hostname: "127.0.0.1",
	port: Number(process.env.PORT ?? 5261),
	// No idle timeout: Bun's default (10 s) would close `hang`'s unanswered request.
	idleTimeout: 0,
	routes: {
		"/score": (req) => scorePage(new URL(req.url)),
		"/server": (req) => serverPage(new URL(req.url)),
		"/early": (req) => earlyPage(new URL(req.url)),
		"/early-ready/:token": early,
		"/early-go/:token": go,
		"/early-release/:token": early,
		"/chart.md": () => new Response(CHART, { headers: { "content-type": "text/markdown" } }),
		"/score/worker.js": new Response(worker, { headers: { "content-type": JS } }),
		// The package's own copy, the lighter build, asks for this beside the worker: the `ok` answer.
		"/score/verovio-module.wasm": WASM_ANSWERS.ok,
		...scenarioRoutes,
		"/verovio/verovio-module.mjs": () =>
			new Response(Bun.file(verovio), { headers: { "content-type": JS } }),
		"/verovio-gz/verovio-module.mjs": () =>
			new Response(gzipped, { headers: { "content-type": JS, "content-encoding": "gzip" } }),
		"/engraver/ok/verovio-module.mjs": engraverModule,
		"/engraver/ok/verovio-module.wasm": () =>
			new Response(engraver.wasm, { headers: { "content-type": WASM } }),
		"/engraver/badwasm/verovio-module.mjs": engraverModule,
		"/engraver/badwasm/verovio-module.wasm": () =>
			new Response(badWasm, { headers: { "content-type": WASM } }),
		// No .wasm beside it: the request falls through to a 404.
		"/engraver/nowasm/verovio-module.mjs": engraverModule,
		"/verovio-gz-cors/verovio-module.mjs": () =>
			new Response(gzipped, {
				headers: {
					"content-type": JS,
					"content-encoding": "gzip",
					"access-control-allow-origin": "*",
				},
			}),
	},
	fetch: staticFile,
});
console.log(`score suite pages on ${server.url}`);
