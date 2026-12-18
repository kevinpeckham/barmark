import { DIAGRAM_VIEW } from "./diagram.js";
import { FONT_FAMILY } from "./font.js";

/**
 * The chart's styles. Everything is sized in em from `--barmark-size`, so
 * text size and zoom scale the chart; colours come from the palettes below
 * unless the page sets the `--barmark-*` custom properties.
 */

/**
 * Text sizes as fractions of the chord size, `--barmark-size` (1rem unless
 * the page sets it). Chosen on barmark.dev, 2026-11-01: at the default size
 * nothing a reader needs is under 12px. The superscript is a fraction of its
 * chord and the octave of its note name; everything else of the chord size.
 */
export const SIZES = {
	title: 1.16,
	meta: 1,
	directive: 0.97,
	heading: 0.77,
	text: 0.9,
	noChord: 1.03,
	noteNames: 0.9,
	syllables: 0.9,
	superscript: 0.84,
	octave: 0.79,
	tuplet: 0.84,
	repeat: 0.97,
	diagnostics: 0.97,
	barNumber: 0.84,
	meter: 0.77,
	cut: 0.77,
};

/**
 * A rehearsal mark's box, in chord sizes. A later line's number hangs on the
 * cell that starts the line, in em of what it hangs on: every such cell is
 * drawn at the chord size but this box, so the number on it is divided by
 * this. Not `--barmark-size`, which in `em` or `%` would resolve against the
 * cell, not the host.
 */
const MARK_BOX = 0.85;

/** Lengths, in chord sizes: the bar-number gutter, the narrowest bar (a D7sus4 bar), the gap under a heading. */
const GUTTER = 2.06;
export const MIN_BAR = 4.68;
const HEADING_GAP = 0.645;
/** Space between consecutive bar rows, so one row's bar lines don't run into the next. */
const ROW_GAP = 0.35;
/**
 * The triplet bracket, in chord sizes: its line sits this far below the top
 * of the number, with hooks this long, drawn either side of the number so
 * nothing is painted over it and any paper shows through.
 */
const BRACKET = { top: 0.6, hook: 0.3, line: 0.06 };
/**
 * A singing line's lines, in chord sizes: the note's (the chart's line
 * height), then each verse's under it. The verse numbers left of the first
 * bar sit on the verses' lines, below the bar's top padding and the note's.
 * A singing bar spaces its slots by beat: equal grid columns, each as wide
 * as the widest note or syllable.
 */
const SUNG = { note: 1.3, verse: 1.25, barTop: 0.65 };
/** The single note's ring, in its own em: padding, and the border it spills past. */
const RING = { y: 0.21, x: 0.5, border: 0.07 };

const em = (n: number) => `${Number(n.toFixed(3))}em`;
/** A length in chord sizes, in the em of text at `size`. */
const at = (size: number, length: number) => em(length / size);

export type Palette = { ink: string; paper: string; muted: string; rule: string; accent: string };

/** Both pass WCAG AA on their paper (tests/contrast.test.ts). */
export const PALETTES: { light: Palette; dark: Palette } = {
	light: { ink: "#1d1d1f", paper: "#fffdf8", muted: "#6a6052", rule: "#4a4a4a", accent: "#9a4a12" },
	dark: { ink: "#ece8e0", paper: "#1b1a18", muted: "#a8a092", rule: "#8f897f", accent: "#e8a56a" },
};

/** Section widths, in em, at which a section stops aligning columns and wraps its rows. */
export const FIT_STEPS = Array.from({ length: 23 }, (_, i) => 8 + i * 4);

const colours = (p: Palette) =>
	(Object.keys(p) as (keyof Palette)[])
		.map((k) => `--bm-${k}:var(--barmark-${k},${p[k]});`)
		.join("");

/**
 * A section's column tracks: the gutter (bar numbers, or part labels as wide
 * as the longest), a track per cell, and the repeat count's.
 */
const CELLS = "repeat(var(--bm-cols),auto) auto";
const TRACKS = {
	numbers: `${em(GUTTER)} ${CELLS}`,
	bare: CELLS,
	parts: `calc(${em(GUTTER + 0.9)} + var(--bm-label-chars) * .62em) ${CELLS}`,
};

const SANS = `system-ui,-apple-system,"Segoe UI",sans-serif`;
/** The meta line, directives, headings and diagnostics. */
const LABEL = `var(--barmark-label-font,${SANS})`;
/** Fonts holding the beat notes outside the Basic Multilingual Plane (𝅗𝅥 U+1D15E, 𝅘𝅥𝅯 U+1D161), tried before the label's. */
const SYMBOLS = `"Apple Symbols","Segoe UI Symbol","Noto Music",Symbola`;
/** Lyrics and note lines: a serif every system has, with a true italic (Edwin has none). */
const TEXT = "var(--barmark-text-font,Georgia,serif)";
const CHART_FONT = `var(--barmark-font,"${FONT_FAMILY}","Edwin",Georgia,serif)`;

