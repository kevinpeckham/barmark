/**
 * Serves the browser suite's pages: charts rendered by renderChart on a
 * plain page and on a hostile one, and the <barmark-chart> element loading
 * the built packages through an import map.
 *
 *   bun packages/render/browser/server.ts   (PORT, default 5260)
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	fontFaceCss,
	type RenderOptions,
	renderChart,
	renderChartUnwrapped,
	stylesheet,
} from "../src/index.js";
import { SYSTEM_FIT_CSS, SYSTEM_WRAP_CSS } from "../src/styles.js";
import { AMAZING_GRACE, EAT_ALL_THE_CLOCKS, EXAMPLE } from "../tests/fixtures.js";
import { MORNING_SONG } from "../tests/morning-song.js";

const PEACEFUL_DREAMS = readFileSync(
	join(import.meta.dir, "../../../examples/peaceful-dreams.chart.md"),
	"utf8",
);
const root = join(import.meta.dir, "../../..");
const LONG_TEXT =
	"A long performance note that goes on and on for quite a while, longer than any phone is wide, and then some more words";
const WIDE_BARS = [
	"Am7(b5)/G D7(b9)/F#",
	"Gm7/F C7(b9)/E",
	"F#m7(b5)/E Bbmaj7/F",
	"G7 C6/G",
	"Cmaj9 Fmaj9",
	"Dm11 G13",
	"Ebmaj7(#11) Abmaj7",
	"Db9 C6/9",
];
/** Seventeen of the wide bars, from the `from`th on. */
const seventeen = (from: number) =>
	Array.from({ length: 17 }, (_, i) => WIDE_BARS[(i + from) % WIDE_BARS.length]).join(" | ");
