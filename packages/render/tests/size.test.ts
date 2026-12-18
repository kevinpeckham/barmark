import { expect, test } from "bun:test";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const ROOT = join(import.meta.dir, "../../..");

/**
 * The element's gzipped size at this plan's base commit (4ee2724, main before
 * chord diagrams), by this test's own method, 2026-11-13: 46,302 bytes.
 * With diagrams, by the same method: 52,860 bytes (see FINDINGS.md).
 *
 * Re-anchored 2026-11-14 for the larger parser (the flat sixth, `add` before
 * any tone, `Δ9`, and their suggestions): the element measured 53,321 bytes,
 * 461 more than 52,860, all of it barmark's chord parser; the diagram code is
 * unchanged, so the base is 53,321 - 6,558 = 46,763. Re-anchored again the
 * same day after the parser's review fixes (suggestions that keep the root,
 * the flat sixth's Harte spelling, refused tones after a bare `add`, aliased
 * qualities): the element measured 53,581 bytes, 260 more, so the base is
 * 53,581 - 6,558 = 47,023. Re-anchored again for `melody: false` (the layout
 * rule, the attribute and the property): 53,631 on main, 54,154 with it;
 * then 54,261 once a left-out melody's melisma takes no held place.
 * Re-anchored 2026-11-28 for played bar numbers (`barNumbers: "played"`: the
 * model's play-order numbers, their gutter text and speech, the attribute
 * and the property, and the rules played markup carries): 53,767 on main,
 * 54,760 with them, 993 more; then 54,901 once headings, text lines and
 * directives follow the played gutter (141 more); then 55,172 once each cell
 * draws the bar written in it after a jump in its row (271 more: the written
 * starts of each line); then 55,292 once a section's fit counts the played
 * gutter (120 more); then 55,395 with a pickup's later passes, "about bars
 * …" and `barNumbers: "off"` (103 more); then 55,433 once a bar after a jump
 * keeps its words under a heading (38 more); then 55,482 once a system
 * counts its reference line's bars and a row looks past its occurrence only
 * when a jump leaves it early (49 more); then 55,484 once a system's lines
 * are found by index (2 more); then 55,537 once a section a jump skips has
 * no played number where it is written (53 more); then 55,590 once an
 * unplayed % keeps its sign (53 more); then 55,598 once a one-line system of
 * a dropped line writes no bars (8 more). Re-anchored 2026-11-29 for the
 * parser (`barmark`, which the element bundles): 55,631 once a heading that
 * plays no bars is reported from one pass over the sections (33 more: each
 * section's normalized name, and the map of later written sections); then
 * 55,687 once a heading after a Coda looks ahead from itself, a replay
 * leaves out the lines that play nothing and the map is built without
 * `toReversed` (56 more); then 55,739 once a repeat leaves out its lines
 * that play nothing too (52 more); then 55,950 once the parse gives each bar
 * line its first written bar number (as `firstBar`, 211 more, all of it
 * barmark's); then 55,761 once the grid reads it in place of its own recount
 * of each line's first written number (189 fewer); then 55,771 once that
 * field is renamed `firstWritten` (10 more); then 55,707 once
 * `heardSystems`, which changed no layout, is gone (64 fewer); then 55,799
 * once the parser stops at a budget of directive applications (92 more: the
 * count, its stop and its message); then 55,855 once a `->` replay finds
 * its section's last written bar once (56 more); then 55,922 once the
 * parser appends a long list in a loop rather than spread into one call
 * (67 more); then 55,926 once a pass of an open repeat counts as work (4
 * more); then 55,929 once it counts only while play has not stopped (3
 * more). Re-anchored 2026-11-30: 56,143 once each section heading says
 * how far its bars' numbers stand on the page (`pageShift`, 214 more, all
 * of it barmark's: each section's span of written bars, and the shift);
 * then 56,196 once the grid numbers its rows with it (53 more).
 * Re-anchored 2026-12-01: 56,351 once a section holding a system keeps its
 * columns and scrolls inside the chart instead of squeezing its chords into
 * each other (161 more than the 56,190 the element measured on barmark
 * 0.29.0, whose key read left it six smaller: the system rules at the
 * stylesheet's end, one per fit step for where the section wraps, the caps
 * that keep a text, note, directive or error line wrapping at the chart's
 * box, and the positioned chart that holds its spoken spans).
 * Re-anchored 2026-12-02 for `chordNotes` (a chord's notes on hover, a bar's
 * on focus, its description, the attribute and property, Escape): 56,351 on
 * main, 57,422 with it, 1,071 more: about 221 the rules at the stylesheet's
 * end, about 236 the element's Escape handling, the rest (about 614) the
 * markup, the description and the option. Then 57,532 after the review
 * (110 more): Escape listened for only while `chord-notes` is set, and
 * reaching a bar inside another shadow root; focus kept through a new
 * drawing; the part and melody in the description ids; the boxes opening
 * downward, and a scrolling chart's scrollbar gutter; less the
 * `data-notes` attribute and the set of charts pointed at.
 * Re-anchored 2026-12-02 for a system that wraps as a whole on a narrow
 * screen: 57,532 before, 58,227 with it, 695 more: the rules at the
 * stylesheet's very end (the system as its own grid on the section's tracks
 * or its own, each cell placed by its index, one rule per fit step for the
 * room and the bars a line), and the markup that tells them the system's
 * fit step, sizes, each row's place and each cell's index. Then 58,289
 * after the review (62 more): a bar track never narrower than its chords,
 * the repeat count after the last bar on its row, and the section's fit
 * found once for all its systems.
 * Re-anchored 2026-12-04 for wrapped lines (render's [Unreleased]): 58,289
 * before, 59,084 with them, 795 more: the rules at the stylesheet's end
 * (plain rows placed as systems are, balanced bars a line from the box's
 * width, the gutter's width, a later line's label and number drawn on its
 * first cell, the gutter on its own line when a bar fills the room), and
 * the markup that tells them a plain row's sizes, each cell's index and
 * number, and each part row's label. Then 59,482 after the review (398
 * more): a plain row's room from container steps an em apart (51 small
 * rules) in place of a measured width, the gutter's width as a number, the
 * cells after a row's last bar kept beside it where they fit (and the last
 * bar's width in the markup to tell), every `round()` with its step, and a
 * label's CSS string escaped by hand. Then 59,582 (100 more) once the
 * cells after a row's last bar answer only on its last line, where the last
 * bar moves down with them when that line lacks the room. Then 59,727
 * (145 more) once those cells flow as ordinary cells where they cannot stay
 * beside it (each saying its place after the last bar), a first cell's bar
 * line falls back where no fit step applies, and a repeat count too wide
 * for one bar's line takes a line of its own. Then 59,792 (65 more) once a
 * later line's number is sized in em of the cell it hangs on (a rehearsal
 * mark's box divided out), and a row's count keeps main's spacing off the
 * fit step. Then 59,837 (45 more) once the played gutter is as wide as the
 * widest number any wrapped line can show (each bar's, not only each row's:
 * Vercel's review of #425). Then 59,864 (27 more) once a `|:` keeps its
 * double line where its section wraps. Then 59,978 (114 more) once a
 * system wraps by a plain row's arithmetic: its bars, count and the cells
 * after its last bar in its markup, the rules a plain row and a system's
 * rows share written once for both, and an unwrapped system's count kept
 * in the section's last column. Then 60,106 (128 more) after #431's
 * review: a row and a system whose bars fit on one line by their summed
 * widths take one line (`--bm-u` in the markup, `--bm-o`), and a system's
 * cells after its last bar budgeted at its columns' widest (`--bm-xb`),
 * which ended 38 overflows a wrapped system had drawn. Then 60,115 (9
 * more) after its re-review: a system's widest counts the cells after its
 * last bar, and off its fit step a system's count stays on its row. Then
 * 60,119 (4 more) once the one-line rule asks for a tenth to spare. Then
 * 60,156 (37 more) for two repairs from the accessibility audit: the
 * fermata drawn in CanvasText in forced colours (a forced-colours block of
 * its own, so the base stylesheet and the shared-columns snapshots stay as
 * they were), and the shadow root listening for focus moving between bars,
 * so one Escape no longer hides every later bar's chord notes. Then 60,168
 * (12 more): the root listens from the start as well, for focus already
 * inside it when the notes are turned on. Then 60,497 (329 more) for the
 * accessibility audit's A3: a chart that scrolls sideways inside its box
 * is a named, described, focusable group while it scrolls (a
 * ResizeObserver on the chart and its grids, and a focused bar restored
 * among the bars only). Then 60,632 (135 more) for the parser, 2026-12-10:
 * a chart read once for several parses of it (`readChart`, which
 * `parseChart` and `extractPart` now go through), and the directions' and
 * the Harte shorthands' tables built once, which read a chart two and a
 * half times as fast. Then 60,841 (209 more) for the render round of
 * 2026-12-12: an unreadable slot's text, its message and a line drawn as
 * written shortened past a fixed length (`shorten`), a row finding its
 * section and its bars by search, and the diagram strip reading a
 * replayed or repeated bar once (a few bytes of diagrams code, re-anchored
 * here as a repair, not charged to their BUDGET). Then 61,486 (645 more)
 * for the render round's budgets (2026-12-12): the model's weight charged
 * as each section is laid out (`weightOf`, `layoutWithin`), the markup's
 * length counted as each section, line, bar, slot and chord's notes is
 * drawn (`drawn`, `drawnWithin`) and a row's filler checked before it is made, a replay's syllables placed
 * once and shared (`placedOnce`), the message and title drawn in a refused
 * chart's place, and loops in place of spreads that overflowed the stack.
 * Then 61,497 (11 more) for the parser, 2026-12-16: every `%` after one
 * written bar shares one copy of its slots (`previous.copy` in `expand`).
 * Then 61,765 (268 more) for the parser, 2026-12-16: a bar's slots and
 * their shares read once for every meter it plays in (`sharesOf`,
 * `onsetsIn`, the pushes' `pushPlan`, the words' `carriedBy`). Then
 * 62,113 (348 more) once play stops at a budget of placed syllables
 * (`MAX_PLACED_SYLLABLES`: the count of what a bar would place, its stop
 * and its message). Then 62,149 (36 more) once the budget is charged
 * where each placing is made (`writtenIn`, `choose`), and a bar's words
 * are placed before they are sung (the singing `Sing` returns). Then
 * 62,203 (54 more) once a row's syllables find the notes they fall on in
 * one walk of both (`startsNote`). Then 62,141 (62 fewer) once one
 * helper remembers what is made once per written thing (`remembered`).
 * Then 62,235 (94 more) once a bar's shares are kept as its slots in one
 * array with no record each, a bar with nothing to time keeps nothing,
 * and a parse's voices share what a bar gives them (`sharesOf`,
 * `carriedBy`, `voicesFor`).
 * Then 62,338 (103 more) for the renderer, the same day: a tutti bar's
 * parts' slots arrays compared slot by slot before as text, each pair
 * once (`playedApart`, `alike`), not once a play; 105 alone, on main.
 * Then 62,751 (413 more), 2026-12-17, once a chart's chord-notes bars are
 * one tab stop moved through with the arrow keys (`rove`, `onArrow`,
 * `moveTo` and `lineNeighbour`, 143 of it Down and Up alone) and each is
 * named by its own sentence (`aria-labelledby`). Then 62,787 (36 more)
 * once a chart parsed after the element is defined roves again on
 * `DOMContentLoaded`. Then 62,949 (162 more) once a system too narrow
 * for its label column draws each part's label and number above its bars
 * on every line (the rules at the stylesheet's end: the test, the label
 * line's room, the moved generated text, the gutter at no size, an
 * unreadable row's span, a tenth to spare for the cells after the last
 * bar). Then 63,199 (250 more) once, on that label line, the number
 * sits in a slot as wide as the number gutter before the label (`--bm-ns`,
 * the label clipped at the box, a start repeat's wider bar line allowed
 * for), a page's `::part()` rules cannot bring the hidden gutter back
 * (`!important` limits and margins) and a part's numbered verses keep room
 * left of the bars (`--bm-ve`). Then 63,264 (65 more) once that room
 * reaches a lyric row's numbers and grows into what the bars leave free
 * (an empty grid item `VERSE_ROOM` wide, the system no wider than the box), an unreadable row is no
 * wider than the box less that room, the bars step off the padding by
 * their bar line, and the label line is placed by logical insets.
 * The limit is set to exactly that measurement, with no headroom
 * on purpose, so BEFORE_DIAGRAMS (56,514) is a re-anchored limit:
 * the measured size less the diagrams' 6,750, not a measurement of the
 * bundle before diagrams.
 *
 * The method: copy the sources the element needs (`packages/*\/src`) and the
 * root `tsconfig.json` into a temp directory with no `package.json`, and
 * build the element entry from that copy. With no package.json to read,
 * resolution (tsconfig paths) and tree-shaking (no `sideEffects` flags)
 * are the same however the test is started. Every generated entry names
 * its module with a RELATIVE specifier (the entry sits at the copy's root):
 * an absolute path written into the entry would change the bundle, so the
 * directory may be random and the size is the same in any of them. The base
 * number comes from `git archive 4ee2724 packages/render/src
 * packages/barmark/src packages/fretboard/src tsconfig.json`, built the same
 * way.
 *
 * When this test fails for a reason other than diagrams (the parser or the
 * grid grew, or Bun was upgraded): replace BEFORE_DIAGRAMS with the element's
 * new size, measured by this test, minus what diagrams cost (6,558 when
 * written; unchanged unless the diagram code changed too), and say both
 * numbers and the reason in the commit. BUDGET is the product owner's and changes only on his
 * say.
 */
