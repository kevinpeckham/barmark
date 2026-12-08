/** The chart's text lines (spec 3.8): each once, at its place in play order. */
import type { ChartParse, Line } from "barmark";
import { add, barQuarters, ZERO } from "./quarters.js";
import type { Performance, Quarters } from "./types.js";

type Span = { at: Quarters; end: Quarters };

/** Where each written bar first plays, by its written number. */
function firstPlays(bars: Performance["bars"]): Map<number, Span> {
	const out = new Map<number, Span>();
	for (const b of bars)
		if (!out.has(b.written)) out.set(b.written, { at: b.at, end: add(b.at, barQuarters(b.meter)) });
	return out;
}

/** Where a replay heading's first pass starts, by the heading's line; none for a replay no pass plays. */
function replayStarts(parse: ChartParse, bars: Performance["bars"]): Map<number, Quarters> {
	const at = new Map(bars.map((b) => [b.index, b.at]));
	const out = new Map<number, Quarters>();
	for (const o of parse.sections) {
		const start = o.firstBar === null ? undefined : at.get(o.firstBar);
		if (o.replayOf !== null && start && !out.has(o.line)) out.set(o.line, start);
	}
	return out;
}

const writesBars = (l: Extract<Line, { kind: "bars" }>) =>
	l.cells.filter((c) => c.kind === "slots" || c.kind === "simile").length;

/**
 * A text line's text: a `###` note (grammar 1: deeper headings are text)
 * without its markup, as the MusicXML export shows it (`measures.ts`,
 * `textLine`; there in italics, which a MIDI text event has no way to say).
 */
const shownText = (l: Extract<Line, { kind: "text" }>) => l.text.replace(/^#{3,}\s*/, "");

type Walk = {
	out: Performance["texts"];
	firsts: Map<number, Span>;
	/** Text lines waiting for the next bar. */
	pending: string[];
	/** The end of the first play of the played bar written last: where a text line after it goes. */
	after: Quarters;
	/** The start of the replay whose heading the walk is under; null under any other. */
	replay: Quarters | null;
};

function flush(w: Walk, at: Quarters): void {
	for (const text of w.pending) w.out.push({ at, text });
	w.pending = [];
}

/** A bar line: waiting text goes before its first bar's first play, or after the bar before when no pass plays it. */
function barsLine(w: Walk, l: Extract<Line, { kind: "bars" }>): void {
	w.replay = null;
	const count = writesBars(l);
	if (l.firstWritten === undefined || count === 0) return;
	flush(w, w.firsts.get(l.firstWritten)?.at ?? w.after);
	for (let k = 0; k < count; k++) w.after = w.firsts.get(l.firstWritten + k)?.end ?? w.after;
}

/**
 * Each text line once, in play order as the chart writes it: before the
 * first play of the bar after it; after the bar before it when a heading or
 * the chart's end comes first (a section's foot); at a replay's start under
 * its heading; and after the played bar written before it when no pass
 * plays the bar after it. Text before every bar is at the start.
 */
export function textsOf(parse: ChartParse, bars: Performance["bars"]): Performance["texts"] {
	const replays = replayStarts(parse, bars);
	const w: Walk = { out: [], firsts: firstPlays(bars), pending: [], after: ZERO, replay: null };
	for (const l of parse.lines) {
		if (l.kind === "text") {
			const text = shownText(l);
			// An empty note (`###`) shows nothing, so it writes nothing, as in MusicXML.
			if (text.trim() === "") continue;
			if (w.replay) w.out.push({ at: w.replay, text });
			else w.pending.push(text);
		} else if (l.kind === "section") {
			flush(w, w.after);
			w.replay = replays.get(l.line) ?? null;
		} else if (l.kind === "bars") barsLine(w, l);
	}
	flush(w, w.after);
	return w.out;
}
