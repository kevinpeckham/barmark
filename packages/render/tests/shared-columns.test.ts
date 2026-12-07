import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseChart } from "barmark";
import { parseHTML } from "linkedom";
import { type RenderOptions, renderChart, stylesheet } from "../src/index.js";
import {
	CHORD_NOTES_CSS,
	DIAGRAMS_CSS,
	FORCED_SIGNS_CSS,
	ROW_COLUMNS_CSS,
	SYSTEM_FIT_CSS,
	SYSTEM_WRAP_CSS,
} from "../src/styles.js";
import { AMAZING_GRACE, EXAMPLE } from "./fixtures.js";
import { withoutLineMarks } from "./wrap-mask.js";

// `columns: "shared"`, the default, draws every chart byte for byte as
// render 0.18.0 did (Kevin, 2026-11-10), and with `chordDiagrams` off a chart
// draws as it did before diagrams existed. The stylesheet only gains the
// forced-colours rule that draws the fermata in CanvasText, then the strip's rules, then the "row" rules, then the rules that keep a system too
// wide for its box from squeezing its chords into each other (it scrolls
// inside the chart instead), then the chord notes' rules (`chordNotes`, a
// chord's notes on hover and focus), then the rules that wrap a system as
// a whole on a narrow screen, at its end, and the comparison takes all six
// out, so what is hashed is the output as it was. With
// `chordNotes` off a chart's markup is as it was: only its rules are new. The system rules change no
// markup: they select a grid that holds a system with `:has()`, so the
// snapshot's charts without systems are styled by them not at all, and those
// with systems keep their markup byte for byte. The snapshot was taken
// from main's renderer at d32bdc6, before `columns` existed, over the charts
// pinned below (the render tests' own and the 39 chart files the repository
// held then). It is a record of that renderer: regenerate it only against
// main's, never from this branch's code, and a new fixture elsewhere in the
// repository does not join it.
//
// Since Kevin's decision of 2026-11-30 (barmark's grammar A.7) the default
// bar numbers count the bars on the page: a chart with a replay that a pass
// plays draws other numbers, seen and spoken, on and after it, under every
// option set but played numbers. Those charts, and only those, are left out
// of that comparison (`PAGE_NUMBERED` names them); page-numbers.test.ts holds
// their numbers. Everything else in their markup is held by a second
// snapshot, shared-columns.masked.snapshot.json: the same hashes with each
// bar number, seen and spoken, replaced by `#` (`masked`). It was taken from
// main's renderer at 382929b, the last commit before the numbers changed,
// whose unmasked output for these charts was the first snapshot's, so it is
// a record of the same renderer and regenerated under the same rule.
//
// Since a system wraps as a whole (render's [Unreleased], 2026-12-02), a
// system's markup carries what the stylesheet reads to wrap it: on the
// system its fit step and sizes (`data-fit`, `--bm-c`, `--bm-parts`,
// `--bm-w`, `--bm-g`), on each of its rows its place (`--bm-p`), on each of
// its cells its index (`--bm-i`). Nothing else changed, and nothing outside
// a system. The pinned charts that hold a system (`SYSTEM_CHARTS` names
// them) are compared, against the same snapshots, through `unwrapped`, which
// takes out exactly those attributes; every other chart is compared as it
// is drawn.
//
// Since a wrapped line shows its first bar's number and, in a system, every
// part's label again (render's [Unreleased], 2026-12-04), every chart's
// markup carries what the stylesheet reads for that, unless `wrap` is
// false: a plain row its sizes, its cells their indexes, each bar the number
// its line shows, a part row its label. `asDrawn` takes them out of every
// chart, with `withoutLineMarks` (wrap-mask.ts says exactly what it strips),
// before the system wrap's attributes; under "no-wrap" there are none, so
// the comparison there is of the markup exactly as drawn (but for systems'
// older attributes, as before).

const ROOT = join(import.meta.dir, "../../..");
const SNAPSHOT = join(import.meta.dir, "shared-columns.snapshot.json");
const MASKED_SNAPSHOT = join(import.meta.dir, "shared-columns.masked.snapshot.json");

