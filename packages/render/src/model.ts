/**
 * The chart model: what to draw, with every musical decision made here
 * (`%` copied out, bar numbers, repeats, errors) so the HTML layer only
 * draws. Built from the parser's document lines; the played bars supply
 * bar numbers and the slots `%` copies.
 */
import {
	type Cell,
	type ChartEvent,
	type ChartParse,
	type DeclaredPart,
	type Directives,
	extractPart,
	type Line,
	type LineBar,
	type PartBar,
	type PlayedBar,
	parseChart,
	printedAsWritten,
	type SectionOccurrence,
	type Slot,
	unreadSlots,
} from "barmark";
import { chartDiagrams } from "./diagrams.js";
import { tempoBeatOf, tempoBeats } from "./tempo.js";
import type {
	BlockItem,
	CellModel,
	ChartModel,
	ErrorItem,
	LayoutOptions,
	PlayedNumber,
	RowItem,
	SectionBlock,
	TempoBeat,
	Verse,
} from "./types.js";
import { type Landing, landings, rowVerses, singerOf, sungVerses } from "./verses.js";

type SectionLine = Extract<Line, { kind: "section" }>;
type BarsLine = Extract<Line, { kind: "bars" }>;
type SlotsCell = Extract<CellModel, { kind: "slots" }>;
/** The document's lines between two headings. */
type Group = { heading: SectionLine | null; lines: Line[] };

type Context = {
	parse: ChartParse;
	source: string[];
	/** Error messages by line number, for the lines drawn as written. */
	errors: Map<number, string[]>;
	/** The messages of a bar line whose only errors are its unreadable slots, one each, in order (barmark's grammar 2.3, 8). */
	unread: Map<number, string[]>;
	/** Each section's lines, by its heading's line number. */
	written: Map<number, Group>;
	/** The played bars of each line, by the line they are written on: in a chart of several parts, each part's own. */
	bars: Map<number, DrawnBar[]>;
	/** Each line's first bar for each written number among all its bars (`firstByWritten`), by line number, worked out when first asked. */
	firsts: Map<number, Map<number, PlayedBar>>;
	/** The parser's section occurrences, by their heading's line number, in order. */
	sections: Map<number, SectionOccurrence[]>;
	/** Each bar line's first written number, by its line number (`playedStarts`); none for a row no pass plays. */
	starts: Map<number, number>;
	/** The beat a tempo counts at each directive line, by its line number. */
	beats: Map<number, TempoBeat>;
	/** Whether a singing line draws in a system that has other lines (`melody: false` leaves it out). */
	melody: boolean;
	/** Set when `melody: false` left a line out or drew a system as a plain row. */
	changed: boolean;
	/** Whether each singing line asked about is all melody, by its line number. */
	melodies: Map<number, boolean>;
	/** How played numbers count, with `barNumbers: "played"`; null for written numbers alone. */
	numbering: Numbering | null;
	/** The section being laid out's `pageShift`: what its rows add to their written numbers for the page's. */
	pageShift: number;
};

/**
 * Played numbers count `PlayedBar.index`, which counts a pickup too: it is 0,
 * as written. A bar played after the chart's first open repeat (`x ...`, the
 * parser's `open` event, holding its one pass) is approximate.
 */
type Numbering = { pickup: boolean; exactThrough: number };

/** The last bar's index among events, starting from `last`. */
const lastIndex = (events: ChartEvent[], last: number): number =>
	events.reduce(
		(at, e) => (e.kind === "bar" ? e.bar.index : e.kind === "open" ? lastIndex(e.events, at) : at),
		last,
	);

/** The index of the last bar of the first open repeat's pass; every bar when there is none. */
function exactThrough(events: ChartEvent[]): number {
	let last = 0;
	for (const e of events) {
		if (e.kind === "open") return lastIndex(e.events, last);
		if (e.kind === "bar") last = e.bar.index;
	}
	return Number.POSITIVE_INFINITY;
}

const numberingOf = (parse: ChartParse): Numbering => ({
	pickup: parse.pickup,
	exactThrough: exactThrough(parse.events),
});

const playedNumber = (b: PlayedBar, n: Numbering): PlayedNumber => ({
	bar: b.index - (n.pickup ? 1 : 0),
	approximate: b.index > n.exactThrough,
});

/** Models `melody: false` changed the drawing of: the markup sizes its label gutter from the rows drawn only for these. */
const meloffModels = new WeakSet<ChartModel>();
export const meloffChanged = (model: ChartModel) => meloffModels.has(model);

/** A played bar as drawn: `perPart` marks a tutti bar its parts play differently. */
type DrawnBar = PlayedBar & { perPart?: true };

/** Pairs of slots arrays compared, by the first: whether they write the same text. */
type Compared = Map<Slot[], Map<Slot[], boolean>>;

/** Whether two slots arrays write the same text: holding the same slots, without reading them; each pair once. */
function alike(a: Slot[], b: Slot[], seen: Compared): boolean {
	let known = seen.get(a);
	if (!known) {
		known = new Map();
		seen.set(a, known);
	}
	let same = known.get(b);
	if (same === undefined) {
		same = !!a && !!b && a.length === b.length;
		for (let i = 0; same && i < a.length; i++) same = a[i] === b[i];
		same ||= JSON.stringify(a) === JSON.stringify(b);
		known.set(b, same);
	}
	return same;
}

/**
 * Whether a tutti bar's parts play different slots, as `%` or `/` on a tutti line can.
 * A bar played again has the same slots arrays, so a pair is compared once, and a `%`
 * copies the same slots into each part's array, so it writes no text.
 */