const css = `
:host{all:initial;display:block}
.bm-chart{${colours(PALETTES.light)}
	container:bm/inline-size;
	font-family:${CHART_FONT};
	font-size:var(--barmark-size,1rem);
	line-height:1.3;color:var(--bm-ink);background:var(--bm-paper);
	padding:1em 1.2em;box-sizing:border-box;text-align:start}
.bm-chart *{box-sizing:border-box}
.bm-chart[data-theme="dark"]{${colours(PALETTES.dark)}color-scheme:dark}
@media (prefers-color-scheme:dark){.bm-chart[data-theme="auto"]{${colours(PALETTES.dark)}color-scheme:dark}}
@media print{.bm-chart[data-theme]{${colours(PALETTES.light)}color-scheme:light}}
.bm-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.bm-header{margin-bottom:.8em}
.bm-title{font-size:${em(SIZES.title)};font-weight:normal;margin:0 0 .15em}
.bm-credits{font-family:${LABEL};font-size:${em(SIZES.meta)};margin:0 0 .15em}
.bm-copyright{font-family:${LABEL};font-size:${em(SIZES.meta)};color:var(--bm-muted);margin-top:1.5em}
.bm-copyright p{margin:0}
.bm-beat{font-family:${SYMBOLS},${LABEL}}
.bm-meta{font-family:${LABEL};font-size:${em(SIZES.meta)};color:var(--bm-muted);margin:0}
.bm-directive{grid-column:1/-1;display:flex;align-items:baseline;gap:.4em;margin:.9em 0 .3em ${at(SIZES.directive, GUTTER)};font-family:${LABEL};font-size:${em(SIZES.directive)};color:var(--barmark-directive,var(--bm-muted))}
.bm-directive::after{content:"";flex:1;align-self:center;margin-left:.4em;border-top:.06em solid var(--bm-rule);opacity:.6}
.bm-section{margin-top:.9em}
.bm-heading{display:flex;align-items:center;gap:.5em;margin:0 0 ${at(SIZES.heading, HEADING_GAP)} ${at(SIZES.heading, GUTTER)};font:600 ${em(SIZES.heading)}/1 ${LABEL};letter-spacing:.08em;text-transform:uppercase;color:var(--bm-ink)}
.bm-rehearsal{border:.12em solid currentColor;padding:.15em .35em;border-radius:.15em;letter-spacing:0}
.bm-times{font:italic 1.2em/1 Georgia,serif;text-transform:none;letter-spacing:0;color:var(--bm-muted)}
.bm-grid{display:grid;grid-template-columns:${TRACKS.numbers};width:max-content;max-width:100%}
.bm-chart[data-bar-numbers="off"] .bm-grid{grid-template-columns:${TRACKS.bare}}
.bm-chart[data-wrap="off"] .bm-grid{max-width:none}
.bm-row,.bm-system{display:contents}
.bm-chart[data-parts] .bm-grid{grid-template-columns:${TRACKS.parts}}
.bm-chart[data-parts] .bm-bar-number{width:auto;justify-content:flex-end;gap:.35em;padding-right:.45em}
.bm-part-row>.bm-bar-number{border-right:.15em solid var(--bm-rule)}
.bm-part-label{margin-right:auto}
.bm-part-label{font-family:${LABEL};font-weight:600;color:var(--bm-ink)}
.bm-tacet-bar .bm-bar-body{font-family:${LABEL};font-style:italic;color:var(--bm-muted)}
:is(.bm-row,.bm-system,.bm-error)+.bm-system>.bm-row:first-child>*,.bm-system+.bm-row>*{margin-top:${em(ROW_GAP * 2)}}
.bm-row+.bm-row>*{margin-top:${em(ROW_GAP)}}
.bm-row+.bm-row>.bm-bar-number{margin-top:${at(SIZES.barNumber, ROW_GAP)}}
.bm-bar-number{display:flex;flex:none;align-items:baseline;width:${at(SIZES.barNumber, GUTTER)};padding-top:${at(SIZES.barNumber, 0.65)};font:${em(SIZES.barNumber)}/1 ${SANS};color:var(--bm-muted)}
.bm-bar-number::before{content:"\\200b";font:${em(1 / SIZES.barNumber)}/1.3 ${CHART_FONT}}
.bm-chart[data-bar-numbers="off"] :is(.bm-heading,.bm-text,.bm-directive){margin-left:0}
.bm-bar{position:relative;display:flex;align-items:baseline;min-width:${em(MIN_BAR)};min-height:2.2em;padding:.65em .7em .25em;border-right:.075em solid var(--bm-rule)}
.bm-row>div.bm-bar:first-of-type{border-left:.075em solid var(--bm-rule)}
.bm-row>div.bm-bar[data-repeat-start]{border-left:.25em double var(--bm-rule)}
.bm-row>div.bm-bar[data-repeat-end]{border-right:.25em double var(--bm-rule)}
.bm-bar-body{display:flex;flex:1;align-items:baseline;gap:.6em}
.bm-bar-body>:not(.bm-meter,.bm-cut){flex:1 1 0;min-width:max-content}
.bm-repeat{display:flex;align-items:center;padding-left:.4em;white-space:nowrap}
.bm-repeat .bm-times{font-size:${em(SIZES.repeat)}}
.bm-chord{white-space:nowrap}
.bm-chord sup{font-size:${em(SIZES.superscript)};vertical-align:.55em;line-height:0}
.bm-chord sub{font-size:${em(SIZES.octave)};line-height:0}
.bm-hold,.bm-unknown,.bm-brace,.bm-simile{color:var(--bm-muted)}
.bm-unread{color:var(--bm-accent);text-decoration:underline wavy var(--bm-accent);text-decoration-thickness:.08em;text-underline-offset:.25em}
.bm-nc{font-size:${em(SIZES.noChord)};letter-spacing:.06em}
.bm-silence{display:inline-block;width:.9em;height:.32em;background:var(--bm-ink);vertical-align:.25em}
.bm-ring,.bm-notes{font-size:${em(SIZES.noteNames)}}
.bm-ring{display:inline-block;min-width:1.4em;padding:${em(RING.y)} ${em(RING.x)};margin:${em(-(RING.y + RING.border))} 0;border:${em(RING.border)} solid currentColor;border-radius:1em;text-align:center}
.bm-notes{display:inline-flex;gap:.3em;align-items:baseline}
.bm-notes u{text-decoration-thickness:.08em;text-underline-offset:.15em}
.bm-group{position:relative;display:inline-flex;gap:.45em;align-items:baseline}
.bm-tuplet{position:absolute;left:0;right:0;top:-1.25em;display:flex;justify-content:center;font:italic 600 ${em(SIZES.tuplet)}/1 Georgia,serif;color:var(--bm-muted)}
.bm-tuplet::before,.bm-tuplet::after{content:"";flex:1;align-self:flex-start;margin-top:${at(SIZES.tuplet, BRACKET.top)};height:${at(SIZES.tuplet, BRACKET.hook)};border:${at(SIZES.tuplet, BRACKET.line)} solid var(--bm-muted);border-bottom:none}
.bm-tuplet::before{border-right:none;margin-right:.3em}
.bm-tuplet::after{border-left:none;margin-left:.3em}
.bm-meter{display:inline-flex;flex-direction:column;align-items:center;align-self:center;font:700 ${em(SIZES.meter)}/.95 ${SANS};color:var(--bm-muted)}
.bm-fermata-glyph{display:block;color:var(--bm-ink)}
.bm-row>div.bm-direction{min-width:0;padding-inline:.35em;border-right:none;align-items:flex-start;color:var(--bm-ink)}
.bm-sign{display:inline-block;vertical-align:middle}
.bm-direction-words{font:italic ${em(SIZES.repeat)}/1.2 Georgia,serif;white-space:nowrap}
.bm-row>div.bm-mark{min-width:0;padding-inline:.3em;border-right:none;align-items:flex-start}
.bm-box{display:inline-block;padding:.05em .3em;border:.08em solid var(--bm-ink);border-radius:.15em;font:700 ${String(MARK_BOX).replace(/^0/, "")}em/1.1 system-ui,sans-serif;color:var(--bm-ink)}
.bm-worded{position:relative}
.bm-marked{position:relative;display:inline-flex;align-items:baseline}
.bm-push{font:700 .8em/1 system-ui,sans-serif;color:var(--bm-muted);margin-right:.08em}
.bm-artic{position:absolute;left:50%;top:-.95em;transform:translateX(-50%);font:700 .7em/1 system-ui,sans-serif;color:var(--bm-ink)}
.bm-marked[data-push]>.bm-artic{left:calc(50% + .25em)}
.bm-pedal{position:absolute;left:0;bottom:-1.05em;font:italic 600 .62em/1 Georgia,serif;color:var(--bm-muted);white-space:nowrap}
.bm-dotted{display:inline-flex;align-items:baseline}
.bm-dot{font-weight:700;margin-left:.05em}
.bm-bar:has(.bm-pedal){padding-bottom:1.05em}
.bm-words{position:absolute;left:0;top:-1.05em;font:italic .62em/1 Georgia,serif;color:var(--bm-muted);white-space:nowrap}
.bm-bar>.bm-words-end{left:auto;right:.5em;top:.15em}
.bm-bar[data-ending]::after{content:attr(data-ending);position:absolute;left:.45em;top:.2em;font:italic .75em/1 Georgia,serif;color:var(--bm-muted)}
.bm-ending>.bm-bar{border-top:.06em solid var(--bm-muted)}
.bm-ending>.bm-bar[data-ending]{box-shadow:inset .06em 0 var(--bm-muted)}
.bm-bar[data-tempo-change]::before{content:"";position:absolute;inset:.15em 0 auto;border-top:.08em dashed var(--barmark-directive,var(--bm-muted))}
.bm-bar[data-cut]{outline:.08em dashed var(--bm-muted);outline-offset:-.25em}
.bm-cut{position:absolute;top:.3em;right:.45em;font:${em(SIZES.cut)}/1 ${SANS};color:var(--bm-muted)}
.bm-pitch{font-size:${em(SIZES.noteNames)}}
.bm-sung{display:inline-flex;flex-direction:column}
.bm-sung-note{height:${em(SUNG.note)}}
.bm-sings .bm-bar-body{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;column-gap:.6em;align-items:baseline}
.bm-sings .bm-bar-body:has(>.bm-meter){grid-template-columns:auto}
.bm-sings .bm-meter{align-self:start}
.bm-under{height:${at(SIZES.syllables, SUNG.verse)}}
.bm-verse-numbers{position:absolute;right:100%;top:${em(SUNG.barTop + SUNG.note)};display:flex;flex-direction:column;align-items:flex-end;margin-right:.45em}
.bm-verse-numbers>.bm-verse{height:${at(SIZES.barNumber, SUNG.verse)};line-height:${at(SIZES.barNumber, SUNG.verse)}}
.bm-verse{font:italic ${em(SIZES.barNumber)} ${SANS};color:var(--bm-muted)}
.bm-bar-stack{display:flex;flex:1;flex-direction:column}
.bm-bar-stack>.bm-bar-body{flex:none}
.bm-beats{position:relative;display:flex;align-items:baseline;gap:.3em;margin-top:.15em}
.bm-beats>.bm-syllable-slot{flex:1 1 0;min-width:max-content}
.bm-beats>.bm-verse{position:absolute;right:calc(100% + ${at(SIZES.barNumber, 0.7 + 0.45)})}
:is(.bm-syllable-slot,.bm-under){display:flex;align-items:baseline;gap:.3em;font:italic ${em(SIZES.syllables)}/${SUNG.verse / SIZES.syllables} ${TEXT};color:var(--barmark-lyrics,var(--bm-ink));white-space:nowrap}
.bm-syllable{display:flex;flex:1;align-items:baseline}
.bm-hyphen{flex:1;text-align:center;padding-inline:.15em}
.bm-extender{flex:1;min-width:.8em;align-self:flex-end;margin-bottom:.3em;border-bottom:.07em solid currentColor}
.bm-text{grid-column:1/-1;margin:.2em 0 .5em ${at(SIZES.text, GUTTER)};font-family:${TEXT};font-size:${em(SIZES.text)}}
.bm-note{font-style:italic;color:var(--barmark-note,var(--bm-ink))}
.bm-error{grid-column:1/-1;margin:.3em 0}
.bm-error code{font:.7em/1.4 ui-monospace,Menlo,Consolas,monospace;text-decoration:underline wavy var(--bm-accent);text-decoration-thickness:.08em;text-underline-offset:.25em;white-space:pre-wrap}
.bm-diagnostics{margin:1em 0 0;padding-left:1.2em;font:${em(SIZES.diagnostics)}/1.5 ${LABEL};color:var(--bm-muted)}
.bm-diagnostics .bm-error{color:var(--bm-accent)}
@media (forced-colors:active){
	.bm-bar,.bm-row>div.bm-bar:first-of-type,.bm-row>div.bm-bar[data-repeat-start],.bm-row>div.bm-bar[data-repeat-end]{border-color:CanvasText}
	.bm-ring,.bm-tuplet::before,.bm-tuplet::after,.bm-extender{border-color:CanvasText}
	.bm-silence{background:CanvasText;forced-color-adjust:none}
	.bm-bar[data-cut]{outline-color:CanvasText}
}
${FIT_STEPS.map((w) => {
	const g = `.bm-chart:not([data-wrap="off"]) .bm-grid[data-fit="${w}"]`;
	return `@container bm (max-width:${w}em){${g}{display:block}${g}>.bm-row{display:flex;flex-wrap:wrap;row-gap:${em(ROW_GAP)}}${g} .bm-empty{display:none}${g} .bm-bar{flex:0 1 auto;max-width:100%;border-left:.075em solid var(--bm-rule);margin-left:-.075em}${g} :is(.bm-bar-body,.bm-group,.bm-notes){flex-wrap:wrap}${g} .bm-bar-body>*{flex:1 1 auto;min-width:auto}}`;
}).join("\n")}
`;

