/**
 * The measures a part writes, in written order, with the marks that make a
 * notation program play them in the chart's play order: repeats, endings
 * and jumps where MusicXML says the same thing, and bars written out where
 * it can't (a replay, or a repeat holding a repeat of its own: MusicXML's
 * repeats don't nest).
 */
import type {
	Cell,
	ChartEvent,
	ChartParse,
	Direction,
	Feel,
	Key,
	Line,
	Meter,
	PlayedBar,
	Repeat,
	SectionOccurrence,
	Slot,
	Words,
} from "barmark";
import { most } from "./arrays.js";
import { MAX_WRITTEN_OUT, type Work } from "./budget.js";
import { chargeMeasures, type Extra } from "./charge.js";
import { type Sung, withLyrics } from "./lyrics.js";

export type Marks = {
	repeatStart: boolean;
	repeatEnd: Exclude<Repeat, null> | null;
	ending: { numbers: number[]; start: boolean; stop: "stop" | "discontinue" | null } | null;
	heading: string | null;
	rehearsal: string | null;
	/** Directions before the measure's notes: Segno and Coda. */
	start: Direction[];
	/** Directions after them: To Coda, Fine and the jump. */
	end: Direction[];
	/** A fermata cell follows: a fermata on this measure's closing bar line. */
	fermata: boolean;
};

export type Measure = {
	/**
	 * The bar's number on the page, shown as the measure's number (grammar A.7):
	 * its written number plus the `pageShift` of the heading it is drawn under,
	 * a replay's for a replay's bars written out.
	 */
	shown: number;
	/** barmark's written number (`PlayedBar.written`): 0 for a pickup. */
	written: number;
	/** The played bar (`PlayedBar.index`) this measure was made from; null for a bar no pass plays. */
	played: number | null;
	meter: Meter;
	/** The `time:` meter in force, when a one-bar meter gives the measure its own (`PlayedBar.time`): tempo counts its beat. */
	time?: Meter;
	key: Key | null;
	slots: Slot[];
	words: Words[];
	/** The part rests here (grammar 7.4). */
	tacet: boolean;
	tempo: number | null;
	tempoChange: PlayedBar["tempoChange"];
	feel: Feel;
	swingPercent?: number;
	/** Text lines written before the measure (lyrics, `###` notes, prose), after its heading. */
	text: { text: string; note: boolean }[];
	/** Text lines written before its heading: the chart's text before the first heading. */
	lead: Measure["text"];
	/** Text lines written after the measure: at a section's foot, or after the chart's last bar. */
	foot: Measure["text"];
	/** The syllables it sings (grammar 4.3, 7.7): every pass's verses, in verse order. */
	lyrics: Sung[];
	marks: Marks;
};

const blank = (): Marks => ({
	repeatStart: false,
	repeatEnd: null,
	ending: null,
	heading: null,
	rehearsal: null,
	start: [],
	end: [],
	fermata: false,
});

/** The played bars a fermata cell follows. */
function fermataBars(
	events: ChartEvent[],
	out = new Set<number>(),
	last = { bar: 0 },
): Set<number> {
	for (const e of events) {
		if (e.kind === "bar") last.bar = e.bar.index;
		else if (e.kind === "fermata") out.add(last.bar);
		else fermataBars(e.events, out, last);
	}
	return out;
}

/** A played bar as a measure, under a heading whose `pageShift` is `shift`. */
const measureOf = (b: PlayedBar, fermatas: Set<number>, shift: number): Measure => ({
	shown: b.written + shift,
	written: b.written,
	played: b.index,
	meter: b.meter,
	...(b.time && { time: b.time }),
	key: b.key,
	slots: b.slots,
	words: b.words ?? [],
	tacet: b.tacet === true,
	tempo: b.tempo,
	tempoChange: b.tempoChange,
	feel: b.feel,
	...(b.swingPercent === undefined ? {} : { swingPercent: b.swingPercent }),
	text: [],
	lead: [],
	foot: [],
	lyrics: [],
	marks: { ...blank(), rehearsal: b.rehearsal ?? null, fermata: fermatas.has(b.index) },
});

type Pending = {
	heading: string | null;
	rehearsal: string | null;
	start: Direction[];
	text: Measure["text"];
	/** Text before a heading with no bar before it to close. */
	lead: Measure["text"];
	/** A `|:` on a bar line with no bar: the next measure opens the repeat. */
	opens?: true;
};

const nothing = (): Pending => ({ heading: null, rehearsal: null, start: [], text: [], lead: [] });