const CHARTS: Record<string, string> = {
	example: EXAMPLE,
	busy: "# Busy\n## A\n| Am7(b5)/G D7(b9)/F# Gm7/F C7(b9)/E |\n| {Db1 F1 Ab1 C2 Eb2} {Db1 F1 Ab1 C2 Eb2} |\n| D_E_F#m_G_A_B_C D_E_F#m_G_A_B_C |\n| F#m7(b5)/E F#m7(b5)/E F#m7(b5)/E F#m7(b5)/E |",
	triplets: "# Triplets\n| C D_E_F | A_B_C_D_E_F_G_A_B_C_D_E | G |",
	layout:
		"# Layout\nkey: G, time: 4/4\n\n## Verse\n| G | D7sus4 | {E1} | {C3 G3 E4} |\nWalking down the line\n### Watch for the cutoff\n| N.C. | C D_E_F | [2/4] G | G |\ntime: 3/4, tempo: 120\n| Am | D | ? | x2\n## Verse ->",
	rit: "tempo: 145\n## Outro\n| D5 | % |\ntempo: rit. to 90\n| D5 | % |",
	parts: MORNING_SONG,
	lead: AMAZING_GRACE,
	spoken:
		"# Spoken\n| Am7 | D9 |\nlyrics: | I_got roll-_in' on_the / | beat_and -- I_keep it_up |\n",
	verses:
		"# Rows\ntime: 4/4\n## Verse\n| C | F | G | C |\nlyrics: | Down / by the | riv- / er | wait- / ing | / |\n| Am | F | G | C |\nlyrics 1: | morn- / ing | comes / a- | gain / to | me |\nlyrics 2: | eve- / ning | falls / up- | on / the | sea |\n",
	piano:
		"# Piano\npart: Pno = Piano\npart: Bs = Bass\n## A\nPno.RH | +G{B3 D4 G4} / C._D / | *C{C4 E4 G4} |\nPno.LH | {G2} / / / | {C3} |\nBs | {G1} | {C2} |\n| G | C |",
	pianoAlone:
		"# Piano Alone\npart: Pno = Piano\nPno.RH | +G{B3 D4 G4} / C._D / | *C |\nPno.LH | {G2} / / / | {C3} |",
	columns:
		"# Columns\n## A\n| G7 | G7 C6/G Bbmaj7/F Fmaj9 | C | F |\n| C | F | G | C |\n## B\n|: C | D |\n|1 E | F :|\n|2 G | % |\n| C | CM7 |\n| E :| F |\n| A | B | C | D | E | F | G | A |\n",
	peaceful: PEACEFUL_DREAMS,
	// A note set at the twelfth fret: a fret number, and a barre across it.
	high: "# High\n| {E3 B3 E4 G#4 B4 E5} |\n",
	// Played numbers: a vamp, then rows played eight times and three times, past bar 100.
	played:
		"# Played\n## Vamp x ...\n| D | A |\nFade on cue\ntempo: 100\n## Long x8\n| C | F | G | A | B | C |\n| D | E | F | G | A | B |\n## Three x3\n| C | F |\n",
	playedParts:
		"# Played Parts\npart: Gtr = Guitar\npart: Bs = Bass\n## Vamp x ...\nGtr | D | A |\nBs | {D2} | {A1} |\n## Long x8\n| C | F | G | A | B | C |\n| D | E | F | G | A | B |\n## Three x3\nGtr | C | F |\nBs | {C2} | {F1} |\n",
	// Plain four-bar rows played three times, with and without a vamp before them: a wide played gutter.
	wrapVamp:
		"# Wrap\n## Intro x ...\n| C |\n## A x 3\n| C | F | G | Am |\n| Dm | G | C | C |\n## B x 3\n| F | G | C | Am |\n| F | G | C | C |\n",
	wrapPlain:
		"# Wrap\n## A x 3\n| C | F | G | Am |\n| Dm | G | C | C |\n## B x 3\n| F | G | C | Am |\n| F | G | C | C |\n",
	// The same with part labels: a system in the intro gives every row the label column, and the
	// sections' tutti rows are measured for their fit (a system's rows are not).
	wrapParts:
		"# Wrap\npart: Gtr = Guitar\npart: Bs = Bass\n## Intro x ...\nGtr | C |\nBs | {C2} |\n## A x 3\n| C | F | G | Am |\n| Dm | G | C | C |\n## B x 3\n| F | G | C | Am |\n| F | G | C | C |\n",
	// A section made only of systems whose bars hold long chords: wider than a phone or a narrow column.
	wideParts:
		"# Wide Parts\npart: Gtr = Guitar\npart: Pno = Piano\n## A\nGtr | Am7(b5)/G D7(b9)/F# | Gm7/F C7(b9)/E | F#m7(b5)/E Bbmaj7/F | G7 C6/G |\nPno | Cmaj9 Fmaj9 | Dm11 G13 | Ebmaj7(#11) Abmaj7 | Db9 C6/9 |\n",
	// Spanning lines (a text line, a note, a directive, an unreadable row) in a section holding a system.
	textSystem: `# Text\npart: Gtr = Guitar\npart: Pno = Piano\n## A\nGtr | C | F |\nPno | Am | Dm |\n${LONG_TEXT}\n`,
	noteSystem: `# Note\npart: Gtr = Guitar\npart: Pno = Piano\n## A\nGtr | C | F |\nPno | Am | Dm |\n### ${LONG_TEXT}\n`,
	spanSystem: `# Spans\npart: Gtr = Guitar\npart: Pno = Piano\n## A\nGtr | C | F |\nPno | Am | Dm |\ntime: 3/4, tempo: 120, key: Eb minor, feel: swing 62%\n| E :| F | G | A | B | C | D | E | F | G | A | B | C | D |\n### ${LONG_TEXT}\n`,
	// An unreadable part row inside a system, beside a long text line.
	errorPartSystem: `# T\npart: Gtr = Guitar\npart: Pno = Piano\n## A\nGtr | C | F |\nPno | E :| F | G | A | B | C | D | E | F | G | A | B | C | D | E | F | G | A | B | C | D |\n${LONG_TEXT}\n`,
	// A wide system with a repeat count: its spoken count is an absolutely placed span after the bars.
	repeatSystem:
		"# T\npart: Gtr = Guitar\npart: Pno = Piano\n## A\nGtr |: Am7(b5)/G D7(b9)/F# | Gm7/F C7(b9)/E | F#m7(b5)/E Bbmaj7/F | G7 C6/G :| x3\nPno |: Cmaj9 Fmaj9 | Dm11 G13 | Ebmaj7(#11) Abmaj7 | Db9 C6/9 :| x3\n",
	// A plain row as wide as a system in the same section: the section wraps by its plain row.
	mixed:
		"# Mixed\npart: Gtr = Guitar\npart: Pno = Piano\n## A\n| Am7(b5)/G D7(b9)/F# | Gm7/F C7(b9)/E | F#m7(b5)/E Bbmaj7/F | G7 C6/G |\nGtr | Am7(b5)/G D7(b9)/F# | Gm7/F C7(b9)/E | F#m7(b5)/E Bbmaj7/F | G7 C6/G |\nPno | Cmaj9 Fmaj9 | Dm11 G13 | Ebmaj7(#11) Abmaj7 | Db9 C6/9 |\n",
	// Three parts in a system wider than a phone: a tutti row over it and under it, a push, repeat
	// signs, lyrics under the system, and two endings, each a system of its own.
	threeParts:
		"# Features\npart: Gtr = Guitar\npart: Pno = Piano\npart: Bs = Bass\nkey: C, time: 4/4\n## A\n| C | F | G | C |\nGtr |: Am7(b5)/G <D7(b9)/F# | Gm7/F C7(b9)/E | F#m7(b5)/E Bbmaj7/F | G7 C6/G |\nPno |: Cmaj9 Fmaj9 | Dm11 G13 | Ebmaj7(#11) Abmaj7 | Db9 C6/9 |\nBs |: {C2} | {D2} | {F2} | {G2} |\nlyrics: | Some words here | and more words | sung along now | to the end |\nGtr |1 Am7(b5)/G D7(b9)/F# | Gm7/F C7(b9)/E :|\nPno |1 Cmaj9 Fmaj9 | Dm11 G13 :|\nBs |1 {C2} | {D2} :|\nGtr |2 F#m7(b5)/E Bbmaj7/F | G7 C6/G |\nPno |2 Ebmaj7(#11) Abmaj7 | Db9 C6/9 |\nBs |2 {F2} | {G2} |\n| C | % | G | C |\n",
	// A system with one bar wider than a phone: wrapped to a bar a line, that bar still scrolls.
	wideBar:
		"# Wide Bar\npart: Gtr = Guitar\npart: Pno = Piano\n## A\nGtr | Am7(b5)/G D7(b9)/F# Gm7/F C7(b9)/E F#m7(b5)/E Bbmaj7/F | C |\nPno | Cmaj9 | F |\n",
	// Seventeen wide bars played three times: the last line is short, and the count follows its last bar.
	seventeenWide: `# 17w\npart: Gtr = Guitar\npart: Pno = Piano\n## A\nGtr |: ${seventeen(0)} :| x3\nPno |: ${seventeen(3)} :| x3\n`,
	// Chord notes: bars of several chords, a bar of nothing with notes (holds, N.C., a note set), a long chord at a row's end.
	notes:
		"# Notes\n## A\n| C7 / F/A G | / N.C. {C4 E4 G4} / | Am7 | Cm13 Bb7(#9,b13) |\n| D | E | F | G |",
	// A busy first row with no title or heading above it; a bar of eight long chords.
	topBusy: "| Am7(b5)/G D7(b9)/F# Gm7/F C7(b9)/E |\n| C |",
	narrow: "| C | C13(#11) C13(#11) C13(#11) C13(#11) C13(#11) C13(#11) C13(#11) C13(#11) |\n| C |",
	long: "# Long\n## A\n| A | B | C | D | E | F | G | A | B | C | D | E |\n| A / B / | C / D / | E / F / | G / A / | B / C / | D / E / |",
	// Wrapped lines: rows that break evenly on a phone, each later line numbered by its first bar.
	four: "# Four\n| C | F | G | Am |\n",
	eight: "# Eight\n| C | F | G | Am | Dm | G | C | E |\n",
	// A cell between bars: the bars' numbers are not their cells' indexes.
	jump: "# Jump\n| C | Segno | D | E | F | D.S. |\n",
	// Played three times: each bar's played numbers.
	thrice: "# Thrice\n## A x3\n| C | F | G | Am |\n",
	// Rehearsal marks between bars, drawn in their own type.
	marks: "# Marks\n| C | F | @B | G | Am | @C | Dm | G | ... | C |\n",
	// A repeat count after the last bar.
	counted: "# Counted\n|: C | F | G | Am :| x2\n",
	greensleeves: readFileSync(
		join(import.meta.dir, "../../../examples/greensleeves.chart.md"),
		"utf8",
	),
	// One bar wider than a phone at large text.
	longBar:
		"# Long\n| Am7(b5)/G D7(b9)/F# Gm7/F C7(b9)/E F#m7(b5)/E Bbmaj7/F G7 C6/G |\n| C | F |\n",
};
const HOSTILE = `*{margin:2em!important;padding:0!important;font-family:"Comic Sans MS",cursive!important;line-height:3!important}
sup{vertical-align:top}div{color:red}
body{background:#000;color:#0f0;letter-spacing:.2em;word-spacing:1em;font-style:italic;font-weight:700;text-transform:uppercase;text-indent:3em;text-shadow:0 0 2px red}`;