const playedApart = (b: PlayedBar, line: number, seen: Compared) => {
	let first: { slots: Slot[] } | undefined;
	for (const p of b.parts ?? [])
		if (p?.line === line) {
			if (!first) first = p;
			else if (!alike(first.slots, p.slots, seen)) return true;
		}
	return false;
};

/** What each line written plays in a bar: each part's share, or each of its lines' (barmark's grammar 7.4, 7.6). */
const sharesOf = (b: PlayedBar): (PartBar | LineBar)[] =>
	b.lines ?? (b.parts ?? []).flatMap((p): (PartBar | LineBar)[] => p?.lines ?? [p]);

/** Played bars, or section occurrences, grouped by their line, in order: each line then finds its own without reading them all. */
function indexByLine<T extends { line: number }>(items: T[]): Map<number, T[]> {
	const out = new Map<number, T[]>();
	for (const b of items) {
		const list = out.get(b.line);
		if (list) list.push(b);
		else out.set(b.line, [b]);
	}
	return out;
}

/**
 * Each bar line's first written number, the parse's `firstWritten`, for a line
 * some pass plays: a row none plays shows no number. A drawn cell's number
 * runs on from its line's first.
 */
function playedStarts(lines: Line[], bars: Map<number, DrawnBar[]>): Map<number, number> {
	const starts = new Map<number, number>();
	for (const l of lines.filter((l) => bars.has(l.line))) {
		const first = l.kind === "bars" || l.kind === "invalid" ? l.firstWritten : undefined;
		if (first !== undefined) starts.set(l.line, first);
	}
	return starts;
}

/** Each part's bars on its own lines, and each line's; a tutti bar once (barmark's grammar 7.4, 7.6). */
function barsByLine(parse: ChartParse): DrawnBar[] {
	if (parse.parts.length < 2 && !parse.parts.some((p) => p.lines)) return parse.bars;
	const seen = new Set<string>();
	const compared: Compared = new Map();
	return parse.bars.flatMap((b) =>
		sharesOf(b).flatMap((p) => {
			const key = `${b.index}:${p?.line}`;
			if (!p || seen.has(key)) return [];
			seen.add(key);
			const { words: _w, parts: _p, tacet: _t, lines: _l, ...shared } = b;
			const apart = playedApart(b, p.line, compared) ? { perPart: true as const } : {};
			return [
				{ ...shared, ...apart, line: p.line, slots: p.slots, ...(p.words && { words: p.words }) },
			];
		}),
	);
}

/** The whole chart, or one part of it; an undeclared part draws the whole chart, with a warning. */
function parseFor(text: string, part: string | undefined): ChartParse {
	const one = part ? extractPart(text, part) : null;
	if (one || !part) return one ?? parseChart(text);
	const whole = parseChart(text);
	const missing = {
		// Line 0: the warning is about the chart, not one of its lines.
		line: 0,
		severity: "warning" as const,
		message: `no part labelled ${part}`,
		token: part,
	};
	return { ...whole, diagnostics: [missing, ...whole.diagnostics] };
}

/**
 * The most a chart's model may weigh (`weightOf`): its items, cells and slots
 * and the characters of text they hold, every replay's laid out. The layout
 * stops past it, so a short chart that replays many lines many times is not
 * built in full (see FINDINGS, "The renderer drew every replay in full").
 */
export const MAX_LAID = 4_000_000;

export const layoutChart = (text: string, options: LayoutOptions = {}): ChartModel =>
	layoutWithin(text, options, MAX_LAID)[0];

/** What a row weighs: itself, each cell, slot and verse's line in a cell; a line with an error, its text. */
function rowWeight(r: RowItem | ErrorItem): number {
	if (r.kind === "error") return 1 + r.source.length;
	const verses = (r.verses?.length ?? 0) + (r.lyrics?.length ?? 0);
	return r.cells.reduce((n, c) => n + 1 + verses + (c.kind === "slots" ? c.slots.length : 0), 1);
}

/** What a laid-out section weighs: its heading, and each item's weight with the text it holds. */
export function weightOf(b: SectionBlock): number {
	let n = 1 + (b.heading?.length ?? 0);
	for (const i of b.items)
		if (i.kind === "text") n += 1 + i.text.length;
		else if (i.kind === "system")
			for (const p of i.rows) n += p.label.length + p.name.length + rowWeight(p.row);
		else n += i.kind === "directive" ? 1 : rowWeight(i);
	return n;
}

/** `layoutChart`, stopping once the sections laid out weigh more than `limit`; and what they weighed. */
export function layoutWithin(
	text: string,
	options: LayoutOptions,
	limit: number,
): [ChartModel, number] {
	const parse = parseFor(text, options.part);
	const { header, body } = splitHeader(parse.lines);
	const groups = groupLines(body);
	const bars = indexByLine(barsByLine(parse));
	const ctx: Context = {
		parse,
		source: text.split(/\r?\n/),
		...errorsByLine(parse),
		written: new Map(groups.flatMap((g) => (g.heading ? [[g.heading.line, g] as const] : []))),
		bars,
		firsts: new Map(),
		sections: indexByLine(parse.sections),
		starts: playedStarts(parse.lines, bars),
		beats: tempoBeats(parse.lines),
		melody: options.melody !== false,
		changed: false,
		melodies: new Map(),
		numbering: options.barNumbers === "played" ? numberingOf(parse) : null,
		pageShift: 0,
	};
	const blocks: SectionBlock[] = [];
	let weight = 0;
	for (const g of groups) {
		const block = layoutGroup(g, ctx);
		weight += weightOf(block);
		blocks.push(block);
		if (weight > limit) break;
	}
	// A chart that writes its own rehearsal marks keeps them alone: letters beside them would mark each place twice.
	if (options.rehearsalLetters && !parse.bars.some((b) => b.rehearsal !== undefined))
		letterBlocks(blocks);
	const model: ChartModel = {
		title: parse.title,
		part: parse.part,
		parts: parse.parts,
		credits: parse.credits,
		header,
		tempoBeat: headerBeat(parse.lines, ctx.beats),
		blocks,
		diagnostics: parse.diagnostics,
		diagrams:
			options.chordDiagrams === "guitar" && weight <= limit ? chartDiagrams(blocks, parse) : [],
	};
	if (ctx.changed) meloffModels.add(model);
	// Past the budget nothing of the chart is drawn but its title.
	return [weight > limit ? { ...model, blocks: [], diagrams: [], tooLarge: true } : model, weight];
}