/**
 * The `|: … :|` being walked: its first measure, whether a line inside it
 * repeats too, the bars one pass of its body plays, the bars its endings
 * play over all passes, and its highest ending.
 */
type Bracket = { from: number; nested: boolean; body: number; endings: number; passes: number };

type Walk = {
	parse: ChartParse;
	out: Measure[];
	/** The `pageShift` of the heading the bars being walked are drawn under. */
	shift: number;
	/** The written number of the last bar written: the parser's numbers (`PlayedBar.written`). */
	written: number;
	/** The bar written last on the page, played or not: what a `%` no pass plays copies (grammar 2.3), never a replay's bar. */
	page: Measure | undefined;
	firstPlay: Map<number, PlayedBar>;
	/** The written numbers of the bars a `%` writes, and of tutti bars another stream wrote first: never this stream's own slots. */
	copies: Set<number>;
	/** The source lines of the tutti bars this stream writes again (`Work.tutti`), if any. */
	tutti: Set<number> | undefined;
	fermatas: Set<number>;
	/** Each played bar's text lines, so a bar written out again keeps them. */
	texts: Map<number, Measure["text"]>;
	/** Each played bar's text lines after it, likewise. */
	feet: Map<number, Measure["text"]>;
	/** Some passes were written out, or a replay holds a Fine or To Coda: a jump needs the chart in play order. */
	flattened: boolean;
	/** Marks waiting for the next measure. */
	pending: Pending;
	/** The first measure of the replay being walked, which takes its section's text lines. */
	replay: number | null;
	section: { from: number; repeat: Repeat; line: number } | null;
	/** The `|: … :|` being walked: its first measure, and whether a line inside it repeats too. */
	bracket: Bracket | null;
	/** Text lines of bars no pass plays, by the played bar written last before them (0 for none): they go after it. */
	orphans: Map<number, Measure["text"]>;
	/** The index in `parse.lines` of the line being walked, and of the cell in it. */
	line: number;
	cell: number;
	/** How many measures were written before the bar line being read: none since means no bar of its own yet. */
	lineFrom: number;
	/** By line index, from that line on: whether something plays differently after the jump, and whether a bar is written (`armedFrom`). */
	armed: Armed[];
	/** The chart's jump is a D.C.: it comes back to the start. */
	fromStart: boolean;
	/** The first section occurrence of each heading, by its line: looked up once per heading, not searched. */
	occurrences: Map<number, SectionOccurrence>;
	/** By written number, how many measures in `out` have a Fine or To Coda after their notes. */
	stopsAt: Map<number, number>;
	/** By section heading's line, whether its replays repeat (`replayRepeats`): each section's lines read once. */
	replays: Map<number, boolean>;
	/** The index in `parse.lines` of each section heading, by its line, read when a replay first needs it. */
	headings: Map<number, number> | undefined;
	/** The section occurrence that plays each played bar first, by its index, built when a bracket is first written out. */
	owners: (SectionOccurrence | undefined)[] | undefined;
};

function add(w: Walk, m: Measure): void {
	m.marks.heading = w.pending.heading;
	m.marks.rehearsal = w.pending.rehearsal ?? m.marks.rehearsal;
	m.marks.start = w.pending.start;
	if (w.pending.opens) m.marks.repeatStart = true;
	m.lead = w.pending.lead;
	const own = m.played === null ? undefined : w.texts.get(m.played);
	m.text = own ? [...own, ...w.pending.text] : w.pending.text;
	if (m.played !== null && !own) w.texts.set(m.played, m.text);
	w.pending = nothing();
	w.out.push(m);
}

const occurrenceAt = (w: Walk, line: number) => w.occurrences.get(line);

/** The first occurrence of each section heading, by its line: what `find` by line gave. */
function firstOccurrences(parse: ChartParse): Map<number, SectionOccurrence> {
	const out = new Map<number, SectionOccurrence>();
	for (const o of parse.sections) if (!out.has(o.line)) out.set(o.line, o);
	return out;
}

/**
 * Hangs the text lines of the measures in `w.out` from `from` on that no
 * pass plays on the played measure written last before each, in written
 * order. Walks `w.out` in place: a copy of the measures before `from`, per
 * section written out, made the export quadratic. The walk back to the
 * played measure before `from` crosses only bars no pass plays since it,
 * which the next pass written out (its bars all played) stops.
 */
function hangUnplayed(w: Walk, from: number): void {
	let anchor = 0;
	for (let i = from - 1; i >= 0; i--) {
		const played = (w.out[i] as Measure).played;
		if (played !== null) {
			anchor = played;
			break;
		}
	}
	for (let i = from; i < w.out.length; i++) {
		const m = w.out[i] as Measure;
		if (m.played !== null) anchor = m.played;
		else hang(w.orphans, anchor, m);
	}
}