const page = (head: string, body: string) =>
	new Response(
		`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${fontFaceCss("/fonts/Edwin-Roman.otf")}</style>${head}</head><body>${body}</body></html>`,
		{ headers: { "content-type": "text/html; charset=utf-8" } },
	);

/** The page's own CSS: the hostile rules, or plain margins plus any `css` parameter. */
const pageStyle = (p: URLSearchParams, hostile: boolean) =>
	hostile ? HOSTILE : `body{margin:2em}barmark-chart{margin:2em}${p.get("css") ?? ""}`;

/**
 * With a width, the plain page puts the chart exactly where the hostile
 * page's margins (2em on html, body, the wrapper and the chart) put it, so
 * their screenshots can be compared pixel for pixel.
 */
function placed(charts: string, width: number, hostile: boolean): { css: string; body: string } {
	if (!width) return { css: "", body: charts };
	if (hostile) return { css: "", body: `<div style="width:${width}px">${charts}</div>` };
	return {
		css: "barmark-chart{margin:0}",
		body: `<div style="position:absolute;left:128px;top:64px;width:${width - 64}px">${charts}</div>`,
	};
}

const param = (p: URLSearchParams, name: string, fallback: string) => p.get(name) ?? fallback;
/** `numbers=off` hides the bar numbers, `numbers=played` counts in play order. */
const numbersOf = (p: URLSearchParams): boolean | "played" =>
	p.get("numbers") === "played" ? "played" : p.get("numbers") !== "off";