const BEFORE_DIAGRAMS = 56_514;
// Kevin's decision (design §6.2): 5,500 at first, raised on 2026-11-13 once the
// built feature measured 6,539 bytes and no trimming could close the gap.
const BUDGET = 6_750;

/** The sources the element's bundle reads, copied beside the root tsconfig. */
function copySources(dir: string): void {
	cpSync(join(ROOT, "tsconfig.json"), join(dir, "tsconfig.json"));
	for (const pkg of ["render", "barmark", "fretboard"])
		cpSync(join(ROOT, "packages", pkg, "src"), join(dir, "packages", pkg, "src"), {
			recursive: true,
		});
}

/** A minified browser bundle of everything `source` imports, nothing external. */
async function bundle(dir: string, name: string, source: string): Promise<string> {
	const entry = join(dir, `${name}.ts`);
	writeFileSync(entry, source);
	const built = await Bun.build({ entrypoints: [entry], minify: true, target: "browser" });
	expect(built.success).toBe(true);
	const code = await built.outputs[0]?.text();
	if (!code) throw new Error("empty bundle");
	return code;
}

const gzipped = (code: string) => gzipSync(code, { level: 9 }).length;

/** Runs `check` on a temp directory holding the copied sources, then removes it. */
async function inCopy<T>(check: (dir: string) => Promise<T>): Promise<T> {
	const dir = mkdtempSync(join(tmpdir(), "barmark-render-size-"));
	try {
		copySources(dir);
		return await check(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

const elementEntry = 'export * from "./packages/render/src/element.ts";\n';

test("the bundles that are measured work", async () => {
	await inCopy(async (dir) => {
		// The measured bundle itself loads without throwing. It registers the
		// element only where there is a DOM, which Bun lacks, so it exposes
		// what element.ts exports.
		const measured = join(dir, "measured.js");
		writeFileSync(measured, await bundle(dir, "element", elementEntry));
		const element = await import(measured);
		expect(typeof element.optionsFromAttributes).toBe("function");
		expect(
			element.optionsFromAttributes({
				getAttribute: (n: string) => (n === "chord-diagrams" ? "guitar" : null),
				hasAttribute: () => false,
			}).chordDiagrams,
		).toBe("guitar");
		// The same code through the root entry renders a chart with the strip.
		const file = join(dir, "run.js");
		writeFileSync(
			file,
			await bundle(dir, "run", 'export { renderChart } from "./packages/render/src/index.ts";\n'),
		);
		const html: string = (await import(file)).renderChart("| C | G |", { chordDiagrams: "guitar" });
		expect(html).toContain("bm-diagrams");
		expect(html).toContain("bm-diagram-svg");
	});
});

const bytesOf = (n: number) => n.toLocaleString("en-US");
test(`the element is at most ${bytesOf(BEFORE_DIAGRAMS + BUDGET)} bytes gzipped (a limit re-anchored at ${bytesOf(BEFORE_DIAGRAMS)} before chord diagrams, plus their ${bytesOf(BUDGET)} budget)`, async () => {
	const bytes = await inCopy(async (dir) => gzipped(await bundle(dir, "element", elementEntry)));
	console.log(`element: ${bytes} gzipped`);
	expect(bytes).toBeLessThanOrEqual(BEFORE_DIAGRAMS + BUDGET);
});