/**
 * `columns: "row"`: each row, and each system with its parts' rows, is its
 * own grid on the section's tracks, so its cells size to their own content.
 * The section's grid only stacks them. Where a section wraps, a system
 * stands aside again, as in the shared layout. Appended after the shared
 * rules, which it leaves byte for byte as they were.
 */
const ROW = '.bm-chart[data-columns="row"]';
const OWN = ":is(.bm-grid>.bm-row,.bm-system)";
const rowCss = `
${ROW} ${OWN}{display:grid;grid-column:1/-1;justify-self:start;grid-template-columns:${TRACKS.numbers}}
${ROW}[data-bar-numbers="off"] ${OWN}{grid-template-columns:${TRACKS.bare}}
${ROW}[data-parts] ${OWN}{grid-template-columns:${TRACKS.parts}}
${FIT_STEPS.map((w) => `@container bm (max-width:${w}em){${ROW}:not([data-wrap="off"]) .bm-grid[data-fit="${w}"]>.bm-system{display:contents}}`).join("\n")}
`;

/** Collapse the readable source above: whitespace around punctuation and between rules. */
const minify = (text: string) =>
	text
		.replace(/\n\s*/g, "")
		.replace(/\s*([{};,>])\s*/g, "$1")
		.replace(/:\s+/g, ":");

/** The rules only `columns: "row"` uses, at the stylesheet's end. */
export const ROW_COLUMNS_CSS = minify(rowCss);