/**
 * `before`: the chart as it was drawn before the system rules that scroll a
 * wide system (the same markup, without them); `unwrapped`: as it was drawn
 * before a system wrapped as a whole (without the wrap's rules, its
 * attributes then select nothing). A chart that does not carry the rules is
 * an error, not a silent copy.
 */
function drawnAs(p: URLSearchParams, html: string): string {
	const without = (name: string, rules: string, from: string) => {
		if (!p.has(name)) return from;
		if (!from.includes(rules)) throw new Error(`${name}: the rules are not in the markup`);
		return from.replace(rules, "");
	};
	return without("unwrapped", SYSTEM_WRAP_CSS, without("before", SYSTEM_FIT_CSS, html));
}

/** `diagrams=guitar`, `hand=left` and `notes`: what the page draws for each chord. */
const chordOptions = (p: URLSearchParams): RenderOptions => ({
	...(p.get("diagrams") === "guitar" ? { chordDiagrams: "guitar" as const } : {}),
	...(p.get("hand") === "left" ? { diagramHand: "left" as const } : {}),
	...(p.has("notes") ? { chordNotes: true } : {}),
});

/** A chart of the repository's own, by its name: `examples/<name>.chart.md`, else MusicXML's fixture. */
const repoChart = (name: string) => {
	if (!/^[a-z-]+$/.test(name)) return "";
	for (const dir of ["../../../examples", "../../musicxml/tests/fixtures"])
		try {
			return readFileSync(join(import.meta.dir, dir, `${name}.chart.md`), "utf8");
		} catch {}
	return "";
};

const ELEMENT = `<script type="importmap">{"imports":{"barmark":"/barmark/index.js","@barmark/fretboard":"/fretboard/index.js"}}</script>
<script type="module" src="/render/element.js"></script>`;