/** The beat the header's tempo counts: its directives' (they share the next bar line), or the default. */
function headerBeat(lines: Line[], beats: Map<number, TempoBeat>): TempoBeat {
	const first = lines.find((l) => l.kind === "directive");
	return (first && beats.get(first.line)) ?? tempoBeatOf(undefined);
}

/** Rehearsal letters mark position: every section occurrence, and leading bars, in play order. */
function letterBlocks(blocks: SectionBlock[]): void {
	let n = 0;
	for (const b of blocks) {
		if (b.form === null && !b.items.some((i) => i.kind === "row" || i.kind === "system")) continue;
		b.rehearsal = letters(n++);
	}
}

/** 0 → A, 25 → Z, 26 → AA, as spreadsheet columns count. */
function letters(n: number): string {
	const head = n >= 26 ? letters(Math.floor(n / 26) - 1) : "";
	return head + String.fromCharCode(65 + (n % 26));
}

/**
 * Error messages by line: a line the printer prints as written is drawn as
 * written; a bar line whose only errors are its unreadable slots is drawn,
 * each slot with its message (barmark's grammar 2.3, 8).
 */
function errorsByLine(parse: ChartParse): Pick<Context, "errors" | "unread"> {
	const asWritten = printedAsWritten(parse);
	const errors = new Map<number, string[]>();
	const unread = new Map<number, string[]>();
	for (const d of parse.diagnostics) {
		if (d.severity !== "error") continue;
		const into = asWritten.has(d.line) ? errors : unread;
		into.set(d.line, [...(into.get(d.line) ?? []), d.message]);
	}
	return { errors, unread };
}

/** Each written bar with its unreadable slots' messages, in order (barmark's grammar 2.3). */
function withUnread(cells: CellModel[], l: BarsLine, ctx: Context): CellModel[] {
	const messages = [...(ctx.unread.get(l.line) ?? [])];
	if (!messages.length) return cells;
	return cells.map((c, i) => {
		const own = l.cells[i];
		const unread = own ? messages.splice(0, unreadSlots({ cells: [own] }).length) : [];
		return c.kind === "slots" && unread.length ? { ...c, unread } : c;
	});
}

/** Lines that name the chart rather than play it: never part of the body. */
const NAMING = new Set<Line["kind"]>(["title", "part", "credit"]);

/** The title line, and the directives before any other content, form the header. */
function splitHeader(lines: Line[]): { header: Directives; body: Line[] } {
	const header: Directives = {};
	let i = 0;
	for (; i < lines.length; i++) {
		const l = lines[i];
		if (!l || NAMING.has(l.kind)) continue;
		if (l.kind !== "directive") break;
		// A new feel replaces the old one whole, its amount included.
		if (l.set.feel) delete header.swingPercent;
		Object.assign(header, l.set);
	}
	return { header, body: lines.slice(i).filter((l) => !NAMING.has(l.kind)) };
}

function groupLines(lines: Line[]): Group[] {
	const groups: Group[] = [];
	let current: Group = { heading: null, lines: [] };
	for (const l of lines) {
		if (l.kind === "section") {
			if (current.heading || current.lines.length) groups.push(current);
			current = { heading: l, lines: [] };
		} else current.lines.push(l);
	}
	if (current.heading || current.lines.length) groups.push(current);
	return groups;
}

/** What a section's rows add to their written numbers: the parser counts the bars on the page, a replay's going on from the count (barmark's grammar A.7). */
const pageShiftOf = (h: SectionLine | null) => h?.pageShift ?? 0;

/** The heading's first section occurrence, the one its rows draw: none for a section no pass plays. */
const occurrenceOf = (h: SectionLine | null, ctx: Context) =>
	h ? ctx.sections.get(h.line)?.[0] : undefined;

function layoutGroup(group: Group, ctx: Context): SectionBlock {
	const h = group.heading;
	const occurrence = occurrenceOf(h, ctx);
	// A heading with an error is drawn as written, like any line with an error.
	const broken = h !== null && ctx.errors.has(h.line);
	const written = occurrence?.replayOf != null ? ctx.written.get(occurrence.replayOf) : undefined;
	ctx.pageShift = pageShiftOf(h);
	const items = [
		...(broken ? [errorItem(h.line, ctx)] : []),
		...(written && occurrence
			? layoutReplay(written, group, occurrence, ctx)
			: layoutLines(group.lines, drawnOccurrence(h, occurrence, broken), ctx)),
	];
	return blockOf(broken ? null : h, occurrence, items);
}