/** The repository's chart files at d32bdc6. */
const FILES = [
	"examples/morning-song.chart.md",
	"examples/peaceful-dreams.chart.md",
	"examples/shenandoah.chart.md",
	"packages/barmark/tests/conformance/fixtures/eat-all-the-clocks.chart.md",
	"packages/barmark/tests/conformance/fixtures/letter-lands.chart.md",
	"packages/barmark/tests/conformance/fixtures/mop-heart.chart.md",
	"packages/barmark/tests/conformance/fixtures/peaceful-dreams.chart.md",
	"packages/engraver/tests/fixtures/long.chart.md",
	"packages/midi/tests/fixtures/band.chart.md",
	"packages/midi/tests/fixtures/bass-and-chords.chart.md",
	"packages/midi/tests/fixtures/comping-guitar.chart.md",
	"packages/midi/tests/fixtures/hymn.chart.md",
	"packages/midi/tests/fixtures/lead-sheet.chart.md",
	"packages/midi/tests/fixtures/piano-comping.chart.md",
	"packages/midi/tests/fixtures/piano.chart.md",
	"packages/musicxml/tests/fixtures/import/band.chart.md",
	"packages/musicxml/tests/fixtures/import/comping-guitar.chart.md",
	"packages/musicxml/tests/fixtures/import/dorico-band.chart.md",
	"packages/musicxml/tests/fixtures/import/dorico-comping-guitar.chart.md",
	"packages/musicxml/tests/fixtures/import/dorico-hymn.chart.md",
	"packages/musicxml/tests/fixtures/import/dorico-lead-sheet.chart.md",
	"packages/musicxml/tests/fixtures/import/dorico-piano.chart.md",
	"packages/musicxml/tests/fixtures/import/harmony-edges.chart.md",
	"packages/musicxml/tests/fixtures/import/hymn.chart.md",
	"packages/musicxml/tests/fixtures/import/lead-sheet.chart.md",
	"packages/musicxml/tests/fixtures/import/melody-measure-rest.chart.md",
	"packages/musicxml/tests/fixtures/import/melody-rest.chart.md",
	"packages/musicxml/tests/fixtures/import/part-enters.chart.md",
	"packages/musicxml/tests/fixtures/import/piano.chart.md",
	"packages/musicxml/tests/fixtures/import/six-guitars.chart.md",
	"packages/musicxml/tests/fixtures/import/spoken.chart.md",
	"packages/musicxml/tests/fixtures/import/trading-fours.chart.md",
	"packages/musicxml/tests/fixtures/piano-lines.chart.md",
	"packages/musicxml/tests/fixtures/three-parts.chart.md",
	"packages/sync/tests/fixtures/eat-all-the-clocks.chart.md",
	"packages/sync/tests/fixtures/eat-all-the-clocks.symbols.chart.md",
	"packages/sync/tests/fixtures/letter-lands.chart.md",
	"packages/sync/tests/fixtures/letter-lands.symbols.chart.md",
	"site/src/lib/examples/peaceful-dreams.chart.md",
];

const charts: Record<string, string> = {
	"render:example": EXAMPLE,
	"render:amazing-grace": AMAZING_GRACE,
	"render:unreadable": "| C | CM7 |\n| D |\n",
	"render:error-row": "## A\n| C | D |\n| E :| F |\n| G7 | G7 C6/G Bbmaj7/F Fmaj9 |\n",
	"render:ending": "## A\n|: C | D |\n|1 E | F :|\n|2 G | A |\n",
};
/**
 * The import fixtures whose expected charts gained their `part:` lines on 2026-12-02 (the
 * owner's decision: the import keeps them) and changed in nothing else. The snapshot
 * records the renderer on the charts as they were, so they are read without those lines.
 */
const PARTS_ADDED = [
	"packages/musicxml/tests/fixtures/import/comping-guitar.chart.md",
	"packages/musicxml/tests/fixtures/import/dorico-band.chart.md",
	"packages/musicxml/tests/fixtures/import/dorico-comping-guitar.chart.md",
	"packages/musicxml/tests/fixtures/import/dorico-piano.chart.md",
	"packages/musicxml/tests/fixtures/import/piano.chart.md",
	"packages/musicxml/tests/fixtures/import/six-guitars.chart.md",
];
const asPinned = (path: string, text: string) =>
	PARTS_ADDED.includes(path) ? text.replace(/^part: .*\n/gm, "") : text;