/**
 * Adds `m`'s text lines to those hung on `anchor`, in place: one array per
 * anchor, since copying it for each unplayed bar made the export quadratic.
 */
function hang(orphans: Walk["orphans"], anchor: number, m: Measure): void {
	if (m.text.length === 0 && m.foot.length === 0) return;
	const hung = orphans.get(anchor) ?? [];
	orphans.set(anchor, hung);
	for (const t of m.text) hung.push(t);
	for (const t of m.foot) hung.push(t);
}

/**
 * The measures from `from` on, written again as these bars play, with no
 * repeat marks: the first keeps its heading, lead text and Segno or Coda.
 */
function rewrite(w: Walk, from: number, bars: PlayedBar[]): void {
	const first = w.out[from];
	const pending = w.pending;
	hangUnplayed(w, from);
	for (let i = from; i < w.out.length; i++) unmarkStops(w, w.out[i] as Measure);
	w.out.length = from;
	w.pending = {
		...nothing(),
		heading: first?.marks.heading ?? null,
		start: first?.marks.start ?? [],
		lead: first?.lead ?? [],
	};
	for (const b of bars) add(w, measureOf(b, w.fermatas, w.shift));
	w.pending = pending;
	w.flattened = true;
}

const stops = (d: Direction) => d.kind === "fine" || d.kind === "to coda";

/** Puts `d` after `m`'s notes, if there is `m`, counting it among the measures with a Fine or To Coda there when `d` is its first. */
function endMark(w: Walk, m: Measure | undefined, d: Direction): void {
	if (!m) return;
	if (stops(d) && !m.marks.end.some(stops))
		w.stopsAt.set(m.written, (w.stopsAt.get(m.written) ?? 0) + 1);
	m.marks.end.push(d);
}

/**
 * Takes `m`, leaving `out`, from those counted by `endMark`. It only keeps
 * the count true: every `rewrite` also sets `flattened`, the one thing
 * `needsPlayOrder` decides, so no output depends on it today.
 */
function unmarkStops(w: Walk, m: Measure): void {
	if (!m.marks.end.some(stops)) return;
	w.stopsAt.set(m.written, (w.stopsAt.get(m.written) ?? 0) - 1);
}

const repeatsLine = (l: Line) =>
	(l.kind === "bars" && (l.opens || l.closes || l.repeat !== null || l.ending !== null)) ||
	(l.kind === "section" && l.repeat !== null);

/** Whether a replay repeats: its heading's `x N`, or a repeat in the section it replays. */
function replayRepeats(w: Walk, o: SectionOccurrence): boolean {
	const lines = w.parse.lines;
	w.headings ??= headingIndex(lines);
	const own = lines[w.headings.get(o.line) ?? -1];
	if (own !== undefined && repeatsLine(own)) return true;
	const of = o.replayOf ?? -1;
	let body = w.replays.get(of);
	if (body === undefined) {
		body = bodyRepeats(lines, w.headings.get(of) ?? -1);
		w.replays.set(of, body);
	}
	return body;
}

/** The index in `lines` of the first section heading on each source line. */
function headingIndex(lines: Line[]): Map<number, number> {
	const out = new Map<number, number>();
	lines.forEach((l, i) => {
		if (l.kind === "section" && !out.has(l.line)) out.set(l.line, i);
	});
	return out;
}

/** Whether a line after the heading at `from` (-1: from the chart's start), up to the next heading, repeats. */
function bodyRepeats(lines: Line[], from: number): boolean {
	for (let i = from + 1; i < lines.length; i++) {
		const l = lines[i] as Line;
		if (l.kind === "section") return false;
		if (repeatsLine(l)) return true;
	}
	return false;
}

/**
 * A replay a jump can't pass through as written: one that repeats (its
 * passes are written out, and barmark plays them once after the jump, with
 * its elision cutting from that one pass), or whose bars, the one its
 * elision cuts included, are followed by a Fine or To Coda (its measures
 * carry no directions).
 */
function needsPlayOrder(w: Walk, o: SectionOccurrence, bars: PlayedBar[]): boolean {
	if (replayRepeats(w, o)) return true;
	const written = new Set(bars.map((b) => b.written));
	if (o.elided) written.add(most(written) + 1);
	for (const n of written) if ((w.stopsAt.get(n) ?? 0) > 0) return true;
	return false;
}