function chartPage(url: URL, hostile: boolean): Response {
	const p = url.searchParams;
	const options: RenderOptions = {
		theme: param(p, "theme", "auto") as NonNullable<RenderOptions["theme"]>,
		rehearsalLetters: p.has("letters"),
		diagnostics: p.has("diagnostics"),
		barNumbers: numbersOf(p),
		wrap: p.get("wrap") !== "off",
		// Passed through as given, so a page can check that an unknown value falls back to shared.
		columns: p.get("columns") as NonNullable<RenderOptions["columns"]>,
		...chordOptions(p),
	};
	// `text`: charts given in the address, each drawn in turn, for the tests that walk many rows.
	// `file`: a chart of the repository's own by name (`examples/` or MusicXML's fixtures), as `text` is.
	const given = [...p.getAll("text"), ...p.getAll("file").map(repoChart)];
	const chart = CHARTS[param(p, "chart", "example")] ?? "";
	const drawn = given.length
		? given.map((t) => renderChart(t, options)).join("")
		: renderChart(chart, options);
	const charts = drawnAs(p, drawn).repeat(Number(param(p, "count", "1")));
	const { css, body } = placed(charts, Number(param(p, "width", "0")), hostile);
	// `element`: the element's script loads too, and takes the charts drawn on the server over.
	const script = p.has("element") ? ELEMENT : "";
	return page(`<style>${pageStyle(p, hostile)}${css}</style>${script}`, body);
}

/** A chart's bare markup in the page's own DOM, under the exported stylesheet, with the chart's options. */
function lightPage(url: URL): Response {
	const p = url.searchParams;
	const chart = CHARTS[param(p, "chart", "example")] ?? "";
	const options: RenderOptions = {
		barNumbers: numbersOf(p),
		columns: p.get("columns") === "row" ? "row" : "shared",
	};
	return page(
		`<style>${stylesheet}body{margin:2em}</style>`,
		`<div id="light">${renderChartUnwrapped(chart, options)}</div>`,
	);
}

function elementPage(): Response {
	return page(
		ELEMENT,
		`<barmark-chart id="inline"><script type="text/barmark">
			## Verse
			| D | A |
		</script></barmark-chart>
		<barmark-chart id="remote" src="/example.chart.md" rehearsal-letters></barmark-chart>
		<barmark-chart id="missing" src="/nope.chart.md"></barmark-chart>
		<barmark-chart id="page" src="/eat.chart.md"></barmark-chart>
		<div id="narrow" style="width:260px"><barmark-chart id="scroller"><script type="text/barmark">
			# Wide
			part: Gtr = Guitar
			part: Bs = Bass
			## A
			Gtr | Am7(b5)/G D7(b9)/F# Gm7/F C7(b9)/E | C |
			Bs | {C2} | {G1} |
		</script></barmark-chart></div>
		<div id="roomy" style="width:1600px">${renderChart("# Wide\npart: Gtr = Guitar\npart: Bs = Bass\n## A\nGtr | Am7(b5)/G D7(b9)/F# Gm7/F C7(b9)/E | C |\nBs | {C2} | {G1} |").replace("<barmark-chart", '<barmark-chart id="serverWide"')}</div>
		${renderChart("## Verse\n| D | A |").replace("<barmark-chart", '<barmark-chart id="server"')}
		${renderChart("## Verse\n| D | A |", { theme: "dark", rehearsalLetters: true }).replace("<barmark-chart", '<barmark-chart id="styled"')}
		${renderChart("## A\n| G7 C6/G Bbmaj7/F Fmaj9 | C |\n| C | F |").replace("<barmark-chart", '<barmark-chart id="columns"')}
		<barmark-chart id="played" bar-numbers="played"><script type="text/barmark">
			${CHARTS.played?.replaceAll("\n", "\n\t\t\t")}
		</script></barmark-chart>
		${renderChart("|: D | A :|", { barNumbers: "played" }).replace("<barmark-chart", '<barmark-chart id="serverPlayed"')}
		<barmark-chart id="diagrams"><script type="text/barmark">
			## Verse
			| C | Am | G |
		</script></barmark-chart>
		<barmark-chart id="notes" chord-notes><script type="text/barmark">
			| C7 F | / |
		</script></barmark-chart>
		<div id="shadowHost"></div>
		<script type="module">
			const root = document.querySelector("#shadowHost").attachShadow({ mode: "open" });
			root.innerHTML = '<barmark-chart id="nested" chord-notes></barmark-chart>';
			root.querySelector("barmark-chart").text = "| C7 F | / |";
		</script>
		<barmark-chart id="early"></barmark-chart>
		<script>document.querySelector("#early").text = "## Early\\n| E |";</script>
		<textarea id="editor"></textarea>
		<barmark-chart id="typed"></barmark-chart>
		<script>
			const typed = document.querySelector("#typed");
			document.querySelector("#editor").addEventListener("input", (e) => { typed.text = e.target.value; });
		</script>`,
	);
}