for (const path of FILES) charts[path] = asPinned(path, readFileSync(join(ROOT, path), "utf8"));

const OPTIONS: Record<string, RenderOptions> = {
	default: {},
	"no-bar-numbers": { barNumbers: false },
	"rehearsal-letters": { rehearsalLetters: true },
	nashville: { numerals: "nashville" },
	"no-wrap": { wrap: false },
	diagnostics: { diagnostics: true },
	dark: { theme: "dark" },
};

const hash = (html: string) => createHash("sha256").update(html).digest("hex");
/** The rules appended since 0.18.0, in their order at the stylesheet's end. */
const APPENDED =
	FORCED_SIGNS_CSS +
	DIAGRAMS_CSS +
	ROW_COLUMNS_CSS +
	SYSTEM_FIT_CSS +
	CHORD_NOTES_CSS +
	SYSTEM_WRAP_CSS;
/** Today's markup with the forced signs', the strip's, the "row", the system, the chord notes' and the system wrap's rules taken out of its stylesheet: what 0.18.0 drew. */
const asBefore = (html: string) => html.replace(stylesheet, () => stylesheet.replace(APPENDED, ""));

/** Whether a pass plays a replay in the chart: its numbers then count the bars on the page. */
const pageNumbered = (text: string) =>
	parseChart(text).lines.some((l) => l.kind === "section" && l.pageShift !== undefined);

/** The pinned charts whose numbers the decision of 2026-11-30 changed. */
const PAGE_NUMBERED = [
	"examples/peaceful-dreams.chart.md",
	"packages/barmark/tests/conformance/fixtures/eat-all-the-clocks.chart.md",
	"packages/barmark/tests/conformance/fixtures/letter-lands.chart.md",
	"packages/barmark/tests/conformance/fixtures/mop-heart.chart.md",
	"packages/barmark/tests/conformance/fixtures/peaceful-dreams.chart.md",
	"render:example",
	"site/src/lib/examples/peaceful-dreams.chart.md",
];
const compared = (name: string) => !PAGE_NUMBERED.includes(name);

/** The pinned charts that hold a system: their markup gained the system wrap's attributes. */
const SYSTEM_CHARTS = [
	"examples/morning-song.chart.md",
	"examples/shenandoah.chart.md",
	"packages/engraver/tests/fixtures/long.chart.md",
	"packages/musicxml/tests/fixtures/import/band.chart.md",
	"packages/musicxml/tests/fixtures/import/dorico-hymn.chart.md",
	"packages/musicxml/tests/fixtures/import/dorico-lead-sheet.chart.md",
	"packages/musicxml/tests/fixtures/import/hymn.chart.md",
	"packages/musicxml/tests/fixtures/import/lead-sheet.chart.md",
	"packages/musicxml/tests/fixtures/import/part-enters.chart.md",
	"packages/musicxml/tests/fixtures/import/trading-fours.chart.md",
	"packages/musicxml/tests/fixtures/piano-lines.chart.md",
	"packages/musicxml/tests/fixtures/three-parts.chart.md",
	"render:amazing-grace",
];

/**
 * Markup with the system wrap's attributes taken out: a system's fit step
 * and sizes, its rows' places and its cells' indexes, each in the one form
 * the renderer writes it. A chart without a system has none of them.
 */