/** The occurrence a section's rows are laid out in: its heading's, or one that plays nothing when no pass plays the heading. */
const drawnOccurrence = (
	h: SectionLine | null,
	occurrence: SectionOccurrence | undefined,
	broken: boolean,
) => occurrence ?? (h && !broken ? unplayed(h) : undefined);

/**
 * A section no pass plays where it is written (a jump passes over it; a
 * replay may play it later): its bars draw as written, from every pass on
 * their lines (no range), and no occurrence of its heading plays them, so
 * they have no played number.
 */
const unplayed = (h: SectionLine): SectionOccurrence => ({
	name: h.name,
	line: h.line,
	replayOf: null,
	firstBar: null,
	lastBar: null,
	elided: false,
	form: 0,
});

/**
 * A replay draws its written section, its bars numbered on down the page. Its own
 * text lines replace the written section's in order (extra ones follow the
 * last row); its other lines follow. `->` marks the bar the parser cut.
 */
function layoutReplay(
	written: Group,
	replay: Group,
	occurrence: SectionOccurrence,
	ctx: Context,
): BlockItem[] {
	const isText = (l: Line) => l.kind === "text";
	const body = layoutLines(written.lines, occurrence, ctx);
	const ownText = layoutLines(replay.lines.filter(isText), occurrence, ctx);
	const ownOther = layoutLines(
		replay.lines.filter((l) => !isText(l)),
		occurrence,
		ctx,
	);
	const items = [...substituteText(body, ownText), ...ownOther];
	return occurrence.elided ? markCut(items) : items;
}

function substituteText(items: BlockItem[], own: BlockItem[]): BlockItem[] {
	if (!own.length) return items;
	const queue = [...own];
	const out = items.flatMap((i) => {
		if (i.kind !== "text") return [i];
		const next = queue.shift();
		return next ? [next] : [];
	});
	// Extra lines continue after the last row and any text already following it.
	const after = Math.max(
		out.findLastIndex((i) => i.kind === "row" || i.kind === "system"),
		out.findLastIndex((i) => i.kind === "text"),
	);
	// Not `splice(…, ...queue)`: a replay's own text lines are as many as it writes.
	return [...out.slice(0, after + 1), ...queue, ...out.slice(after + 1)];
}

/** The row's last bar, marked cut. */
function cutRow(row: RowItem): RowItem {
	const c = row.cells.findLastIndex((cell) => cell.kind === "slots");
	const cells = row.cells.map((cell, i) =>
		i === c && cell.kind === "slots" ? { ...cell, cut: true } : cell,
	);
	return { ...row, cells };
}

const hasBars = (i: BlockItem) =>
	(i.kind === "row" && lastSlots(i.cells) !== null) || i.kind === "system";

/** The parser cuts the last bar it would play; a fermata is not a bar. A system's every part loses it. */
function markCut(items: BlockItem[]): BlockItem[] {
	const r = items.findLastIndex(hasBars);
	const item = items[r];
	if (!item || (item.kind !== "row" && item.kind !== "system")) return items;
	const cut: BlockItem =
		item.kind === "row"
			? cutRow(item)
			: {
					...item,
					rows: item.rows.map((p) => (p.row.kind === "row" ? { ...p, row: cutRow(p.row) } : p)),
				};
	return items.map((it, i) => (i === r ? cut : it));
}

/** The largest of `values`, or `least`: a loop, as a spread of a chart's rows would overflow the stack. */
export const most = (values: number[], least: number) =>
	values.reduce((a, b) => Math.max(a, b), least);

/** How many cells an item's widest row has. */
const widthOf = (i: BlockItem) =>
	i.kind === "row"
		? i.cells.length
		: i.kind === "system"
			? most(
					i.rows.map((p) => (p.row.kind === "row" ? p.row.cells.length : 0)),
					0,
				)
			: 0;

/** How many bars an item's widest row has: its `slots` cells, not its fermatas, directions or rehearsal marks. */
const barsIn = (cells: CellModel[]) => cells.filter((c) => c.kind === "slots").length;
const barsOf = (i: BlockItem) =>
	i.kind === "row"
		? barsIn(i.cells)
		: i.kind === "system"
			? most(
					i.rows.map((p) => (p.row.kind === "row" ? barsIn(p.row.cells) : 0)),
					0,
				)
			: 0;

function blockOf(
	h: SectionLine | null,
	occurrence: SectionOccurrence | undefined,
	items: BlockItem[],
): SectionBlock {
	return {
		heading: h?.name ?? null,
		repeat: h?.repeat ?? null,
		form: occurrence?.form ?? null,
		rehearsal: null,
		columns: most(items.map(widthOf), 0),
		bars: most(items.map(barsOf), 0),
		items,
	};
}

function layoutLines(
	lines: Line[],
	occurrence: SectionOccurrence | undefined,
	ctx: Context,
): BlockItem[] {
	const items: BlockItem[] = [];
	let previous: SlotsCell | null = null;
	for (const [i, l] of lines.entries()) {
		const system = systemOf(l);
		// A system is laid out once, at its first line.
		if (system !== null && systemOf(lines[i - 1]) === system) continue;
		const laid: Laid =
			system === null
				? layoutOne(l, occurrence, previous, ctx)
				: layoutSystemOf(systemLines(lines, i), occurrence, previous, ctx);
		previous = laid.previous;
		items.push(...laid.items);
	}
	return items;
}

/** What laying out a line gives: its items, and the last bar drawn so far, whose meter `%` borrows. */
type Laid = { items: BlockItem[]; previous: SlotsCell | null };

/**
 * A system as drawn: with `melody: false`, its melody lines are left out when
 * a line that does not sing still draws its bars, and their words draw by
 * beat under the rest. In a chart of one singing part, the part's lone bare
 * line draws as a line outside a system does.
 */