const STATIC: [string, string][] = [
	["/render/", "packages/render/dist/"],
	["/barmark/", "packages/barmark/dist/"],
	["/fretboard/", "packages/fretboard/dist/"],
	["/fonts/", "packages/render/fonts/"],
];

/** The streamed pages waiting for their element to be defined, by the page's `id`. */
const waiting = new Map<string, () => void>();

/**
 * A server-drawn chord-notes chart streamed in two parts: the element's
 * script first (async, so it runs while the page is still being parsed),
 * then, only once that script has defined the element and called `/go`, the
 * rest. `split=before` holds back the whole chart; `split=mid` sends the
 * chart up to its fourth bar first, so the element is defined while its
 * shadow root is half parsed.
 */
function streamPage(url: URL): Response {
	const id = url.searchParams.get("id") ?? "";
	const chart = renderChart(CHARTS.notes ?? "", { chordNotes: true });
	const bar = '<div class="bm-bar"';
	const cut = url.searchParams.get("split") === "mid" ? chart.split(bar, 4).join(bar).length : 0;
	const head = `<!doctype html><html><head><meta charset="utf-8"><style>${fontFaceCss("/fonts/Edwin-Roman.otf")}</style><script type="importmap">{"imports":{"barmark":"/barmark/index.js","@barmark/fretboard":"/fretboard/index.js"}}</script>
<script type="module" async>await import("/render/element.js"); await customElements.whenDefined("barmark-chart"); fetch("/go?id=${encodeURIComponent(id)}");</script></head><body><button id="before">before</button>`;
	const tail = `<button id="after">after</button></body></html>`;
	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		async start(controller) {
			// Padded past the parser's first chunk, so it parses what it has before the rest arrives.
			controller.enqueue(encoder.encode(`${head}${chart.slice(0, cut)}<!--${" ".repeat(4096)}-->`));
			await new Promise<void>((go) => waiting.set(id, go));
			controller.enqueue(encoder.encode(chart.slice(cut) + tail));
			controller.close();
		},
	});
	return new Response(stream, { headers: { "content-type": "text/html; charset=utf-8" } });
}

const ROUTES: Record<string, (url: URL) => Response> = {
	"/stream": (url) => streamPage(url),
	"/go": (url) => {
		const id = url.searchParams.get("id") ?? "";
		waiting.get(id)?.();
		waiting.delete(id);
		return new Response("ok");
	},
	"/chart": (url) => chartPage(url, false),
	"/hostile": (url) => chartPage(url, true),
	"/element": () => elementPage(),
	"/light": (url) => lightPage(url),
	"/example.chart.md": () => new Response(EXAMPLE),
	"/eat.chart.md": () => new Response(EAT_ALL_THE_CLOCKS),
};

const notFound = () => new Response("not found", { status: 404 });

async function staticFile(pathname: string): Promise<Response> {
	const match = STATIC.find(([prefix]) => pathname.startsWith(prefix));
	if (!match) return notFound();
	const file = Bun.file(join(root, match[1], pathname.slice(match[0].length)));
	return (await file.exists()) ? new Response(file) : notFound();
}

const server = Bun.serve({
	// Loopback only: nothing off this machine needs the suite's pages.
	hostname: "127.0.0.1",
	port: Number(process.env.PORT ?? 5260),
	fetch(req) {
		const url = new URL(req.url);
		return ROUTES[url.pathname]?.(url) ?? staticFile(url.pathname);
	},
});
console.log(`browser suite pages on ${server.url}`);