/**
 * A section holding a system (several parts' rows sharing bar columns). A
 * section's fit (`data-fit`) is estimated from its plain rows only, so one
 * made of systems never reaches its wrap and its grid, held to its box by
 * `max-width:100%`, squeezed its columns down to each bar's least width
 * until chords ran into the next bar. Here such a grid keeps its columns at
 * their content's width and, too wide for its box, scrolls inside the
 * chart, its parts' bar lines still together. Where the section does wrap
 * (its plain rows are wider still), it is held to its box again and wraps
 * as before. Only the system's bars may widen the grid: a line spanning
 * it (text, a note, a directive, an unreadable row in the section or among
 * a system's parts) is held to the chart's box, margin and all, as the grid
 * held it, so it wraps where it did. The scrolling chart is positioned, so
 * it holds the spoken spans placed absolutely outside any bar (a repeat
 * count's, an unreadable row's) and they no longer widen the page. On
 * screen only: a printed chart is drawn as it was. Appended after the "row"
 * rules, selecting with `:has()`, so no chart's markup changes and a chart
 * without systems is styled byte for byte as before. Where the system wrap's
 * rules (below, at the stylesheet's end) are supported, a system too wide
 * wraps instead (with its labels above its bars where the label column and
 * the widest bar together are wider than the box), and these rules are what
 * is left where one bar alone is wider than the box.
 */
const HAS_SYSTEM = ":has(>.bm-system)";
const WRAPS = '.bm-chart:not([data-wrap="off"])';
const SPANS = `${WRAPS} .bm-grid${HAS_SYSTEM}>`;
const systemFitCss = `
@media screen{
${WRAPS}:has(.bm-system){overflow-x:auto;position:relative}
.bm-grid${HAS_SYSTEM}{max-width:none}
${WRAPS} .bm-grid${HAS_SYSTEM} .bm-error{max-width:calc(100cqi - var(--bm-a,0) * var(--bm-vr,0) * 1em)}
${SPANS}.bm-text{max-width:calc(100cqi - ${at(SIZES.text, GUTTER)})}
${SPANS}.bm-directive{max-width:calc(100cqi - ${at(SIZES.directive, GUTTER)})}
${WRAPS}[data-bar-numbers="off"] .bm-grid${HAS_SYSTEM}>:is(.bm-text,.bm-directive){max-width:100cqi}
${FIT_STEPS.map((w) => `@container bm (max-width:${w}em){${WRAPS} .bm-grid[data-fit="${w}"]${HAS_SYSTEM}{max-width:100%}}`).join("\n")}
}
`;

/** The system rules, at the stylesheet's very end. */
export const SYSTEM_FIT_CSS = minify(systemFitCss);

/**
 * `barNumbers: "played"`: the gutter is a track that grows to its numbers
 * (`1 · 5 · 9`, `~101 … ~137`), on one line, and at least as wide as the
 * chart's longest row of them needs, estimated from `--bm-played-width` (em
 * of the numbers' text, from `html.ts`), so the sections and wrapped rows
 * still start their bars together. Not in `stylesheet`: played markup
 * carries these rules itself, so a chart of written numbers is styled byte
 * for byte as before.
 *
 * `playedIndent` is that minimum in the em of text at `size`: headings, text
 * lines and directives start where the bars do, as they do with written
 * numbers. Part labels' charts keep the written indent, as they do with
 * written numbers.
 */
const playedIndent = (size: number) =>
	`calc(max(${at(SIZES.barNumber, GUTTER)},var(--bm-played-width) * 1em + .5em) * ${Number((SIZES.barNumber / size).toFixed(4))})`;
const IS_PLAYED = '[data-bar-numbers="played"]';
const PLAYED = `.bm-chart${IS_PLAYED}`;
const playedCss = `
${PLAYED} .bm-grid,${ROW}${IS_PLAYED} ${OWN}{grid-template-columns:auto ${CELLS}}
${PLAYED} .bm-bar-number{width:auto;min-width:max(${at(SIZES.barNumber, GUTTER)},calc(var(--bm-played-width) * 1em + .5em));padding-right:.5em;white-space:nowrap}
${PLAYED}[data-parts] .bm-bar-number{min-width:calc(var(--bm-label-chars) * .62em + var(--bm-played-width) * 1em + 1.4em)}
${PLAYED}:not([data-parts]) .bm-heading{margin-left:${playedIndent(SIZES.heading)}}
${PLAYED}:not([data-parts]) .bm-text{margin-left:${playedIndent(SIZES.text)}}
${PLAYED}:not([data-parts]) .bm-directive{margin-left:${playedIndent(SIZES.directive)}}
`;
export const PLAYED_CSS = minify(playedCss);

/**
 * How many chord em the played gutter's minimum is wider than the written
 * gutter, from the numbers' width (`--bm-played-width`) and, with part
 * labels, the longest label's characters: what a section's fit adds.
 */
export function playedGutterExtra(width: number, labels: number | null): number {
	const played =
		labels === null
			? SIZES.barNumber * Math.max(GUTTER / SIZES.barNumber, width + 0.5)
			: SIZES.barNumber * (labels * 0.62 + width + 1.4);
	const written = labels === null ? GUTTER : GUTTER + 0.9 + labels * 0.62;
	return Math.max(0, played - written);
}

/**
 * A chord diagram, in chord sizes. A viewBox unit is 3.5/78 of a chord size,
 * so strings stand .45em apart in either image. A wide drawing (one with a
 * fret number) moves left by the room its number takes, and its item
 * (`bm-diagram-fr`) pads that much on the left, so its strings sit over the
 * name as a narrow drawing's do, and nothing reaches into the next item. The
 * frame of a diagram with no shape is as tall as a drawing, a little wider
 * so its words break in three lines; it and the note are in small print.
 */
const UNIT = 3.5 / 78;
const DIAGRAM = {
	narrow: DIAGRAM_VIEW.narrow * UNIT,
	wide: DIAGRAM_VIEW.wide * UNIT,
	label: DIAGRAM_VIEW.label * UNIT,
	height: DIAGRAM_VIEW.height * UNIT,
	frame: 4.9,
	small: 0.6,
	/** A note set's name: three notes to a line. */
	set: 5.6,
};

/** The strip of chord diagrams (design 5): only charts drawn with `chordDiagrams` use it. */
const diagramsCss = `
.bm-diagrams ul{display:flex;flex-wrap:wrap;gap:.5em .6em;margin:0 0 .3em;padding:0;list-style:none}
.bm-diagram{display:flex;flex-direction:column;align-items:center;text-align:center;break-inside:avoid}
.bm-diagram-fr{padding-left:${em(DIAGRAM.label)}}
.bm-diagram-svg{fill:var(--bm-ink);display:block;width:${em(DIAGRAM.narrow)};height:${em(DIAGRAM.height)}}
.bm-dg-fr{width:${em(DIAGRAM.wide)};margin-left:${em(-DIAGRAM.label)}}
.bm-diagram-none{display:flex;align-items:center;justify-content:center;width:${at(DIAGRAM.small, DIAGRAM.frame)};height:${at(DIAGRAM.small, DIAGRAM.height)};padding:.3em;border:.1em dashed var(--bm-rule);border-radius:.4em;text-wrap:balance}
:is(.bm-diagram-none,.bm-diagram-note){font:${em(DIAGRAM.small)}/1.2 ${LABEL};color:var(--bm-muted)}
.bm-diagram-note{max-width:${at(DIAGRAM.small, DIAGRAM.frame)}}
.bm-diagram-name{padding-top:.35em;line-height:1.2}
.bm-diagram-set{max-width:${em(DIAGRAM.set)};white-space:normal}
:is(.bm-diagram-voicing,.bm-diagram-numeral){display:block;font-size:.75em;color:var(--bm-muted)}
.bm-diagram-voicing{max-width:${at(0.75, DIAGRAM.frame)}}
.bm-dg-grid{fill:none;stroke:var(--bm-rule);stroke-width:1.2}
.bm-dg-mark{fill:none;stroke:var(--bm-muted);stroke-width:1.3}
.bm-dg-fret{fill:var(--bm-muted);font-family:${TEXT};text-anchor:end}
@media (forced-colors:active){.bm-diagrams{--bm-rule:CanvasText;--bm-muted:CanvasText;--bm-ink:CanvasText}}
`;