function layoutSystemOf(
	written: SystemLine[],
	occurrence: SectionOccurrence | undefined,
	previous: SlotsCell | null,
	ctx: Context,
): Laid {
	if (ctx.melody) return layoutSystemAt(written, written, occurrence, previous, ctx);
	const lines = withoutMelody(written, ctx);
	if (lines.length < written.length) ctx.changed = true;
	const [only] = lines;
	if (only && lines.length === 1 && loneBare(only, ctx)) {
		ctx.changed = true;
		return layoutOne(only, occurrence, previous, ctx, leftOutSingers(written, lines, ctx));
	}
	return layoutSystemAt(lines, written, occurrence, previous, ctx);
}

/** Whether the line is the bare line of a chart's only part, which has a singing line, and does not sing itself. */
const loneBare = (l: SystemLine, ctx: Context) =>
	ctx.parse.parts.length === 1 &&
	ctx.parse.parts[0]?.sings !== undefined &&
	l.lineName === undefined &&
	!sings(l, ctx);

/** The parts whose singing line the system's `written` lines lost to `drawn`: their words draw bare of melisma. */
function leftOutSingers(written: SystemLine[], drawn: SystemLine[], ctx: Context): Set<string> {
	if (written.length === drawn.length) return new Set();
	const kept = new Set<SystemLine>(drawn);
	return new Set(
		written.flatMap((l) =>
			l.kind === "bars" && !kept.has(l) ? (singerOf(l, ctx.parse) ?? []) : [],
		),
	);
}

/** A line with a problem the grid draws where it is written: as written, or on its unreadable slots. */
const flawed = (l: SystemLine, ctx: Context) => ctx.errors.has(l.line) || ctx.unread.has(l.line);

const sings = (l: SystemLine, ctx: Context) => l.kind === "bars" && singerOf(l, ctx.parse) !== null;

const membersOf = (s: Slot) => (s.kind === "group" ? s.members : [s]);

/** A slot a melody is made of: a hold, a rest, or a note set. */
const melodic = (s: Slot) =>
	membersOf(s).every(
		(m) =>
			m.kind === "hold" || m.kind === "silence" || (m.kind === "chord" && m.chord.kind === "notes"),
	);

/**
 * Whether every slot of the line, as written and as its bars play, is
 * melodic: a chord name, `N.C.`, `?` or a `%` copying one is not. Read once
 * a line, and each bar's slots once however often it plays: a section's
 * every replay asks.
 */
function melodyOnly(l: BarsLine, ctx: Context): boolean {
	const known = ctx.melodies.get(l.line);
	if (known !== undefined) return known;
	const read = new Set<Slot[]>();
	const melodicAll = (slots: Slot[]) => {
		if (read.has(slots)) return true;
		read.add(slots);
		return slots.every(melodic);
	};
	const only =
		l.cells.every((c) => c.kind !== "slots" || melodicAll(c.slots)) &&
		barsOn(l.line, ctx).every((b) => melodicAll(b.slots));
	ctx.melodies.set(l.line, only);
	return only;
}

/**
 * The system's lines but its melody lines (barmark's grammar 7.7): a singing
 * line with no problem drawn in place whose slots are all notes, holds or
 * rests. They go only when a line that does not sing still draws its bars;
 * else all the lines stay.
 */
function withoutMelody(lines: SystemLine[], ctx: Context): SystemLine[] {
	const draws = (l: SystemLine) => l.kind === "bars" && !ctx.errors.has(l.line);
	if (!lines.some((l) => !sings(l, ctx) && draws(l))) return lines;
	const melody = (l: SystemLine) =>
		l.kind === "bars" && sings(l, ctx) && !flawed(l, ctx) && melodyOnly(l, ctx);
	return lines.filter((l) => !melody(l));
}

/** A system, and the words under it that no line in it sings; `written` is every line the system writes, drawn or not. */
function layoutSystemAt(
	lines: SystemLine[],
	written: SystemLine[],
	occurrence: SectionOccurrence | undefined,
	previous: SlotsCell | null,
	ctx: Context,
): Laid {
	const item = layoutSystem(lines, written, occurrence, previous, ctx);
	const lyrics = lyricRows(lines, occurrence, ctx, leftOutSingers(written, lines, ctx));
	// The words go under the system: in its last row that plays.
	const last = item.rows.findLastIndex((p) => p.row.kind === "row" && !p.row.cells.some(isTacet));
	const rows = item.rows.map((p, i) =>
		i === last && p.row.kind === "row" && lyrics.length ? { ...p, row: { ...p.row, lyrics } } : p,
	);
	return { items: [{ ...item, rows }], previous: lastOfSystem(item) ?? previous };
}

/** A line outside a system: as written when it has an error; a bar line with the words under it. */
function layoutOne(
	l: Line,
	occurrence: SectionOccurrence | undefined,
	previous: SlotsCell | null,
	ctx: Context,
	leftOut = new Set<string>(),
): Laid {
	if (ctx.errors.has(l.line)) return { items: [errorItem(l.line, ctx)], previous };
	const item = layoutLine(l, occurrence, previous, ctx);
	if (!item) return { items: [], previous };
	if (item.kind !== "row" || l.kind !== "bars") return { items: [item], previous };
	const lyrics = lyricRows([l], occurrence, ctx, leftOut);
	const row = lyrics.length ? { ...item, lyrics } : item;
	return { items: [row], previous: lastSlots(item.cells) ?? previous };
}