/** An occurrence's bars as played, one measure each. */
function playedOut(w: Walk, o: SectionOccurrence): void {
	if (o.firstBar === null || o.lastBar === null) return;
	const bars = w.parse.bars.slice(o.firstBar - 1, o.lastBar);
	if (needsPlayOrder(w, o, bars)) w.flattened = true;
	for (const b of bars) add(w, measureOf(b, w.fermatas, w.shift));
}

type Running = Pick<Measure, "meter" | "time" | "key" | "tempo" | "feel" | "swingPercent">;

/**
 * The meter, key, tempo and feel a bar carries on from the one before it;
 * a chart's defaults at its start. The meter is the `time:` in force, not
 * a one-bar meter, which holds for its own bar only (grammar 2.4).
 */
function runningAfter(m: Measure | undefined): Running {
	if (!m) return { meter: { n: 4, d: 4 }, key: null, tempo: null, feel: "straight" };
	const { key, tempo, feel, swingPercent } = m;
	const meter = m.time ?? m.meter;
	return { meter, key, tempo, feel, ...(swingPercent === undefined ? {} : { swingPercent }) };
}

/**
 * A bar no pass plays, as written, in the meter, key, tempo and feel of the
 * measure before it; a `%` copies the bar written before it on the page, its
 * one-bar meter too (grammar 2.3), as the parser resolves a `%`: after a
 * replay heading, that is not the replay's last measure.
 */
function unplayed(w: Walk, cell: Extract<Cell, { kind: "slots" | "simile" }>): Measure {
	const running = runningAfter(w.out.at(-1));
	const before = w.page;
	const meter = cell.kind === "slots" ? cell.meter : before?.time && before.meter;
	if (meter) {
		running.time = running.meter;
		running.meter = meter;
	}
	return {
		...running,
		shown: w.written + w.shift,
		written: w.written,
		played: null,
		slots: cell.kind === "slots" ? cell.slots : (before?.slots ?? []),
		words: [],
		tacet: false,
		tempoChange: null,
		text: [],
		lead: [],
		foot: [],
		lyrics: [],
		marks: blank(),
	};
}

/** A written bar, with `%` resolved as the parser first played it. */
function writtenBar(w: Walk, cell: Extract<Cell, { kind: "slots" | "simile" }>): Measure {
	w.written++;
	if (cell.kind === "simile" || w.tutti?.has((w.parse.lines[w.line] as Line).line))
		w.copies.add(w.written);
	const played = w.firstPlay.get(w.written);
	w.page = played ? measureOf(played, w.fermatas, w.shift) : unplayed(w, cell);
	return w.page;
}

function cellIn(w: Walk, cell: Cell): void {
	const last = w.out[w.out.length - 1];
	if (cell.kind === "slots" || cell.kind === "simile") add(w, writtenBar(w, cell));
	else if (cell.kind === "rehearsal") w.pending.rehearsal = cell.label;
	else if (cell.kind === "fermata" && last) last.marks.fermata = true;
	else if (cell.kind === "direction") directionCell(w, cell.direction, last);
}

/**
 * Whether the cell being read comes before the first bar of a bar line that
 * starts an ending. barmark takes a To Coda or Fine there on entering that
 * ending, but the measure written before it is not the one played before
 * it: before a later ending it is the first ending's last, which play does
 * not reach after the jump, and before a first ending it is the body's
 * last, where the file would take the mark after the jump and barmark,
 * playing only the last ending then, never does.
 */
function leadsEnding(w: Walk): boolean {
	const line = w.parse.lines[w.line];
	if (line?.kind !== "bars" || line.ending === null) return false;
	return w.out.length === w.lineFrom;
}

/**
 * Segno and Coda wait for the next measure; the others go on the last, so
 * one with no bar after a waiting sign comes before it in the file, and one
 * before the first bar has no measure. A jump then needs the chart in play
 * order where the swap would play wrongly (`swapsWrongly`), and so does a
 * To Coda or Fine that leads an ending (`leadsEnding`).
 */
function directionCell(w: Walk, d: Direction, last: Measure | undefined): void {
	if (d.kind === "segno" || d.kind === "coda") w.pending.start.push(d);
	else {
		endMark(w, last, d);
		if (swapsWrongly(w, d, last) || (stops(d) && leadsEnding(w))) w.flattened = true;
	}
	// A jump on a bar line after a repeat's is taken after its passes, but
	// MuseScore takes a jump on a repeat's last measure on its first.
	if (d.kind === "jump" && last && last.marks.repeatEnd !== null) w.flattened = true;
}