/** The strip's rules, between the shared rules and the row rules, so a chart drawn without it is styled byte for byte as before. */
export const DIAGRAMS_CSS = minify(diagramsCss);

/**
 * `chordNotes`: a chord's notes in a small label. Pointed at, a chord shows
 * its own under it, from its left edge, or from its right edge in its bar's
 * later half (`data-end`), so the label stays under its bar; the label is the
 * chord's child, so the pointer can move onto it and it stays (WCAG 1.4.13).
 * A focused bar (`[tabindex]`; a tap focuses it too, so `:focus`, not
 * `:focus-visible`) shows every chord's notes at once in one box under the
 * bar, as wide as the bar, each chord with its notes kept on one line unless
 * it alone is wider than the box. Both are placed absolutely, so the grid
 * never moves, and both open downward, where what overflows a chart can be
 * scrolled to (the page, or a chart that scrolls sideways); upward they ran
 * off the top of the page or the scrolling chart, where nothing scrolls. A
 * chart that scrolls keeps the room for its own vertical scrollbar
 * (`scrollbar-gutter`), so a box under its last row that makes it scroll
 * down moves nothing. Never printed.
 */
const N = ".bm-noted>.bm-cn";
const BOX = ".bm-bar-notes";
const chordNotesCss = `
.bm-noted{position:relative}
${N},${BOX}{display:none;position:absolute;z-index:2;top:100%;padding:.1em .4em;background:var(--bm-paper);border:.07em solid var(--bm-rule);border-radius:.3em}
.bm-cn{font:${em(SIZES.barNumber)}/1.3 ${LABEL};color:var(--bm-ink)}
${N}{left:0;width:max-content;max-width:8em}
.bm-noted[data-end]>.bm-cn{left:auto;right:0}
.bm-noted:hover>.bm-cn{display:block}
${BOX}{left:0;right:0;flex-wrap:wrap;gap:0 .7em}
.bm-bar-note{max-width:100%}
${BOX} .bm-chord{color:var(--bm-muted)}
.bm-bar[tabindex]:focus>${BOX}{display:flex}
.bm-bar[tabindex]:focus ${N}{display:none}
.bm-bar[tabindex]:focus-visible{outline:.12em solid var(--bm-ink);outline-offset:-.2em}
.bm-chart[data-quiet] :is(.bm-cn,${BOX}){display:none!important}
@media screen{.bm-chart:has(.bm-system):has(.bm-bar[tabindex]){scrollbar-gutter:stable}}
@media print{.bm-cn,${BOX}{display:none!important}}
`;

/** The chord notes' rules, before the system wrap's: no chart drawn without `chordNotes` uses them. */
export const CHORD_NOTES_CSS = minify(chordNotesCss);