/** The written bars a bar line draws, as played in the occurrence: a cut bar as written. */
function landingsOn(
	l: BarsLine,
	occurrence: SectionOccurrence | undefined,
	ctx: Context,
): Landing[] {
	const played = playedOn(l.line, occurrence, ctx);
	const bars = cellBars(l, played, ctx);
	return landings(bars, sungPasses(l.line, bars, played, occurrence, ctx));
}

/**
 * The passes whose words a line draws: its occurrence's, and for a bar no
 * pass there plays, the passes of the occurrences a jump makes of it (a
 * `D.S.` return reaching past a `To Coda` in the row); every pass on the
 * line when its occurrence plays none.
 */
function sungPasses(
	line: number,
	bars: (PlayedBar | undefined)[],
	played: PlayedBar[],
	occurrence: SectionOccurrence | undefined,
	ctx: Context,
): PlayedBar[] {
	if (!played.length) return barsOn(line, ctx);
	const here = new Set(played.map((b) => b.written));
	// Only a row a jump leaves early looks further, so a long chart of replays reads each row once.
	if (bars.every((b) => !b || here.has(b.written))) return played;
	const later = heardOn(line, occurrence, ctx).filter((b) => !here.has(b.written));
	return [...played, ...later];
}

/** Each written number's first bar among `bars`. */
function firstByWritten(bars: PlayedBar[]): Map<number, PlayedBar> {
	const out = new Map<number, PlayedBar>();
	for (const b of bars) if (!out.has(b.written)) out.set(b.written, b);
	return out;
}

/**
 * The bar each cell draws, by its written number (a line's bars run on from
 * its first): its first pass in the occurrence, else the line's first (a
 * cut bar is not played: it draws what it played when written); none for a
 * fermata, a direction or a rehearsal mark, or a bar no pass plays.
 */
function cellBars(l: BarsLine, played: PlayedBar[], ctx: Context): (PlayedBar | undefined)[] {
	const start = ctx.starts.get(l.line);
	if (start === undefined) return l.cells.map(() => undefined);
	const here = firstByWritten(played);
	const anywhere = firstsOn(l.line, ctx);
	let written = start;
	return l.cells.map((cell) => {
		if (cell.kind !== "slots" && cell.kind !== "simile") return undefined;
		const n = written++;
		return here.get(n) ?? anywhere.get(n);
	});
}

/**
 * The words under a row or system that no line in it sings under its
 * slots (barmark's grammar 7.7): a lyric row on no melody, spaced by beat.
 */
function lyricRows(
	lines: SystemLine[],
	occurrence: SectionOccurrence | undefined,
	ctx: Context,
	leftOut: Set<string>,
): Verse[] {
	const drawn = lines.filter((l): l is BarsLine => l.kind === "bars" && !ctx.errors.has(l.line));
	const ref = drawn[0];
	if (!ref) return [];
	const sung = new Set(drawn.flatMap((l) => singerOf(l, ctx.parse) ?? []));
	const lands = landingsOn(ref, occurrence, ctx);
	return rowVerses(lands, sung, leftOut);
}

type SystemLine = Extract<Line, { kind: "bars" | "invalid" }>;
const systemOf = (l: Line | undefined) =>
	(l?.kind === "bars" || l?.kind === "invalid") && l.system !== undefined ? l.system : null;

/** The lines of the system that starts at `i`. */
function systemLines(lines: Line[], i: number): SystemLine[] {
	const system = systemOf(lines[i]);
	const out: SystemLine[] = [];
	// By index: a slice from `i` would copy the rest of the chart for every system.
	for (let j = i; j < lines.length && systemOf(lines[j]) === system; j++)
		out.push(lines[j] as SystemLine);
	return out;
}

type SystemItem = Extract<BlockItem, { kind: "system" }>;

const lastOfSystem = (item: SystemItem) => {
	const first = item.rows.find((p) => p.row.kind === "row" && !p.row.cells.some(isTacet))?.row;
	return first?.kind === "row" ? lastSlots(first.cells) : null;
};

/** A bar where the part rests, in a system or a part's own view (barmark's grammar 7.4). */
export const isTacet = (c: CellModel) => c.kind === "slots" && c.tacet === true;

/** A part's lines in a system, in score order: its bare line, then its lines (barmark's grammar 7.6). */
function ownLines(lines: SystemLine[], p: DeclaredPart): SystemLine[] {
	const order = (l: SystemLine) =>
		l.lineName === undefined ? -1 : (p.lines ?? []).indexOf(l.lineName);
	return lines.filter((l) => l.part === p.label).sort((a, b) => order(a) - order(b));
}

/** A row's spoken name: the part's, and its line's (barmark's grammar 7.6): "Piano RH". */
const spokenOf = (p: DeclaredPart, l: SystemLine) =>
	l.lineName === undefined ? p.name : `${p.name} ${l.lineName}`;

/** A system row's label: the part's, and its line's name (`Pno.RH`). */
const labelOf = (l: SystemLine) =>
	`${l.part ?? ""}${l.lineName === undefined ? "" : `.${l.lineName}`}`;