/**
 * Whether a To Coda, Fine or jump the file can't hold in its place plays
 * wrongly as written:
 * - a To Coda or Fine after a waiting Segno or Coda: after the jump, play
 *   lands on the sign and must stop or leave at once, but the file has it
 *   on the bar before;
 * - a To Coda or Fine before the first bar, when a D.C. comes back to the
 *   start for it;
 * - a jump before the first bar, or a D.S. straight after its waiting
 *   Segno, when a Fine, To Coda, repeat or replay follows it (`armedAfter`):
 *   the jump lands where play would go on anyway, but arms them, and the
 *   import can't place it, so drops it. A jump after a waiting Coda, or a D.C. after a
 *   waiting Segno, is taken on the forward pass before anything lands on
 *   the sign: the file plays it as written.
 */
function swapsWrongly(w: Walk, d: Direction, last: Measure | undefined): boolean {
	if (d.kind === "fine" || d.kind === "to coda")
		return w.pending.start.length > 0 || (!last && w.fromStart);
	if (d.kind !== "jump") return false;
	const segno = d.to === "segno" && w.pending.start.some((s) => s.kind === "segno");
	return (!last || segno) && armedAfter(w);
}

/**
 * Whether something plays differently after the jump: the repeated section
 * the jump is in (its `x N` is on the heading above it, and after the jump
 * it plays once), or something on the jump's line after it, or after that.
 */
function armedAfter(w: Walk): boolean {
	if (w.section !== null && w.section.repeat !== null) return true;
	const line = w.parse.lines[w.line];
	const later = w.armed[w.line + 1] ?? { armed: false, bars: false };
	if (line?.kind !== "bars") return later.armed;
	// The slice is per jump cell, so quadratic only for a line of thousands of
	// jumps: a chart with more than one jump is an error, refused before export.
	return repeatsLine(line) || cellsArm(line.cells.slice(w.cell + 1), later).armed;
}

const stopCell = (c: Cell) =>
	c.kind === "direction" && (c.direction.kind === "fine" || c.direction.kind === "to coda");

/** From a point on: whether something plays differently after the jump, and whether a bar is written. */
type Armed = { armed: boolean; bars: boolean };

/** `cells` and what follows them (`after`): a Fine or To Coda arms only with a bar after it to stop or skip. */
function cellsArm(cells: Cell[], after: Armed): Armed {
	let { armed, bars } = after;
	for (let k = cells.length - 1; k >= 0; k--) {
		const c = cells[k] as Cell;
		if (c.kind === "slots" || c.kind === "simile") bars = true;
		else if (stopCell(c) && bars) armed = true;
	}
	return { armed, bars };
}

/** The headings (by line) of the sections written with a Fine, To Coda or repeat in them: what a replay of them plays again. */
function sectionsArm(lines: Line[]): Set<number> {
	const out = new Set<number>();
	let heading: number | null = null;
	for (const l of lines) {
		if (l.kind === "section") heading = l.line;
		const arms =
			(l.kind === "section" && l.repeat !== null) ||
			(l.kind === "bars" && (repeatsLine(l) || l.cells.some(stopCell)));
		if (arms && heading !== null) out.add(heading);
	}
	return out;
}

/**
 * For each line, from it on: whether something plays differently after the
 * jump (a Fine or To Coda with a bar after it, a repeat, a repeated section
 * or a replay of a section holding one of those), and whether a bar is
 * written.
 */
function armedFrom(parse: ChartParse): Armed[] {
	const own = sectionsArm(parse.lines);
	const replays = new Set(
		parse.sections.flatMap((o) => (o.replayOf !== null && own.has(o.replayOf) ? [o.line] : [])),
	);
	const out: Armed[] = [];
	let at: Armed = { armed: false, bars: false };
	for (let i = parse.lines.length - 1; i >= 0; i--) {
		const l = parse.lines[i] as Line;
		if (l.kind === "section" && (l.repeat !== null || replays.has(l.line)))
			at = { ...at, armed: true };
		if (l.kind === "bars") at = cellsArm(l.cells, { ...at, armed: at.armed || repeatsLine(l) });
		out[i] = at;
	}
	return out;
}

/** Lines that may stand between a repeat's endings, and between an ending's lines (barmark's `endingLines.ts`). */
const BETWEEN_ENDINGS = new Set<Line["kind"]>(["text", "credit", "lyrics", "break"]);

type BarsLine = Extract<Line, { kind: "bars" }>;

/** The passes of the ending a bar line starts or continues (grammar 5.1); null for any other. */
const endingOf = (line: BarsLine) => line.ending ?? line.continues ?? null;