/**
 * A system too wide for its box wraps as a whole: every part's line breaks
 * at the same bar, each line of the system holding the same bars of every
 * part, one part under another. The markup stays part by part, as a screen
 * reader reads it; `html.ts` gives the system its fit step (`data-fit`,
 * estimated as a section's: from its whole section's lines with shared
 * columns, which it widens while it keeps them; from its own rows with
 * `columns: "row"`) and as numbers what a plain row's style says: its cells
 * up to its last bar in any part (`--bm-c`), its rows (`--bm-parts`), its
 * widest bar's em (`--bm-w`), its repeat count's em (`--bm-g`), its bars'
 * summed em (`--bm-u`, each column at its widest) and the cells after its last bar (`--bm-e`, `--bm-h`, `--bm-wl`); each row its
 * place (`--bm-p`) and each cell its index (`--bm-i`) and, after the last
 * bar, its place after it (`--bm-r`). The system is a grid of its own: on the
 * section's column tracks (`subgrid`) while the section is a grid, so its
 * bars line up with the plain rows' as before, and on tracks of its own
 * where the section wraps or the system does. Each cell goes to line `i / n` and column `i mod
 * n`, `n` (`--bm-n`) being every cell (one line) until the container
 * reaches the section's fit step, then the bars a line balanced, by the
 * plain row's arithmetic below (Kevin, 2026-12-07): every bar on one line
 * where they fit there by their summed widths, else as many of its widest
 * bar as the room holds past its label column and its count, then as few
 * lines as that needs, the bars shared evenly (`ceil(c / ceil(c / m))`),
 * and the cells after its last bar placed as a plain row's, except that a
 * system's columns are as wide as their widest bar on any line and never
 * narrower, so its line is budgeted at the widest for every column it
 * fills, and at that plus the cells for a line they lengthen (`--bm-xb`;
 * a plain row's last bar at its own `--bm-wl`). Off that step a
 * system keeps the section's columns, its count in their last
 * (`--bm-on` 0). A plain row and a system with the same needs break at the
 * same bars; the rules they share are written once, for both (`LINES`,
 * `OWN`).
 * A plain row wraps the same way once its section reaches its fit step
 * (Kevin, 2026-12-04, in place of the flex wrapping before it), with its
 * own sizes and a finer room: the box's width in whole em (`--bm-pr`, one
 * container step an em from 10em to 60em), less its gutter (`--bm-gn`, the
 * gutter's width as a number) and its repeat count (`--bm-g`, only when it
 * has one). Where its bars fit on one line by their summed widths (`--bm-u`
 * and the cells after the last bar, `--bm-o`), it takes one line
 * (2026-12-07). The cells after its last bar (`--bm-e` of them, `--bm-h` em) are
 * not shared among the lines and narrow none. The last bar and each of them
 * say their place after it (`--bm-r`, 0 for the bar). Where, by the
 * estimates, its line has room for them (`--bm-x`: its other bars at the
 * widest, the last bar's `--bm-wl`, them; or the row fits on one line), they follow it there; else they
 * are cells like any other, flowing after it in the `n` columns, and the last
 * bar moves to a new line (`--bm-s`) only where that puts it and them on one
 * line: whenever there are fewer of them than columns, they are on the last
 * bar's line. The repeat count follows the last cell on its line, or, where
 * even one bar and the count are wider than the room (`--bm-q` 0), takes a
 * line of its own. A bar is never narrower than its chords, so text larger
 * than the box can still scroll the page sideways. Every
 * later line starts as the first does (Kevin, 2026-12-04): the bar number
 * of its first bar (`--bm-b` on each cell, the number the bar is spoken by)
 * and in a system every part's label (`--bm-lb` on each part row), drawn as
 * generated text in the gutter from the line's first cell's aria-hidden
 * drawing, so nothing new is spoken; `--bm-gw` is the gutter's width.
 * Everything that decides a line is a plain number, never a length, so the
 * row, its cells and the number drawn on a cell (in a smaller type) read the
 * same count (`--bm-n`, and `--bm-k`, a cell's place on its line). Where even one bar beside the gutter is
 * wider than the box (large text), a plain row's gutter takes a line of its
 * own (`--bm-f` 0) and its bars go under it. A system at its fit step makes
 * the same test (`--bm-f`, by the same estimates); where its label column and
 * its widest bar do not fit (`--bm-a` 1, never off the fit step), the label
 * column goes: every line's first cell, the first line's too, draws its
 * part's label and number on a line of their own above the part's bars,
 * kept free by a row gap and the system's top padding of `ABOVE`: both
 * generated texts move up a line, the number's into a slot at the cell's
 * left edge as wide as the gutter a chart with no parts gives its numbers
 * (`--bm-ns`: `GUTTER`, a played chart's wider one, 0 with numbers off),
 * right-aligned in it as in the gutter, and the label's from the slot's end
 * to the box's, cut there. Every part's line has the same slot, so the
 * labels line up whether a line has a number or not, and the two never
 * meet; a start repeat's wider bar line (`--bm-rs`) is allowed for, so its
 * line's texts start where the others do. Only widths and positions the
 * stylesheet already computes are used. The gutter, whose
 * label and number a page may style (`::part(bar-number)`, `part-label`),
 * is put far off the box's start with no size and no room, by `!important`
 * limits and margins that a page's `::part()` rules cannot outweigh (in the
 * cascade a shadow tree's `!important` wins over the page's). Where a part
 * sings numbered verses (a voice line's `.bm-verse-numbers`, or a lyric
 * row's numbers under a chord part), the emptied label column keeps room
 * for their numbers: at least what the widest bar leaves by the estimate
 * with a tenth to spare (`--bm-ve`, taken from the room the bars a line are
 * counted from), and up to `VERSE_ROOM` where the bars as drawn leave it:
 * the system's `::before`, empty, `VERSE_ROOM` wide in the first column,
 * is what that column's `auto` grows to. That only works because such a
 * system is never wider than the box (`max-width`): its tracks are then
 * sized in the box, so the column grows only into what is really free,
 * never past the box (sized for its max-content, a section's grid would
 * give the column all of it). Where the labels stay, the item has no width
 * and the column is as before. Its bars move
 * off the box's edge by their bar line's width, so a verse's one digit fits
 * in the chart's own padding where the bars leave no room. An unreadable
 * part row spans every column but the emptied label column, the cells after
 * the last bar included, no wider than the box less the verse room (so it
 * widens no column past the box), and the bars a line are
 * counted from the box's whole width (`--bm-fm`, which the plain row's
 * `--bm-free` leaves as it was). There the cells after the last bar and the
 * repeat count stay on its line only with a tenth to spare on the widest bar
 * (`--bm-xb` and `--bm-q`): with the room the label column gave up, an
 * estimate that runs short would otherwise run them past the box. A later line starts with a bar
 * line: a plain row's cell draws one where it starts a line (`--bm-k` 0, or
 * off the fit step its own first-cell rule, `--bm-k0`). That rule leaves out
 * a `|:` cell, which keeps its sign: the fit step's flexible-wrap rule sets
 * a plain `.075em` line on every bar and outweighs the sign's own rule, so
 * the sign's style and width are said once more by a heavier selector
 * (`REPEAT_START`, after the gate's block; until 0.26.0 a wrapped `|:` drew a
 * plain bar line). And a wider gap than between parts comes before a system's; a
 * repeat count follows the last cell, on its
 * line (`--bm-on` is 1 at the system's own fit step, where it wraps; off it
 * the system keeps every cell on one line and the count the last column, on
 * its row even where one bar and the count are wider than the box). A bar's track is
 * never narrower than its content (`minmax(max-content,auto)`): where one
 * bar alone is wider than the box, or the estimates fall short, the chart
 * scrolls inside its box (the rules above). Gated on `subgrid`, `mod()` and
 * `round()` (Chrome 125, Firefox 118, Safari 16): an older browser keeps the
 * sideways scroll, and a plain row its flex wrapping. In print too, where
 * nothing scrolls. Appended at the stylesheet's very end.
 */
const SYS = `${WRAPS} .bm-system`;
/** The gap before a wrapped system's later line, in chord sizes: three times a row's. */
const LINE_GAP = ROW_GAP * 3;
/** The room a part's label line takes above its bars where the label column does not fit, in chord sizes. */
const ABOVE = 1;
/** The room verse numbers to 99 take left of a system's bars where its label column does not fit, in chord sizes. */
const VERSE_ROOM = 2;
const LINE = "var(--bm-ln)";
/** A plain row, or a system's part row: what holds a line's cells. */
const LINES = `${WRAPS} :is(.bm-grid>.bm-row,.bm-system>*)`;
/** A plain row: a section's own, not a system's part row. */
const PLAIN = `${WRAPS} .bm-grid>.bm-row`;
/** What a cell draws, aria-hidden: a later line's label and number are drawn on it, so they are never spoken. */
const DRAWN = ":is(.bm-bar-body,:is(.bm-fermata,.bm-mark,.bm-direction)>[aria-hidden])";
const GUTTER_TEXT = `${WRAPS} ${DRAWN}::before,${WRAPS} ${DRAWN}::after`;
/** The label column's width in chord sizes, with part labels: a number. */
const LABELS = `calc(${GUTTER + 0.9} + var(--bm-label-chars) * .62)`;
/**
 * Bars a line at a fit step: every bar where they fit on one line each at
 * its own width with a tenth to spare (`--bm-u`, with the cells after the
 * last bar, times 1.1: `--bm-o` 1; a sum of estimates has no slack, and
 * Firefox draws some bars 12 to 15 percent wider than Chromium;
 * there the tracks take each column's own width), else as many of the
 * widest as the room left (`--bm-free`) holds (`--bm-mo`, then `--bm-m`),
 * then as few lines as that needs, the bars shared evenly among them. Plain numbers only, so every element that reads
 * `--bm-n` reads the same count. Every `round()` writes its step, as the
 * gate tests it: Firefox before 125 and Safari before late 2024 drop a
 * declaration whose `round()` has none.
 */
const BALANCED =
	"--bm-m:clamp(1,var(--bm-mo),var(--bm-c));--bm-n:round(up,var(--bm-c)/round(up,var(--bm-c)/var(--bm-m),1),1)";
/**
 * A plain row's room, in em of the box: the widest `n` the box is at least
 * (`@container (min-width:n)`), every em from 10 to 60; past that the fit
 * step's. Measured on the examples at 320 to 430 px (2026-12-04): steps of
 * 2em cost the same gzipped and broke two rows more; of half an em, 3 bytes
 * more and one row fewer, for twice the rules.
 */
