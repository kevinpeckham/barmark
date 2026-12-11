import {
	type ChartDiagnostic,
	type ChartParse,
	extractPart,
	type PlayedBar,
	parseChart,
} from "barmark";
import { limitFor, workOf } from "./budget.js";
import { comment } from "./changes.js";
import { defineLines } from "./defines.js";
import { gridSection } from "./grid.js";
import { pushAll } from "./lists.js";
import { Losses } from "./losses.js";
import { lyricSection } from "./lyrics.js";
import { headerLines, headerLosses } from "./meta.js";
import { type Layout, layout, type Occurrence, occurrences } from "./plan.js";
import { sheetOf } from "./sheet.js";
import { textChanged, unescapable, untagged } from "./text.js";
import type { LyricsheetOptions, LyricsheetResult, Out } from "./types.js";
import { ChordUses } from "./uses.js";
import { writtenOf } from "./written.js";

const refusal = (message: string, token = ""): ChartDiagnostic => ({
	line: 0,
	severity: "error",
	message,
	token,
});

type Parsed =
	| { ok: true; parse: ChartParse; whole: ChartParse; diagnostics: ChartDiagnostic[] }
	| { ok: false; diagnostics: ChartDiagnostic[] };

/**
 * The whole chart's diagnostics and what a part's add, in line order: the
 * sheet takes the singer's words from the whole chart (sheet.ts), so a
 * problem there is the sheet's too.
 */
function merged(whole: ChartDiagnostic[], part: ChartDiagnostic[]): ChartDiagnostic[] {
	const key = (d: ChartDiagnostic) => JSON.stringify([d.line, d.severity, d.message, d.token]);
	// All of the whole chart's, even two alike on one line; of the part's, only what the whole lacks.
	const seen = new Set(whole.map(key));
	const added = part.filter((d) => !seen.has(key(d)));
	return [...whole, ...added].sort((a, b) => a.line - b.line);
}

/** Why there is nothing to export, or the parse to export (the part asked for, when one is). */
function parsed(chart: string, options: LyricsheetOptions): Parsed {
	const { part } = options;
	const whole = parseChart(chart);
	const parse = part === undefined ? whole : extractPart(chart, part);
	const refused = (diagnostics: ChartDiagnostic[]): Parsed => ({ ok: false, diagnostics });
	if (parse === null)
		return refused([refusal(`no part labelled ${part}`, part), ...whole.diagnostics]);
	const diagnostics =
		parse === whole ? whole.diagnostics : merged(whole.diagnostics, parse.diagnostics);
	if (diagnostics.some((d) => d.severity === "error")) return refused(diagnostics);
	return parse.bars.length === 0
		? refused([refusal("the chart has no bars to export"), ...diagnostics])
		: { ok: true, parse, whole, diagnostics };
}

/** Work past the limit (`limitFor`): refused, before any of the body is written. */
const tooMuchWork = (limit: number, diagnostics: ChartDiagnostic[]): LyricsheetResult => ({
	ok: false,
	tooLarge: true,
	diagnostics: [
		refusal(
			`the sheet could be longer than ${limit.toLocaleString("en-US")} characters (2,000,000 and the chart's own length): it writes a section in full each time it is played, and each verse stacked on a section over the whole section, so play the longest sections fewer times or stack fewer verses on them`,
		),
		...diagnostics,
	],
});

/** What the body is written from: the sheet's first bar, its layout and its occurrences in play order. */
type Prepared = { first: PlayedBar; lay: Layout; plan: Occurrence[]; sheet: ChartParse };

function prepared(
	chart: string,
	p: Parsed & { ok: true },
	options: LyricsheetOptions,
	out: Out,
): Prepared | null {
	const sheet = sheetOf(chart, p.parse, options, out, p.whole);
	const first = sheet.bars[0];
	if (!first) return null;
	return { first, lay: layout(sheet), plan: occurrences(sheet), sheet };
}