/** The passes a repeat closed by this ending plays: the highest number of its endings. */
function passes(lines: Line[], i: number): number {
	let max = 0;
	for (let k = i; k < lines.length; k++) {
		const l = lines[k] as Line;
		if (BETWEEN_ENDINGS.has(l.kind)) continue;
		const ending = l.kind === "bars" ? endingOf(l) : null;
		if (!ending) break;
		max = Math.max(max, ...ending);
	}
	return max;
}

/** Whether the next bar line from `next` (past lines between endings) continues an ending; reads only up to it. */
function goesOn(lines: Line[], next: number): boolean {
	let k = next;
	while (k < lines.length && BETWEEN_ENDINGS.has((lines[k] as Line).kind)) k++;
	const after = lines[k];
	return after?.kind === "bars" && after.continues !== undefined;
}

/** An ending starts on its first bar line's first measure and stops on its last bar line's last (grammar 5.1). */
function endingMarks(line: BarsLine, first: Measure, last: Measure, more: boolean): void {
	const numbers = endingOf(line);
	if (!numbers) return;
	if (line.ending) first.marks.ending = { numbers, start: true, stop: null };
	if (more) return;
	last.marks.ending = {
		...(last.marks.ending ?? { numbers, start: false }),
		stop: line.closes ? "stop" : "discontinue",
	};
}

/** A bar line with no bar (directions, `...`): its `|:` opens the next measure, its `:|` closes the last. */
function barlessMarks(w: Walk, line: BarsLine): void {
	if (line.opens) w.pending.opens = true;
	const last = w.out.at(-1);
	if (line.closes && last && !endingOf(line)) last.marks.repeatEnd = line.repeat ?? 2;
}

function lineMarks(w: Walk, line: BarsLine, from: number, lines: Line[], i: number): void {
	const first = w.out[from];
	const last = w.out[w.out.length - 1];
	if (from === w.out.length) barlessMarks(w, line);
	if (!first || !last) return;
	if (line.opens) first.marks.repeatStart = true;
	endingMarks(line, first, last, goesOn(lines, i));
	const ending = endingOf(line);
	if (line.closes)
		last.marks.repeatEnd = ending ? Math.max(...ending, passes(lines, i)) : (line.repeat ?? 2);
	else if (line.repeat !== null) {
		first.marks.repeatStart = true;
		last.marks.repeatEnd = line.repeat;
	}
}

/**
 * The played bars of the section occurrence that plays bar `p` first, from
 * `p` on, `count` at most: sliced to them, not to the occurrence's end,
 * which a section of many brackets made quadratic.
 */
function occurrenceFrom(w: Walk, p: number, count: number): PlayedBar[] {
	w.owners ??= barOwners(w.parse);
	const end = w.owners[p]?.lastBar ?? w.parse.bars.length;
	return w.parse.bars.slice(p - 1, Math.min(end, p - 1 + count));
}

/** By played bar, the first section occurrence (in `parse.sections`' order) whose bars hold it. */
function barOwners(parse: ChartParse): (SectionOccurrence | undefined)[] {
	const out: (SectionOccurrence | undefined)[] = [];
	for (const s of parse.sections) {
		if (s.firstBar === null) continue;
		for (let p = s.firstBar; p <= (s.lastBar ?? 0); p++) out[p] ??= s;
	}
	return out;
}

/**
 * A `|: … :|`'s bars as played, from its first measure: `count` of them,
 * no further than its own bars and its section's occurrence (a jump
 * inside it leaves them).
 */
function bracketPlays(w: Walk, from: number, count: number): PlayedBar[] {
	const first = w.out[from];
	const last = w.out.at(-1);
	if (!first || first.played === null || !last) return [];
	const inside = (b: PlayedBar) => b.written >= first.written && b.written <= last.written;
	const bars = occurrenceFrom(w, first.played, count);
	const out = bars.findIndex((b) => !inside(b));
	return out < 0 ? bars : bars.slice(0, out);
}

/** The passes a `:|` plays: its `x N`, two, or one for an open repeat (its one pass is played). */
const closingPasses = (line: BarsLine) => (line.repeat === "open" ? 1 : (line.repeat ?? 2));

/** Counts a line's bars into the bracket: a body line's as often as its own `x N` plays it, an ending's once per pass it takes. */
function countLine(b: Bracket, line: BarsLine, bars: number): void {
	const ending = endingOf(line);
	if (ending) {
		b.endings += bars * ending.length;
		b.passes = Math.max(b.passes, ...ending);
	} else b.body += bars * (line.closes || typeof line.repeat !== "number" ? 1 : line.repeat);
}