/** A row per declared part, or per line it writes, in score order: its own line, its error, or tacet bars. */
function layoutSystem(
	lines: SystemLine[],
	written: SystemLine[],
	occurrence: SectionOccurrence | undefined,
	previous: SlotsCell | null,
	ctx: Context,
): SystemItem {
	const ref = lines.find((l): l is BarsLine => l.kind === "bars" && !ctx.errors.has(l.line));
	const reference = ref ? layoutRow(ref, occurrence, previous, ctx) : null;
	const ownRow = (own: SystemLine): RowItem | ErrorItem =>
		ctx.errors.has(own.line) || own.kind !== "bars"
			? errorItem(own.line, ctx)
			: layoutRow(own, occurrence, previous, ctx);
	const rows = ctx.parse.parts.flatMap((p) => {
		const own = ownLines(lines, p);
		// A part whose every line was left out has no row; one with no line written is tacet.
		if (!own.length && ownLines(written, p).length) return [];
		if (!own.length)
			return [
				{ label: p.label ?? "", name: p.name, row: tacetRow(reference, lines[0]?.line ?? 0) },
			];
		return own.map((l) => ({ label: labelOf(l), name: spokenOf(p, l), row: ownRow(l) }));
	});
	return {
		kind: "system",
		line: lines[0]?.line ?? 0,
		barNumber: reference?.barNumber ?? null,
		rows,
	};
}

const NO_ROW: RowItem = {
	kind: "row",
	line: 0,
	barNumber: null,
	opens: false,
	closes: false,
	repeat: null,
	ending: null,
	cells: [],
};

/** The system's bars, with nothing played in them (barmark's grammar 7.4). */
function tacetRow(reference: RowItem | null, line: number): RowItem {
	const base = reference ?? NO_ROW;
	const cells: CellModel[] = base.cells.map((c) =>
		c.kind === "slots"
			? {
					kind: "slots",
					meter: c.meter,
					slots: [],
					cut: false,
					tacet: true,
					...(c.playedNumbers && { playedNumbers: c.playedNumbers }),
				}
			: c,
	);
	return { ...base, line, cells };
}

function layoutLine(
	l: Line,
	occurrence: SectionOccurrence | undefined,
	previous: SlotsCell | null,
	ctx: Context,
): BlockItem | null {
	switch (l.kind) {
		case "bars":
			return layoutRow(l, occurrence, previous, ctx);
		case "text":
			return textItem(l.text);
		case "directive":
			return {
				kind: "directive",
				set: l.set,
				tempoBeat: ctx.beats.get(l.line) ?? tempoBeatOf(undefined),
			};
		case "invalid":
			return errorItem(l.line, ctx);
		default:
			return null;
	}
}

function textItem(text: string): BlockItem {
	const note = /^###(\s|$)/.exec(text);
	return note
		? { kind: "text", text: text.slice(note[0].length).trim(), note: true }
		: { kind: "text", text, note: false };
}

function errorItem(line: number, ctx: Context): ErrorItem {
	return {
		kind: "error",
		line,
		source: (ctx.source[line - 1] ?? "").trimEnd(),
		messages: ctx.errors.get(line) ?? [],
	};
}

const lastSlots = (cells: CellModel[]) =>
	cells.findLast((c): c is SlotsCell => c.kind === "slots") ?? null;

/** Every bar a line plays, in play order. */
const barsOn = (line: number, ctx: Context): DrawnBar[] => ctx.bars.get(line) ?? [];

/** `firstByWritten` of every bar a line plays, worked out once a line: each replay of it asks. */
function firstsOn(line: number, ctx: Context): Map<number, PlayedBar> {
	let firsts = ctx.firsts.get(line);
	if (!firsts) {
		firsts = firstByWritten(barsOn(line, ctx));
		ctx.firsts.set(line, firsts);
	}
	return firsts;
}

/** Where the first of `bars` (in play order, so by index) at or after `index` is: a search, not a walk. */
function indexAt(bars: PlayedBar[], index: number): number {
	let [lo, hi] = [0, bars.length];
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if ((bars[mid]?.index ?? 0) < index) lo = mid + 1;
		else hi = mid;
	}
	return lo;
}

/** The bars among `bars` played from `first` to `last`: a replay finds its own without reading the others'. */
const within = <T extends PlayedBar>(bars: T[], first: number, last: number) =>
	bars.slice(indexAt(bars, first), indexAt(bars, last + 1));

/** The bars a line plays within its section occurrence, in play order. */
function playedOn(
	line: number,
	occurrence: SectionOccurrence | undefined,
	ctx: Context,
): PlayedBar[] {
	const first = occurrence?.firstBar ?? 1;
	return within(barsOn(line, ctx), first, occurrence?.lastBar ?? Number.POSITIVE_INFINITY);
}

/** A row's repeat marks and ending, the line it continues an ending on included (barmark's grammar 5.1). */
function rowMarks(
	l: BarsLine,
): Pick<RowItem, "opens" | "closes" | "repeat" | "ending" | "continues"> {
	const marks = { opens: l.opens, closes: l.closes, repeat: l.repeat, ending: l.ending };
	return l.continues ? { ...marks, continues: l.continues } : marks;
}

function layoutRow(
	l: BarsLine,
	occurrence: SectionOccurrence | undefined,
	previous: SlotsCell | null,
	ctx: Context,
): RowItem {
	const played = playedOn(l.line, occurrence, ctx);
	const bars = cellBars(l, played, ctx);
	const cells: CellModel[] = [];
	let prev = previous;
	const partly = ctx.starts.has(l.line);
	for (const [i, cell] of l.cells.entries()) {
		const drawn = layoutCell(cell, bars[i], prev);
		const model = partly && cell.kind === "simile" && !bars[i] ? unplayedSimile(drawn) : drawn;
		if (model.kind === "slots") prev = model;
		cells.push(model);
	}
	const row: RowItem = {
		kind: "row",
		line: l.line,
		// Numbered down the page (issue #92, barmark's grammar A.7): each written bar once, repeats,
		// endings and jumps not moving it, a replayed section counted as written again.
		barNumber: pageNumber(l.line, ctx),
		...rowMarks(l),
		cells: withUnread(cells, l, ctx),
		...singing(l, cells, occurrence, ctx),
	};
	return withPlayedNumbers(row, occurrence, ctx);
}