/** The count the limit is held to (`budget.ts`): the header written so far, then the body and any define block. */
const chargeFor = (ready: Prepared, out: Out, options: LyricsheetOptions, limit: number) =>
	workOf(ready.plan, ready.lay, limit, {
		header: out.lines,
		diagrams: options.diagrams === "guitar",
	});

/**
 * The sheet after its header: text lines written before any bar, then
 * each section occurrence in play order. A sung one is a lyric
 * environment; one with no words a grid. False, writing nothing, when
 * that would pass the work budget.
 */
function body(
	chart: string,
	p: Parsed & { ok: true },
	options: LyricsheetOptions,
	out: Out,
	limit: number,
): boolean {
	const ready = prepared(chart, p, options, out);
	if (!ready) return true;
	if (chargeFor(ready, out, options, limit) > limit) return false;
	const { first, lay, plan, sheet } = ready;
	pushAll(
		out.lines,
		lay.header.map((text) => comment(text, undefined, out)),
	);
	const previous: Occurrence[] = [];
	const context = {
		previous,
		layout: lay,
		first,
		chorus: { last: null },
		written: writtenOf(sheet),
	};
	for (const o of plan) {
		if (o.sung) lyricSection(o, out, context);
		else gridSection(o, out, context);
		previous.push(o);
	}
	return true;
}

/**
 * The define block after the header (`headed` lines), a blank line on each
 * side, before whatever the body wrote first; none when no chord has a shape.
 */
function defined(uses: ChordUses, out: Out, headed: number): void {
	const lines = defineLines(uses, out);
	if (lines.length === 0) return;
	const block = ["", ...lines, ...(out.lines[headed] === "" ? [] : [""])];
	out.lines = [...out.lines.slice(0, headed), ...block, ...out.lines.slice(headed)];
}

/**
 * The sheet's text: every line through `untagged` and `unescapable`, here
 * where the lines are joined so no line can miss them, one final newline.
 * Each piece of a line was already untagged alone; two pieces can still
 * make a tag between them (`<b` and `>loud`), which only the whole line
 * shows. Nothing this package writes holds an angle bracket of its own.
 */
function joined(out: Out): string {
	if (out.lines.length === 0) return "";
	const lines = out.lines.map((line) => unescapable(untagged(line)));
	if (lines.some((line, i) => line !== out.lines[i])) textChanged(out.losses);
	return `${lines.join("\n")}\n`;
}

/**
 * A chart as a ChordPro lyric sheet, and what it could not carry; refused
 * (`tooLarge`) when it would write more than `limitFor` allows. Never throws.
 */
export function exportLyricsheet(chart: string, options: LyricsheetOptions = {}): LyricsheetResult {
	return exportWithin(chart, options, limitFor(chart));
}

/** `exportLyricsheet` with its work limit given: the tests' way to reach it with a small chart. */
export function exportWithin(
	chart: string,
	options: LyricsheetOptions,
	limit: number,
): LyricsheetResult {
	const p = parsed(chart, options);
	if (!p.ok) return p;
	const uses = options.diagrams === "guitar" ? new ChordUses() : null;
	const out: Out = { lines: [], losses: new Losses(), ...(uses && { uses }) };
	pushAll(out.lines, headerLines(p.parse, options.title));
	const headed = out.lines.length;
	headerLosses(p.parse, out.losses, options.title);
	if (!body(chart, p, options, out, limit)) return tooMuchWork(limit, p.diagnostics);
	if (uses) defined(uses, out, headed);
	const text = joined(out);
	return { ok: true, text, diagnostics: p.diagnostics, losses: out.losses.list() };
}

/**
 * What `exportWithin` counts a chart's sheet at, the limit aside (0 when
 * there is nothing to export): the tests' way to hold the count to what
 * the sheet writes.
 */
export function chargeOf(chart: string, options: LyricsheetOptions = {}): number {
	const p = parsed(chart, options);
	if (!p.ok) return 0;
	const out: Out = { lines: [], losses: new Losses() };
	pushAll(out.lines, headerLines(p.parse, options.title));
	const ready = prepared(chart, p, options, out);
	return ready ? chargeFor(ready, out, options, Number.MAX_SAFE_INTEGER) : 0;
}