/** The `|: … :|`'s last line: its last ending, or its `:|` with no endings after it. */
const endsBracket = (line: BarsLine, lines: Line[], next: number) =>
	endingOf(line) ? !line.closes && !goesOn(lines, next) : line.closes && passes(lines, next) === 0;

/**
 * A `|: … :|` holding a bar line's `x N`, written out in play order once
 * its last line (its last ending's) is walked: MusicXML's repeats don't
 * nest, so no program plays the two backward repeats as barmark does.
 */
function bracketLine(w: Walk, line: BarsLine, from: number, lines: Line[], next: number): void {
	if (line.opens) w.bracket = { from, nested: false, body: 0, endings: 0, passes: 0 };
	const b = w.bracket;
	if (!b) return;
	if (!line.closes && line.repeat !== null) b.nested = true;
	countLine(b, line, w.out.length - from);
	if (!endsBracket(line, lines, next)) return;
	w.bracket = null;
	const passes = endingOf(line) ? b.passes : closingPasses(line);
	const bars = b.nested ? bracketPlays(w, b.from, passes * b.body + b.endings) : [];
	if (bars.length) rewrite(w, b.from, bars);
}

const repeats = (m: Measure) =>
	m.marks.repeatStart || m.marks.repeatEnd !== null || m.marks.ending !== null;

/** A section's `x N`: repeat bar lines around it, or its passes written out when it holds repeats. */
function closeSection(w: Walk): void {
	const s = w.section;
	w.section = null;
	if (!s || s.repeat === null || w.out.length === s.from) return;
	const inside = w.out.slice(s.from);
	const o = occurrenceAt(w, s.line);
	if (inside.some(repeats) && o) {
		if (o.firstBar !== null && o.lastBar !== null)
			rewrite(w, s.from, w.parse.bars.slice(o.firstBar - 1, o.lastBar));
		return;
	}
	(inside[0] as Measure).marks.repeatStart = true;
	(inside[inside.length - 1] as Measure).marks.repeatEnd = s.repeat;
}

/**
 * Text waiting for a bar when a heading or the chart's end comes: after the
 * last bar written, at its section's foot, or before the heading when no bar
 * came before it. Taken before a section is closed, whose passes written out
 * would give it to their first bar.
 */
function closeText(w: Walk): void {
	const text = w.pending.text;
	w.pending.text = [];
	closeSection(w);
	const last = w.out[w.out.length - 1];
	// A loop, not `push(...text)`: one argument a line overflows Node's stack.
	const into = last ? last.foot : w.pending.lead;
	for (const t of text) into.push(t);
	if (!last) return;
	if (last.played !== null) w.feet.set(last.played, last.foot);
}

function sectionLine(w: Walk, line: Extract<Line, { kind: "section" }>): void {
	closeText(w);
	const o = occurrenceAt(w, line.line);
	w.shift = line.pageShift ?? 0;
	w.pending.heading = line.name;
	w.replay = null;
	if (o && o.replayOf !== null) {
		w.replay = w.out.length;
		playedOut(w, o);
	} else w.section = { from: w.out.length, repeat: line.repeat, line: line.line };
}

/** A text line goes below the next bar, or below a replay's first bar when it is the replay's own. */
function textLine(w: Walk, line: string): void {
	const note = /^#{3,}\s*/.exec(line);
	const t = { text: note ? line.slice(note[0].length) : line, note: note !== null };
	const replay = w.replay === null ? undefined : w.out[w.replay];
	if (replay) replay.text.push(t);
	else w.pending.text.push(t);
}

/** The written number of a chart's first written bar: 0 for a pickup (grammar 2.4), else 1. */
export const firstWritten = (parse: Pick<ChartParse, "pickup">): number => (parse.pickup ? 0 : 1);

/**
 * The tutti bars' lines a stream pays for: every stream's but the first
 * part's first; never a lyric staff's (`extra`), which writes rows, not bars.
 */
function tuttiPaid(work: Work, extra: Extra | undefined): Set<number> | undefined {
	if (!work.tutti || extra) return undefined;
	work.streams = (work.streams ?? 0) + 1;
	return work.streams > 1 ? work.tutti : undefined;
}

/**
 * The bars as written, in written order, with the marks that play them in
 * play order. Bars written out again, bars a `%` copies and tutti bars a
 * part before wrote are charged to `work` first, with `extra` for what a
 * caller writes beyond them (one budget for every part and line of an
 * export): past it, throws `TooMuchWork`.
 */
