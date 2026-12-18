import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { chartHtml, scoreHtml } from "../src/lib/chart.ts";

/** The drawn chart's own element, and one told not to wrap (the stylesheet names `data-wrap` too). */
const CHART = /<div class="bm-chart"[^>]*>/;
const UNWRAPPED = /<div class="bm-chart"[^>]*data-wrap/;

// The ratio is of alternated best-of-three timings; the timeout only keeps a loaded machine from
// cutting a run short.
const TIMEOUT = 60_000;

/**
 * How much longer a 2,000-line paste renders than a 200-line one. Both warm
 * up, then the runs alternate, so a burst of load falls on both alike, and
 * a small run renders ten times, so both runs last about as long (the
 * repository's `test-support/growth.ts`, which the site can't import). The
 * small run is floored at 5 ms, so a quick one can't blow the ratio up.
 */
function pasteGrowth(): number {
	const [small, large] = [200, 2000].map((lines) => "| D | G |\n".repeat(lines)) as [
		string,
		string,
	];
	const time = (text: string, calls = 1) => {
		const start = performance.now();
		for (let k = 0; k < calls; k++) chartHtml(text);
		return performance.now() - start;
	};
	time(small);
	time(large);
	let [smallMs, largeMs] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
	for (let run = 0; run < 3; run++) {
		smallMs = Math.min(smallMs, time(small, 10));
		largeMs = Math.min(largeMs, time(large));
	}
	return (largeMs * 10) / Math.max(smallMs, 5);
}

const demo = await Bun.file(
	join(import.meta.dir, "../src/lib/examples/peaceful-dreams.chart.md"),
).text();
/** A lead sheet: chords on Vox, the tune on Vox.Mel, two verses of words. */
const leadSheet = await Bun.file(
	join(import.meta.dir, "../src/lib/examples/amazing-grace.chart.md"),
).text();
/** Chord names and syllables a lead sheet's grid must still draw without its melody. */
const CHORDS = ["G7", "Em", "D7"];
/** Amazing Grace's chord symbols: one a bar, two in the bars of G and G7. */
const CHORD_COUNT = 18;
const WORDS = [
	"maz",
	"grace",
	"wretch",
	"once",
	"blind",
	"see",
	"Twas",
	"taught",
	"fears",
	"hour",
	"first",
];
/** The grid's chord names (not a melody's pitch names), and its syllables. */
const drawn = (html: string) => ({
	// Chord symbols (a melody note is "bm-chord bm-pitch"), and the grid's text without its tags.
	// Not the copies in a bar's chord-notes box, each the first thing in its `bm-bar-note`.
	chords: html.match(/(?<!<span class="bm-bar-note">)<span class="bm-chord"/g)?.length ?? 0,
	text: html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, ""),
	// A melody note's class; the stylesheet names `.bm-pitch` too, which is not a note.
	pitches: html.match(/class="[^"]*\bbm-pitch\b/g)?.length ?? 0,
	syllables: html.match(/class="bm-syllable"/g)?.length ?? 0,
});