const ROOM_STEPS = Array.from({ length: 51 }, (_, i) => 10 + i);
/**
 * A `|:` keeps its double line at its section's fit step, in every browser:
 * after the gate's block, not in it, since the flexible wrap an older
 * browser keeps needs it too. Here and not beside the sign's own rule
 * because the rules before these stay byte for byte (the shared-columns
 * snapshots).
 */
const REPEAT_START = `${WRAPS} .bm-row>div.bm-bar[data-repeat-start]{border-left-style:double;border-left-width:.25em}`;
const sysWrapCss = `
@supports (grid-template-columns:subgrid) and (order:mod(3,2)) and (order:round(down,3.5,1)){
.bm-chart{--bm-ns:${GUTTER};--bm-gn:var(--bm-ns);--bm-gw:calc(var(--bm-gn) * 1em)}
.bm-chart[data-parts]{--bm-gn:${LABELS}}
.bm-chart[data-bar-numbers="off"]{--bm-ns:0}
${PLAYED}{--bm-ns:max(${GUTTER},var(--bm-played-width) * ${SIZES.barNumber} + ${0.5 * SIZES.barNumber})}
${PLAYED}[data-parts]{--bm-gn:max(${LABELS},(var(--bm-label-chars) * .62 + var(--bm-played-width) + 1.4) * ${SIZES.barNumber})}
.bm-grid{--bm-pr:0}
${SYS}{display:grid;grid-column:1/-1;justify-content:start;--bm-n:calc(var(--bm-c) + var(--bm-e,0));--bm-on:min(var(--bm-m,0),1);--bm-a:calc((1 - var(--bm-f)) * var(--bm-on));--bm-fm:calc(var(--bm-free) + (1 - var(--bm-f)) * (var(--bm-gn) - var(--bm-ve,0)));row-gap:calc(var(--bm-a) * ${em(ABOVE)});padding-top:calc(var(--bm-a) * ${em(ABOVE)});max-width:calc(100cqi + (1 - var(--bm-a)) * 999vw);--bm-t:minmax(max-content,auto)}
${WRAPS}:not([data-columns="row"]) .bm-system{grid-template-columns:subgrid}
${SYS} .bm-empty{display:none}
${SYS} .bm-bar{max-width:none;margin-left:0;inset-inline-start:calc(var(--bm-a,0) * .075em)}
${SYS} .bm-bar :is(.bm-bar-body,.bm-group,.bm-notes){flex-wrap:nowrap}
${SYS} .bm-bar-body>:not(.bm-meter,.bm-cut){flex:1 1 0;min-width:max-content}
${LINES}>.bm-bar{--bm-k:mod(var(--bm-i),var(--bm-n));--bm-ln:round(down,var(--bm-i)/var(--bm-n),1);grid-column:calc(var(--bm-k) + 2);grid-row:calc(var(--bm-ln) * var(--bm-parts,1) + var(--bm-p,1 - var(--bm-f)) + 1)}
${LINES}>.bm-bar:not([data-repeat-start]){border-left:calc((1 - min(var(--bm-k,var(--bm-k0)),1)) * .075em) solid var(--bm-rule)}
${SYS}>*>.bm-bar-number{grid-area:calc(var(--bm-p) + 1)/1}
${SYS}>.bm-row>.bm-bar-number{--bm-hd:calc(var(--bm-a,0) * 999vw);max-width:calc(999vw - var(--bm-hd))!important;max-height:calc(999vw - var(--bm-hd))!important;margin-inline-start:calc(var(--bm-hd) * -1)!important;margin-block-end:calc(var(--bm-hd) * -1)!important}
${SYS}:has(.bm-verse-numbers,.bm-beats>.bm-verse){--bm-vr:${VERSE_ROOM};--bm-ve:clamp(0,var(--bm-room0) + var(--bm-gn) - var(--bm-w) * 1.1,${VERSE_ROOM})}
${SYS}:has(.bm-verse-numbers,.bm-beats>.bm-verse)::before{content:"";grid-area:1/1;width:calc(var(--bm-a) * ${em(VERSE_ROOM)})}
${SYS}>.bm-error{grid-row:calc(var(--bm-p) + 1);grid-column:calc(1 + var(--bm-a,0))/calc(var(--bm-a,0) * (var(--bm-n) + 4 + var(--bm-e,0)) - 1)}
${LINES}>.bm-repeat{--bm-vi:var(--bm-z);--bm-q:clamp(1 - var(--bm-on,1),round(down,(var(--bm-room0) + (1 - var(--bm-f)) * (var(--bm-gn) - var(--bm-ve,0)) - var(--bm-w) * (1 + var(--bm-a,0) * .1) - var(--bm-g))/1000 + 1,1) + 1 - min(var(--bm-g),1),1);--bm-ln:calc(round(down,var(--bm-vi)/var(--bm-n),1) + 1 - var(--bm-q,1));--bm-col:calc(var(--bm-q,1) * (mod(var(--bm-vi),var(--bm-n)) + 1 + var(--bm-xe,0)) + 2);grid-column:var(--bm-col);grid-row:calc(var(--bm-ln) * var(--bm-parts,1) + var(--bm-p,1 - var(--bm-f)) + 1)}
${SYS}>.bm-row>.bm-repeat{grid-column:calc(var(--bm-on,0) * var(--bm-col) + (1 - var(--bm-on,0)) * (var(--bm-cols) + 2))}
${SYS}>.bm-row:first-child>:is(.bm-bar,.bm-repeat){margin-top:calc(min(${LINE},1) * ${em(LINE_GAP)})}
${WRAPS} :is(.bm-row,.bm-system,.bm-error)+.bm-system>.bm-row:first-child>:is(.bm-bar,.bm-repeat){margin-top:calc(${em(ROW_GAP * 2)} + min(${LINE},1) * ${em(LINE_GAP - ROW_GAP * 2)})}
${WRAPS} ${OWN}{--bm-room0:calc(max(var(--bm-pr),var(--bm-room)) - var(--bm-gn));--bm-free:calc(var(--bm-room0) - var(--bm-g));--bm-z:calc(var(--bm-c) - 1);--bm-o:clamp(0,round(down,(var(--bm-fm,var(--bm-free)) - (var(--bm-u) + var(--bm-h,0)) * 1.1)/1000 + 1,1),1);--bm-mo:max(round(down,var(--bm-fm,var(--bm-free))/var(--bm-w),1),var(--bm-o) * var(--bm-c));--bm-f:clamp(0,round(down,var(--bm-room0)/var(--bm-w),1),1)}
${PLAIN}{--bm-t:minmax(min-content,max-content);justify-content:start}
${PLAIN}>.bm-bar{margin-left:0;max-width:none;--bm-k0:1}
${PLAIN}>div.bm-bar:first-of-type{--bm-k0:0}
${PLAIN}>.bm-bar-number{grid-area:1/1/2/calc(2 + (1 - var(--bm-f)) * var(--bm-n))}
${PLAIN}>.bm-repeat{padding-left:calc(.4em - min(var(--bm-n,0),1) * .4em)}
${WRAPS} ${OWN}[style*="--bm-e:"]{--bm-kl:mod(var(--bm-z),var(--bm-n));--bm-xb:calc(var(--bm-kl) * var(--bm-w) + var(--bm-wl) + var(--bm-h));--bm-x:clamp(var(--bm-o),round(down,(var(--bm-free) + (1 - var(--bm-f)) * (var(--bm-gn) - var(--bm-ve,0)) - var(--bm-xb))/1000 + 1,1),1);--bm-s:calc((1 - var(--bm-x)) * clamp(0,var(--bm-kl) + var(--bm-e) - var(--bm-n) + 1,1) * clamp(0,var(--bm-n) - var(--bm-e),1) * (var(--bm-n) - var(--bm-kl)))}
${WRAPS} .bm-grid>.bm-system[style*="--bm-e:"]{--bm-xb:calc((min(var(--bm-kl) + var(--bm-e) + 1,var(--bm-n)) * var(--bm-w) + clamp(0,var(--bm-kl) + var(--bm-e) + 1 - var(--bm-n),1) * var(--bm-h)) * (1 + var(--bm-a) * .1))}
${LINES}>.bm-bar[style*="--bm-r:"]{--bm-vi:calc(var(--bm-z) + var(--bm-s,0) + var(--bm-r));--bm-k:calc(var(--bm-x,1) * (var(--bm-kl) + var(--bm-r)) + (1 - var(--bm-x,1)) * mod(var(--bm-vi),var(--bm-n)));--bm-ln:calc(var(--bm-x,1) * round(down,var(--bm-z)/var(--bm-n),1) + (1 - var(--bm-x,1)) * round(down,var(--bm-vi)/var(--bm-n),1))}
${WRAPS} :is(.bm-grid>.bm-row[style*="--bm-e:"],.bm-system[style*="--bm-e:"]>*)>.bm-repeat{--bm-vi:calc(var(--bm-z) + (1 - var(--bm-x,1)) * (var(--bm-s,0) + var(--bm-e)));--bm-xe:calc(var(--bm-x,1) * var(--bm-e))}
${PLAIN} .bm-times{margin-left:calc(min(var(--bm-n,0),1) * ${at(SIZES.repeat, 0.4)})}
${GUTTER_TEXT}{--bm-v:calc((1 - min(var(--bm-k,1),1)) * max(min(var(--bm-i,0),1) * var(--bm-f,1),var(--bm-a,0)));position:absolute;box-sizing:border-box;top:calc(var(--bm-a,0) * ${at(SIZES.barNumber, -(0.65 + 1.3))});inset-inline-end:calc(100% - var(--bm-a,0) * var(--bm-v) * var(--bm-gw) / ${SIZES.barNumber});width:calc(var(--bm-gw) / ${SIZES.barNumber});padding-top:${at(SIZES.barNumber, 0.65)};font:${em(SIZES.barNumber)}/${Number((1.3 / SIZES.barNumber).toFixed(3))} ${SANS};color:var(--bm-muted);--bm-mr:round(down,${at(SIZES.barNumber, 0.075)},1px);margin-right:var(--bm-mr);white-space:nowrap;pointer-events:none;opacity:var(--bm-v)}
${WRAPS} .bm-row>.bm-mark>.bm-box::before,${WRAPS} .bm-row>.bm-mark>.bm-box::after{font-size:${em(Number((SIZES.barNumber / MARK_BOX).toFixed(4)))}}
${WRAPS} ${DRAWN}::before{content:var(--bm-lb);padding-inline-start:.35em;font-family:${LABEL};font-weight:600;color:var(--bm-ink)}
${WRAPS} ${DRAWN}::after{content:var(--bm-b)}
${WRAPS}[data-parts] ${DRAWN}::after{text-align:end;padding-right:.45em}
${SYS} .bm-bar[data-repeat-start]{--bm-rs:.175}
${SYS} ${DRAWN}::after{padding-right:calc((1 - var(--bm-a)) * .6em);inset-inline-end:calc(100% - var(--bm-a) * var(--bm-v) * (var(--bm-ns) - var(--bm-rs,0)) * ${em(1 / SIZES.barNumber)})}
${SYS} ${DRAWN}::before{inset-inline-start:calc((var(--bm-a) * var(--bm-v) - 1) * var(--bm-gw) / ${SIZES.barNumber} + var(--bm-a) * var(--bm-v) * (var(--bm-ns) - var(--bm-rs,0)) * ${em(1 / SIZES.barNumber)} - var(--bm-mr));width:calc((1 - var(--bm-a)) * var(--bm-gw) / ${SIZES.barNumber} + var(--bm-a) * var(--bm-v) * (100cqi - (var(--bm-ns) + var(--bm-vr,0) + .075) * ${em(1 / SIZES.barNumber)}));overflow:hidden}
${[...FIT_STEPS]
	.reverse()
	.map((w) => {
		const own = `${WRAPS} .bm-grid>.bm-system[data-fit="${w}"]`;
		const rows = `${WRAPS} .bm-section>.bm-grid[data-fit="${w}"]>:is(.bm-row,.bm-system)`;
		return `@container bm (max-width:${w}em){.bm-grid{--bm-room:${w - 4}}${own},${rows}{${BALANCED}}${own},${rows}{display:grid;grid-template-columns:minmax(calc((var(--bm-f,1) * var(--bm-gn) + (1 - var(--bm-f,1)) * var(--bm-ve,0)) * 1em),auto) repeat(var(--bm-n),var(--bm-t)) auto}}`;
	})
	.join("\n")}
${ROOM_STEPS.map((n) => `@container bm (min-width:${n}em){.bm-grid{--bm-pr:${n}}}`).join("\n")}
}
${REPEAT_START}
`;

/** The system wrap's rules, at the stylesheet's very end. */
export const SYSTEM_WRAP_CSS = minify(sysWrapCss);

/**
 * In forced colours the fermata, drawn as inline SVG in `currentColor`, takes
 * the system text colour. An SVG's own colour is not forced
 * (`forced-color-adjust: preserve-parent-color`), and the fermata sets its
 * own (`.bm-fermata-glyph{color:var(--bm-ink)}`), so it kept the chart's ink:
 * dark on a dark Canvas, light on a light one. The segno and coda inherit a
 * forced colour and need nothing. A system colour the author writes is kept.
 * Its own block, straight after the base stylesheet, which stays byte for
 * byte, so the blocks appended after it keep their order and the system
 * wrap's rules stay last.
 */
export const FORCED_SIGNS_CSS =
	"@media (forced-colors:active){.bm-fermata-glyph{color:CanvasText}}";

export const stylesheet =
	minify(css) +
	FORCED_SIGNS_CSS +
	DIAGRAMS_CSS +
	ROW_COLUMNS_CSS +
	SYSTEM_FIT_CSS +
	CHORD_NOTES_CSS +
	SYSTEM_WRAP_CSS;