/** A row's number on the page: its line's written first, shifted by its section's place; none for a row no pass plays. */
function pageNumber(line: number, ctx: Context): number | null {
	const start = ctx.starts.get(line);
	return start === undefined ? null : start + ctx.pageShift;
}

/**
 * The bars a line plays in its drawn occurrence: the section occurrence the
 * heading draws and any a jump makes of it (the parser gives a D.S. or D.C.
 * return the same heading line), or every bar on the line before any heading.
 */
function heardOn(line: number, occurrence: SectionOccurrence | undefined, ctx: Context) {
	const all = barsOn(line, ctx);
	if (!occurrence || !all.length) return all;
	// The occurrences come in play order and never share a bar, so their bars do too.
	return (ctx.sections.get(occurrence.line) ?? []).flatMap((s) =>
		s.firstBar !== null && s.lastBar !== null ? within(all, s.firstBar, s.lastBar) : [],
	);
}

/**
 * Played numbers, from the parser's play order: each bar's, a pass each in
 * order, and the row's, its first bar's. A bar is known by its written
 * number, which a line's bars each have once. Written numbers alone leave
 * the row as it is.
 */
function withPlayedNumbers(
	row: RowItem,
	occurrence: SectionOccurrence | undefined,
	ctx: Context,
): RowItem {
	const { numbering } = ctx;
	if (!numbering) return row;
	const byWritten = new Map<number, PlayedNumber[]>();
	for (const b of heardOn(row.line, occurrence, ctx)) {
		const list = byWritten.get(b.written);
		if (list) list.push(playedNumber(b, numbering));
		else byWritten.set(b.written, [playedNumber(b, numbering)]);
	}
	// Written numbers run on along a line, a bar a cell, whichever bars a pass leaves out.
	let written = ctx.starts.get(row.line) ?? null;
	const cells = row.cells.map((c) => {
		if (c.kind !== "slots") return c;
		const at = written === null ? undefined : byWritten.get(written++);
		return { ...c, playedNumbers: at ?? [] };
	});
	const first = cells.find((c) => c.kind === "slots");
	return {
		...row,
		playedNumbers: first?.kind === "slots" ? (first.playedNumbers ?? []) : [],
		cells,
	};
}

/** A singing line's fields: its note sets as pitch names, and the verses under its slots (barmark's grammar 7.7). */
function singing(
	l: BarsLine,
	cells: CellModel[],
	occurrence: SectionOccurrence | undefined,
	ctx: Context,
) {
	const singer = singerOf(l, ctx.parse);
	if (singer === null) return {};
	const verses = sungVerses(cells, landingsOn(l, occurrence, ctx), singer);
	// A line with no words draws as any part line does.
	return verses.length ? { sings: true as const, verses } : {};
}

/** A cell as drawn: `%` becomes the bar it copies, its slots as the parser resolved them; `previous` lends only its meter. */
function layoutCell(
	cell: Cell,
	played: PlayedBar | undefined,
	previous: SlotsCell | null,
): CellModel {
	if (cell.kind === "fermata") return { kind: "fermata" };
	if (cell.kind === "direction" || cell.kind === "rehearsal") return cell;
	// Parts that play a tutti bar differently each read their own: draw it as written.
	if ((played as DrawnBar | undefined)?.perPart)
		return withPlayed(asWritten(cell, previous), played);
	return withPlayed(layoutBar(cell, played, previous), played);
}

/**
 * A `%` no pass plays on a line a pass does play (a jump lands past it):
 * the parser resolves `%` only where it plays, so it draws as written, the
 * sign itself, and is spoken as a bar with nothing resolved in it.
 */
const unplayedSimile = (cell: CellModel): CellModel =>
	cell.kind === "slots" ? { ...cell, slots: [], simile: "unplayed" } : cell;

/** A tutti bar as written: its own slots, holds as holds, or `%` itself. */
function asWritten(
	cell: Extract<Cell, { kind: "slots" | "simile" }>,
	previous: SlotsCell | null,
): SlotsCell {
	const bar = layoutBar(cell, undefined, previous);
	return cell.kind === "simile" ? { ...bar, slots: [], simile: true } : bar;
}

/** A bar or `%`, with the slots it plays. */
function layoutBar(
	cell: Extract<Cell, { kind: "slots" | "simile" }>,
	played: PlayedBar | undefined,
	previous: SlotsCell | null,
): SlotsCell {
	const own = cell.kind === "slots" ? cell : null;
	return {
		kind: "slots",
		meter: (own ?? previous)?.meter ?? null,
		slots: played?.slots ?? own?.slots ?? [],
		cut: false,
		...wordsOf(cell),
	};
}

/** The words written on a bar, and whether the part rests there, as fields to spread. */
const wordsOf = (cell: Extract<Cell, { kind: "slots" | "simile" }>) => ({
	...(cell.words && { words: cell.words }),
	...(cell.kind === "slots" && cell.tacet && { tacet: cell.tacet }),
});

/** What the parser says about the bar as played: inside a rit. or accel., and its key. */
function withPlayed(cell: SlotsCell, played: PlayedBar | undefined): SlotsCell {
	const change = played?.tempoChange?.kind;
	const key = played?.key;
	return { ...cell, ...(change ? { tempoChange: change } : {}), ...(key ? { key } : {}) };
}