describe("chartHtml", () => {
	test("an empty source is an empty chart, not an exception", () => {
		expect(chartHtml("")).toStartWith("<barmark-chart");
	});
	test("the text is escaped, never markup", () => {
		const html = chartHtml("# A & <b>\n| D |");
		expect(html).toContain("A &amp; &lt;b&gt;");
		expect(html).not.toContain("<b>");
	});
	test("a chart can leave out bar numbers", () => {
		const host = (html: string) => html.slice(0, html.indexOf(">") + 1);
		expect(host(chartHtml("| C |", { barNumbers: false }))).toContain('bar-numbers="off"');
		expect(host(chartHtml("| C |"))).not.toContain("bar-numbers");
	});
	test("charts wrap: a section or a system wider than its box breaks onto more lines", () => {
		const html = chartHtml("| C |");
		expect(html.slice(0, html.indexOf(">") + 1)).not.toContain("wrap");
		expect(html).toMatch(CHART);
		expect(html).not.toMatch(UNWRAPPED);
	});
	test("charts use the dark palette", () => {
		expect(chartHtml(demo)).toContain('data-theme="dark"');
	});
	test("a chart is drawn for the dark page unless it asks for a light panel; a score may open in the score", () => {
		expect(chartHtml(demo, { theme: "light" })).toMatch(/<barmark-chart[^>]* theme="light"/);
		expect(chartHtml(demo)).toMatch(/<barmark-chart[^>]* theme="dark"/);
		const light = scoreHtml(demo, { theme: "light", view: "score" });
		expect(light).toMatch(/<barmark-score[^>]* theme="light"/);
		expect(light).toMatch(/<barmark-score[^>]* view="score"/);
		expect(scoreHtml(demo)).not.toMatch(/<barmark-score[^>]* view=/);
		// A page that draws its own Grid / Score switch turns the element's off.
		expect(scoreHtml(demo, { ownSwitch: false })).toMatch(/<barmark-score[^>]* switch="off"/);
		expect(scoreHtml(demo)).not.toMatch(/<barmark-score[^>]* switch=/);
		expect(scoreHtml(demo)).toMatch(/<barmark-score[^>]* theme="dark"/);
	});
	test("a chart can open with its guitar diagrams, one for each distinct chord; without the flag it has none", () => {
		const host = (html: string) => html.slice(0, html.indexOf(">") + 1);
		const html = chartHtml("| C | Am | C |", { chordDiagrams: true });
		expect(host(html)).toContain('chord-diagrams="guitar"');
		expect(html).toContain('class="bm-diagrams"');
		expect(html).toContain('aria-label="C: muted, 3, 2, open, 1, open"');
		expect(html.match(/part="diagram"/g)?.length).toBe(2);
		for (const plain of [chartHtml("| C | Am |"), chartHtml("| C |", { chordDiagrams: false })]) {
			expect(host(plain)).not.toContain("chord-diagrams");
			expect(plain).not.toContain(`class="bm-diagrams"`);
		}
	});
	test("every chart shows its chords' notes: chartHtml and scoreHtml's grid carry chord-notes", () => {
		const host = (html: string) => html.slice(0, html.indexOf(">") + 1);
		for (const html of [
			chartHtml("| C7 / F/A G |"),
			chartHtml("| C7 |", { theme: "light", chordDiagrams: true, barNumbers: false }),
			scoreHtml("| C7 / F/A G |"),
			scoreHtml("| C7 |", { theme: "light", ownSwitch: false, view: "score" }),
		]) {
			expect(host(html)).toMatch(/ chord-notes[ =>]/);
			// The bar with chords is a tab stop, named by its spoken sentence and described by its
			// chords' notes. (In a browser the element's script then makes a chart one tab stop.)
			expect(html).toMatch(
				/tabindex="0" role="group" aria-labelledby="[^"]+-name" aria-describedby="/,
			);
		}
	});
	test("a chart can leave a lead sheet's melody out of the grid: chords and words stay", () => {
		const host = (html: string) => html.slice(0, html.indexOf(">") + 1);
		const off = chartHtml(leadSheet, { melody: false });
		expect(host(off)).toContain('melody="off"');
		const shown = drawn(off);
		expect(shown.pitches).toBe(0);
		expect(shown.chords).toBe(CHORD_COUNT);
		for (const c of CHORDS) expect(shown.text).toContain(c);
		for (const w of WORDS) expect(shown.text).toContain(w);
		// Both verses, 28 syllables each, as with the melody.
		expect(shown.syllables).toBe(drawn(chartHtml(leadSheet)).syllables);
		// Without the option the melody is drawn and the markup is as before.
		const on = chartHtml(leadSheet);
		expect(host(on)).not.toContain("melody");
		expect(drawn(on).pitches).toBeGreaterThan(30);
		expect(chartHtml(leadSheet, { melody: true })).toBe(on);
		expect(chartHtml(demo, { melody: true })).toBe(chartHtml(demo));
	});
	test("sections are lettered A, B, C in play order", () => {
		expect(chartHtml(demo)).toContain('<span class="bm-rehearsal"');
	});
	test(
		"a 2,000-line paste renders in time linear in its length",
		() => {
			// Ten times the lines: linear is ten times as long, quadratic a hundred.
			expect(pasteGrowth()).toBeLessThan(30);
		},
		TIMEOUT,
	);
});