const unwrapped = (html: string) =>
	html
		.replace(
			/(<div class="bm-system" role="group" aria-label="[^"]*") data-fit="\d+" style="--bm-c:\d+;--bm-parts:\d+;--bm-w:[\d.]+;--bm-g:[\d.]+(?:;--bm-u:[\d.]+)?(?:;--bm-e:\d+;--bm-h:[\d.]+;--bm-wl:[\d.]+)?"/g,
			"$1",
		)
		.replace(/(<div class="bm-row bm-part-row[^"]*"| title="[^"]*") style="--bm-p:\d+"/g, "$1")
		.replace(/(<div class="bm-bar[^>]*?) style="--bm-i:\d+"(?=>)/g, "$1");

/** What a chart is compared by: without the wrapped lines' attributes, and the system wrap's where it holds a system. */
const asDrawn = (name: string, html: string) => {
	const lines = withoutLineMarks(html);
	return SYSTEM_CHARTS.includes(name) ? unwrapped(lines) : lines;
};

/**
 * Markup with its bar numbers taken out: a row's number as it is seen, and
 * the number a bar is spoken by. Nothing else differs between the renderer
 * the snapshot records and today's on a page-numbered chart.
 */
const masked = (html: string) =>
	html
		.replace(/(<span class="bm-bar-number"[^>]*>)\d+(?=<)/g, "$1#")
		.replace(/(<span class="bm-sr">bar )\d+/g, "$1#");

/** Every chart's hash under one option set, keyed as the snapshot keys them. */
function hashes(key: string, options: RenderOptions): Record<string, string> {
	const out: Record<string, string> = {};
	for (const name of Object.keys(charts).sort().filter(compared))
		out[`${name} ${key}`] = hash(asBefore(asDrawn(name, renderChart(charts[name] ?? "", options))));
	return out;
}

const recorded = JSON.parse(readFileSync(SNAPSHOT, "utf8")) as Record<string, string>;
const recordedMasked = JSON.parse(readFileSync(MASKED_SNAPSHOT, "utf8")) as Record<string, string>;

describe('columns: "shared" draws as before', () => {
	test("the stylesheet ends with the system wrap's rules, after the chord notes' rules, after the system rules, after the row rules", () => {
		expect(ROW_COLUMNS_CSS.length).toBeGreaterThan(0);
		expect(CHORD_NOTES_CSS.length).toBeGreaterThan(0);
		expect(SYSTEM_WRAP_CSS.length).toBeGreaterThan(0);
		expect(
			stylesheet.endsWith(ROW_COLUMNS_CSS + SYSTEM_FIT_CSS + CHORD_NOTES_CSS + SYSTEM_WRAP_CSS),
		).toBe(true);
		expect(ROW_COLUMNS_CSS).not.toContain('data-columns="shared"');
	});

	test("the system rules select only grids and charts that hold a system, and only on screen", () => {
		expect(SYSTEM_FIT_CSS.startsWith("@media screen{")).toBe(true);
		const selectors = [
			...SYSTEM_FIT_CSS.replace(/@(media|container)[^{]*\{/g, "").matchAll(
				/(?:^|[{}])([^{}@]+)\{/g,
			),
		].map((m) => m[1] ?? "");
		expect(selectors.length).toBeGreaterThan(2);
		for (const selector of selectors) expect(selector).toContain(":has(");
	});

	test("the stylesheet gains the strip's rules just before the row rules, and nothing else", () => {
		expect(DIAGRAMS_CSS).toContain(".bm-diagrams");
		expect(stylesheet.endsWith(APPENDED)).toBe(true);
		const before = stylesheet.slice(0, -APPENDED.length);
		expect(before).not.toMatch(/bm-diagram|bm-dg-/);
	});

	test("the snapshot holds the pinned charts under every option set, and nothing else", () => {
		const keys = Object.keys(OPTIONS).flatMap((key) =>
			Object.keys(charts).map((name) => `${name} ${key}`),
		);
		expect(Object.keys(charts)).toHaveLength(44);
		expect(Object.keys(recorded).sort()).toEqual(keys.sort());
	});

	test("the charts left out are exactly those with a replay a pass plays", () => {
		const names = Object.keys(charts).sort();
		expect(names.filter((n) => pageNumbered(charts[n] ?? ""))).toEqual(PAGE_NUMBERED);
	});

	for (const [key, options] of Object.entries(OPTIONS))
		test(`every chart matches the snapshot taken before columns: ${key}`, () => {
			const expected = Object.fromEntries(
				Object.entries(recorded).filter(
					([name]) => name.endsWith(` ${key}`) && compared(name.slice(0, -key.length - 1)),
				),
			);
			expect(hashes(key, options)).toEqual(expected);
		});

	test("the masked snapshot holds the page-numbered charts under every option set, and nothing else", () => {
		const keys = Object.keys(OPTIONS).flatMap((key) =>
			PAGE_NUMBERED.map((name) => `${name} ${key}`),
		);
		expect(Object.keys(recordedMasked).sort()).toEqual(keys.sort());
	});

	test("the mask takes out a bar's number where it is seen and where it is spoken, and nothing else", () => {
		const row =
			'<span class="bm-bar-number" part="bar-number" aria-hidden="true">12</span>' +
			'<span class="bm-sr">bar 12, in 3/4: C seven</span><span class="bm-chord">C7</span>';
		expect(masked(row)).toBe(
			'<span class="bm-bar-number" part="bar-number" aria-hidden="true">#</span>' +
				'<span class="bm-sr">bar #, in 3/4: C seven</span><span class="bm-chord">C7</span>',
		);
		const drawn = renderChart(EXAMPLE);
		expect(masked(drawn)).not.toBe(drawn);
		expect(masked(drawn).length).toBeLessThan(drawn.length);
	});

	for (const [key, options] of Object.entries(OPTIONS))
		test(`a page-numbered chart draws as before but for its bar numbers: ${key}`, () => {
			const drawn: Record<string, string> = {};
			for (const name of PAGE_NUMBERED)
				drawn[`${name} ${key}`] = hash(
					masked(asBefore(asDrawn(name, renderChart(charts[name] ?? "", options)))),
				);
			const expected = Object.fromEntries(
				Object.entries(recordedMasked).filter(([name]) => name.endsWith(` ${key}`)),
			);
			expect(drawn).toEqual(expected);
		});

	test("the charts compared without the wrap's attributes are exactly those that draw a system", () => {
		const names = Object.keys(charts).sort();
		for (const [, options] of Object.entries(OPTIONS))
			expect(
				names.filter((n) =>
					renderChart(charts[n] ?? "", options).includes('<div class="bm-system"'),
				),
			).toEqual(SYSTEM_CHARTS);
	});

	test("every other chart draws no system wrap attribute, under every option set", () => {
		for (const name of Object.keys(charts).filter((n) => !SYSTEM_CHARTS.includes(n)))
			for (const options of [...Object.values(OPTIONS), { barNumbers: "played" as const }]) {
				const html = withoutLineMarks(renderChart(charts[name] ?? "", options));
				expect(unwrapped(html)).toBe(html);
				expect(html).not.toMatch(/--bm-(i|p|c|parts|w|g|b|lb):/);
			}
	});

	test("with wrap off no chart draws a wrapped line's attribute: the mask takes out nothing", () => {
		for (const name of Object.keys(charts))
			for (const barNumbers of [true, "played" as const]) {
				const html = renderChart(charts[name] ?? "", { wrap: false, barNumbers });
				expect(withoutLineMarks(html), name).toBe(html);
				expect(html, name).not.toMatch(/--bm-(b|lb):/);
			}
	});

	test("the mask's row and cell attributes are only ever inside a system, so it masks nothing outside one", () => {
		for (const name of SYSTEM_CHARTS)
			for (const options of Object.values(OPTIONS)) {
				const { document } = parseHTML(
					`<html><body>${withoutLineMarks(renderChart(charts[name] ?? "", options))}</body></html>`,
				);
				const root = document.querySelector("barmark-chart template")?.innerHTML ?? "";
				const inner = parseHTML(`<html><body>${root}</body></html>`).document;
				const styled = [...inner.querySelectorAll("[style]")].filter((e) =>
					/--bm-(p|i):/.test(e.getAttribute("style") ?? ""),
				);
				expect(styled.length).toBeGreaterThan(0);
				for (const e of styled) expect(e.closest(".bm-system"), name).not.toBeNull();
			}
	});

	test("the wrap's mask takes out the system's, its rows' and its cells' attributes, and nothing else", () => {
		const system =
			'<div class="bm-system" role="group" aria-label="Guitar, Piano" data-fit="48" style="--bm-c:4;--bm-parts:2;--bm-w:12.15;--bm-g:0">' +
			'<div class="bm-row bm-part-row bm-sings" style="--bm-p:0"><span class="bm-sr">Guitar</span>' +
			'<div class="bm-bar" part="bar" data-repeat-start style="--bm-i:0"><span class="bm-sr">bar 1: C</span></div>' +
			'<div class="bm-bar bm-direction" part="direction" data-direction="segno" style="--bm-i:1"></div></div>' +
			'<div class="bm-error" title="no" style="--bm-p:1"><code>Pno | ? |</code></div></div>';
		expect(unwrapped(system)).toBe(
			'<div class="bm-system" role="group" aria-label="Guitar, Piano">' +
				'<div class="bm-row bm-part-row bm-sings"><span class="bm-sr">Guitar</span>' +
				'<div class="bm-bar" part="bar" data-repeat-start><span class="bm-sr">bar 1: C</span></div>' +
				'<div class="bm-bar bm-direction" part="direction" data-direction="segno"></div></div>' +
				'<div class="bm-error" title="no"><code>Pno | ? |</code></div></div>',
		);
		// Only those attributes: a grid's style, a chart's and its own fit step stay.
		const grid =
			'<div class="bm-chart" style="--bm-label-chars:3"><div class="bm-grid" style="--bm-cols:4" data-fit="48">';
		expect(unwrapped(grid)).toBe(grid);
		const drawn = withoutLineMarks(renderChart(charts["examples/morning-song.chart.md"] ?? ""));
		expect(unwrapped(drawn)).not.toMatch(/--bm-(i|p|c|parts|w|g|b|lb):|bm-system"[^>]*data-fit/);
		expect(unwrapped(drawn).length).toBeLessThan(drawn.length);
	});

	test("the wrapped lines' mask takes out a plain row's sizes, its cells' indexes, the numbers and the labels, and nothing else", () => {
		const row =
			'<div class="bm-row bm-ending" style="--bm-c:3;--bm-w:4.68;--bm-g:0;--bm-u:14.04;--bm-e:1;--bm-h:4.68;--bm-wl:4.68"><span class="bm-bar-number" part="bar-number" aria-hidden="true">1</span>' +
			'<div class="bm-bar" part="bar" data-ending="1." style="--bm-i:0;--bm-b:&quot;1&quot;"><span class="bm-sr">bar 1: C</span></div>' +
			'<div class="bm-bar bm-direction" part="direction" data-direction="segno" style="--bm-i:1;--bm-b:&quot;2&quot;;--bm-r:1"></div>' +
			'<div class="bm-bar" part="bar" style="--bm-i:2"></div><span class="bm-repeat"></span></div>';
		const system =
			'<div class="bm-system" role="group" aria-label="Guitar, Piano" data-fit="48" style="--bm-c:4;--bm-parts:2;--bm-w:12.15;--bm-g:0">' +
			'<div class="bm-row bm-part-row" style="--bm-p:0;--bm-lb:&quot;G\\&quot;tr&quot;"><div class="bm-bar" part="bar" style="--bm-i:0;--bm-b:&quot;1 · 5&quot;"></div></div>' +
			'<div class="bm-row bm-part-row" style="--bm-p:1;--bm-lb:&quot;Pno&quot;"><div class="bm-bar" part="bar" style="--bm-i:0"></div></div></div>';
		expect(withoutLineMarks(row + system)).toBe(
			'<div class="bm-row bm-ending"><span class="bm-bar-number" part="bar-number" aria-hidden="true">1</span>' +
				'<div class="bm-bar" part="bar" data-ending="1."><span class="bm-sr">bar 1: C</span></div>' +
				'<div class="bm-bar bm-direction" part="direction" data-direction="segno"></div>' +
				'<div class="bm-bar" part="bar"></div><span class="bm-repeat"></span></div>' +
				'<div class="bm-system" role="group" aria-label="Guitar, Piano" data-fit="48" style="--bm-c:4;--bm-parts:2;--bm-w:12.15;--bm-g:0">' +
				'<div class="bm-row bm-part-row" style="--bm-p:0"><div class="bm-bar" part="bar" style="--bm-i:0"></div></div>' +
				'<div class="bm-row bm-part-row" style="--bm-p:1"><div class="bm-bar" part="bar" style="--bm-i:0"></div></div></div>',
		);
	});

	test('"shared", and any value but "row", is the default', () => {
		for (const text of [EXAMPLE, AMAZING_GRACE, charts["render:error-row"] ?? ""]) {
			const plain = renderChart(text);
			expect(renderChart(text, { columns: "shared" })).toBe(plain);
			for (const odd of ["Row", "grid", "", null, 3])
				expect(renderChart(text, { columns: odd as unknown as "row" })).toBe(plain);
		}
	});
});