export function writtenMeasures(
	parse: ChartParse,
	work: Work = { left: MAX_WRITTEN_OUT },
	extra?: Extra,
): Measure[] {
	const out = chargedMeasures(parse, work, extra);
	withLyrics(parse, out);
	return out;
}

/**
 * The bars as written, charged to `work`, before their syllables are put
 * under them: what `writtenMeasures` builds before the costly part, so a
 * test can see a chart refused without building it.
 */
export function chargedMeasures(parse: ChartParse, work: Work, extra?: Extra): Measure[] {
	const firstPlay = new Map<number, PlayedBar>();
	for (const b of parse.bars) if (!firstPlay.has(b.written)) firstPlay.set(b.written, b);
	const w: Walk = {
		parse,
		out: [],
		shift: 0,
		written: firstWritten(parse) - 1,
		page: undefined,
		firstPlay,
		copies: new Set(),
		tutti: tuttiPaid(work, extra),
		fermatas: fermataBars(parse.events),
		texts: new Map(),
		feet: new Map(),
		flattened: false,
		pending: nothing(),
		replay: null,
		section: null,
		bracket: null,
		orphans: new Map(),
		line: 0,
		cell: 0,
		lineFrom: 0,
		armed: armedFrom(parse),
		fromStart: hasJump(parse, "start"),
		occurrences: firstOccurrences(parse),
		stopsAt: new Map(),
		replays: new Map(),
		headings: undefined,
		owners: undefined,
	};
	parse.lines.forEach((line, i) => {
		w.line = i;
		if (line.kind === "section") sectionLine(w, line);
		if (line.kind === "text") textLine(w, line.text);
		if (line.kind !== "bars") return;
		w.replay = null;
		const from = w.out.length;
		w.lineFrom = from;
		line.cells.forEach((cell, k) => {
			w.cell = k;
			cellIn(w, cell);
		});
		lineMarks(w, line, from, parse.lines, i + 1);
		bracketLine(w, line, from, parse.lines, i + 1);
	});
	closeText(w);
	const out = w.flattened && hasJump(parse) ? inPlayOrder(w) : w.out;
	chargeMeasures(parse, out, w.copies, work, extra);
	return out;
}

/** Whether the chart has a jump; to the start or to the segno alone, when `to` says. */
const hasJump = (parse: ChartParse, to?: "start" | "segno") =>
	parse.lines.some(
		(l) =>
			l.kind === "bars" &&
			l.cells.some(
				(c) =>
					c.kind === "direction" &&
					c.direction.kind === "jump" &&
					(to === undefined || c.direction.to === to),
			),
	);

/**
 * The whole chart in play order, with no repeats or jumps: what a chart
 * needs when a jump passes through passes written out, since a written bar
 * can't play once after the jump and twice before it. Headings, rehearsal
 * marks, fermatas and text lines stay; the text lines of bars no pass
 * plays go after the played bar written before them.
 */
function inPlayOrder(w: Walk): Measure[] {
	hangUnplayed(w, 0);
	const headings = new Map<number, string>();
	for (const o of w.parse.sections) if (o.firstBar !== null) headings.set(o.firstBar, o.name);
	const shifts = playedShifts(w.parse);
	const out = w.parse.bars.map((b, i) => {
		const m = measureOf(b, w.fermatas, shifts.get(b.index) ?? 0);
		m.marks.heading = headings.get(b.index) ?? null;
		m.text = w.texts.get(b.index) ?? [];
		m.foot = [...(w.feet.get(b.index) ?? []), ...(w.orphans.get(b.index) ?? [])];
		if (i === 0) m.lead = w.out[0]?.lead ?? [];
		return m;
	});
	const head = out[0];
	if (head) head.text = [...(w.orphans.get(0) ?? []), ...head.text];
	return out;
}

/**
 * Each played bar's `pageShift`, by its index: the shift of the heading of the
 * section occurrence that plays it (a replay's for a replay's bars, the
 * written heading's when a jump plays a section again); none before a heading.
 */
function playedShifts(parse: ChartParse): Map<number, number> {
	const byLine = new Map<number, number>();
	for (const l of parse.lines)
		if (l.kind === "section" && l.pageShift) byLine.set(l.line, l.pageShift);
	const out = new Map<number, number>();
	for (const o of parse.sections) {
		const shift = byLine.get(o.line);
		if (shift === undefined || o.firstBar === null || o.lastBar === null) continue;
		for (let i = o.firstBar; i <= o.lastBar; i++) out.set(i, shift);
	}
	return out;
}