describe("scoreHtml", () => {
	test("is a <barmark-score> with the grid drawn and the Grid / Score switch, Grid checked", () => {
		const html = scoreHtml(demo);
		expect(html).toStartWith("<barmark-score");
		expect(html).toContain('<template shadowrootmode="open">');
		expect(html).toContain('role="radiogroup" aria-label="View"');
		expect(html).toContain('data-view="grid" aria-checked="true"');
		expect(html).toContain("Peaceful Dreams");
	});
	test("draws the grid as chartHtml does: dark, lettered, wrapping", () => {
		const html = scoreHtml(demo);
		const host = html.slice(0, html.indexOf(">") + 1);
		expect(host).not.toContain("wrap");
		expect(html).toMatch(CHART);
		expect(html).not.toMatch(UNWRAPPED);
		expect(host).toContain('theme="dark"');
		expect(html).toContain('data-theme="dark"');
		expect(html).toContain('<span class="bm-rehearsal"');
		expect(scoreHtml("| C |", { barNumbers: false })).toContain('bar-numbers="off"');
	});
	test("carries the chart's text, escaped so it can't end its script", () => {
		const html = scoreHtml("# A </script><b>\n| D |");
		expect(html).toContain('<script type="text/barmark">');
		// Inside the script the text is never markup; only its own end tag closes it.
		expect(html.match(/<\/script>/gi)?.length).toBe(1);
		expect(html).toContain("# A <\\/script><b>");
	});
	test("an empty source is an empty chart, not an exception", () => {
		expect(scoreHtml("")).toStartWith("<barmark-score");
	});
	/** An attribute of the `<barmark-score>` host, or null. */
	const attr = (html: string, name: string) =>
		new RegExp(`^<barmark-score[^>]*\\s${name}="([^"]*)"`).exec(html)?.[1] ?? null;
	test("every score loads the package's own Verovio: no URL or digest, only when to preload", () => {
		for (const preload of ["none", "intent", "idle"] as const) {
			const html = scoreHtml(demo, { preload });
			for (const name of ["verovio-url", "verovio-integrity", "verovio-wasm-integrity"])
				expect([name, attr(html, name)]).toEqual([name, null]);
			expect(attr(html, "preload")).toBe(preload === "none" ? null : preload);
		}
	});
	test("a score's grid can open with its guitar diagrams; without the flag it has none", () => {
		const html = scoreHtml("| G | D |", { chordDiagrams: true });
		expect(attr(html, "chord-diagrams")).toBe("guitar");
		expect(html).toContain('class="bm-diagrams"');
		expect(attr(scoreHtml("| G | D |"), "chord-diagrams")).toBeNull();
		expect(scoreHtml("| G | D |")).not.toContain(`class="bm-diagrams"`);
	});
	test("a score's grid can leave a lead sheet's melody out; the attribute is on the host", () => {
		const off = scoreHtml(leadSheet, { melody: false });
		expect(attr(off, "melody")).toBe("off");
		expect(drawn(off).pitches).toBe(0);
		expect(drawn(off).chords).toBe(CHORD_COUNT);
		for (const c of CHORDS) expect(drawn(off).text).toContain(c);
		for (const w of WORDS) expect(drawn(off).text).toContain(w);
		// The score engraves from the text, which still carries the melody.
		expect(off).toContain("Vox.Mel");
		expect(attr(scoreHtml(leadSheet), "melody")).toBeNull();
		expect(drawn(scoreHtml(leadSheet)).pitches).toBeGreaterThan(30);
		expect(scoreHtml(leadSheet, { melody: true })).toBe(scoreHtml(leadSheet));
	});
	test("preloads only when asked", () => {
		expect(attr(scoreHtml(demo), "preload")).toBeNull();
		expect(attr(scoreHtml(demo, { preload: "intent" }), "preload")).toBe("intent");
		expect(attr(scoreHtml(demo, { preload: "idle" }), "preload")).toBe("idle");
	});
});
