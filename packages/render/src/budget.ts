/**
 * The drawing's budget: an upper bound on the characters of markup a model
 * draws, counted from the model before any markup is built, so a short
 * chart whose replays, repeats or `%` would draw its bars millions of times
 * is refused without drawing them (`layoutChart` sets `tooLarge`). The
 * markup draws every replay, repeat and `%` in full, so its length is what
 * the chart plays times what each bar draws, which the chart's own length
 * does not bound.
 *
 * The count is never less than what `renderChart` writes with any options
 * (`budget.test.ts` holds it over the examples and shapes aimed at each
 * kind of text), less what the chart does not decide: the stylesheet, a
 * `fontUrl`'s rule and the caller's own `part` string. Each thing drawn is
 * charged a fixed amount above the most markup it writes with every option
 * on (chord notes, numerals, played numbers, wrapping), measured on its
 * costliest form: a chart's wrapper, header and played rules 3,000; a
 * section 500; a row 800; a system 300; a cell 800 (a bar with every
 * attribute, its spoken name and its chord notes' box, or a sign); a slot
 * 150, and 300 more with a push, accent or pedal mark; a chord 100, and 30
 * for each character of its name and each of its notes (a note set's notes
 * are drawn each in their own markup); a group 150 and 80 a member; a
 * guitar diagram 2,500; each verse's line in a bar 160, its places 40 and
 * its syllables 100; an empty cell 50. Each text from the chart is charged
 * six characters for each it holds (escaped, `"` is `&quot;`) for each
 * place it is written: twice where it is drawn and said; a text drawn
 * shortened (an unreadable slot's past 64, its message past 256, a line
 * with an error and its messages past 1,024) at its shortened length.
 */
import type { ChordRecord, Slot, Syllable } from "barmark";
import type { BlockItem, CellModel, ChartModel, ErrorItem, RowItem, Verse } from "./types.js";

/**
 * The most characters a chart may draw. Measured 2026-12-12 under Bun
 * 1.4.5 (FINDINGS, "The renderer drew every replay in full"): the
 * costliest charts counted at the limit draw in at most 2.4 s and 1 GB.
 */
export const MAX_DRAWN = 60_000_000;

/** Escaped text written `times`: six characters for each it holds, or for each of the `shown` and "…" drawn of it shortened (`shorten`). */
const text = (s: string, times = 1, shown = s.length) => 6 * times * Math.min(s.length, shown + 1);

/** A chord's name and notes, drawn and said. */
const chord = (r: ChordRecord) => 30 * (r.canonical.length + r.pitches.length);

const marked = (s: Slot) =>
	Boolean(("push" in s && s.push) || (s.kind === "chord" && (s.articulation || s.pedal)));

function slot(s: Slot, verses: number): number {
	let n = 150 + 80 * verses + (marked(s) ? 300 : 0);
	if (s.kind === "group") for (const m of s.members) n += 80 + slot(m, verses);
	if (s.kind === "unknown") n += text(s.text ?? "", 2, 64);
	if (s.kind === "chord") n += 100 + chord(s.chord) + text(s.voicing?.canonical ?? "", 2);
	return n;
}

/** A syllable, drawn and said: its parts and what joins them. */
const syllable = (s: Syllable) =>
	100 + (s.kind === "sung" ? s.parts.reduce((k, p) => k + 12 + text(p, 2), 0) : 0);

function verse(v: Verse): number {
	let n = 0;
	for (const places of v.cells)
		for (const place of places) n += place.reduce((k, s) => k + syllable(s), 40);
	return n;
}

const error = (e: ErrorItem) =>
	200 + text(e.source, 1, 1024) + text(e.messages.join("; "), 2, 1024);

/** A cell, its rehearsal mark, words, unreadable slots' messages and slots; each verse's line in it. */
function cell(c: CellModel, verses: number): number {
	let n = 800 + 160 * verses;
	if (c.kind === "rehearsal") n += text(c.label, 2);
	if (c.kind !== "slots") return n;
	for (const w of c.words ?? []) n += 80 + text(w.text, 2);
	for (const m of c.unread ?? []) n += 30 + text(m, 2, 256);
	for (const s of c.slots) n += slot(s, verses);
	return n;
}

/** The passes a row's ending, or the ending it continues, names. */
const passes = (r: RowItem) => (r.ending?.length ?? 0) + (r.continues?.length ?? 0);

/** A row: its ending's passes, the empty cells to its section's width, each verse and cell, counted until past `room`. */
function row(r: RowItem, columns: number, room: number): number {
	const verses = [...(r.verses ?? []), ...(r.lyrics ?? [])];
	let n = 800 + 50 * Math.max(0, columns - r.cells.length);
	n += 40 * passes(r);
	for (const v of verses) n += verse(v);
	for (const c of r.cells) {
		if (n > room) break;
		n += cell(c, verses.length);
	}
	return n;
}

/** A system: each part's name drawn and said, its label drawn and as a CSS string, and its row. */
function system(i: Extract<BlockItem, { kind: "system" }>, columns: number, room: number): number {
	let n = 300;
	for (const p of i.rows) {
		if (n > room) break;
		n += 70 + 14 * p.name.length + 13 * p.label.length;
		n += p.row.kind === "row" ? row(p.row, columns, room - n) : error(p.row);
	}
	return n;
}

function item(i: BlockItem, columns: number, room: number): number {
	if (i.kind === "text") return 60 + text(i.text);
	if (i.kind === "directive") return 700;
	if (i.kind === "error") return error(i);
	return i.kind === "row" ? row(i, columns, room) : system(i, columns, room);
}

/** The header, the credits and copyright, the diagnostics and the diagram strip. */
function head(model: ChartModel): number {
	let n = 3000 + text(model.title ?? "");
	for (const p of model.parts) n += 2 + text(p.name);
	for (const c of Object.values(model.credits).flat()) n += 60 + text(c);
	for (const d of model.diagnostics) n += 60 + text(d.message);
	for (const d of model.diagrams)
		n += 2500 + 2 * chord(d.chord) + (d.voicing ? 2 * chord(d.voicing) : 0);
	return n;
}

/**
 * At least the characters the model draws, counted only until the count
 * passes `limit`: the count's own work is bounded by the limit's, and a
 * chart that draws too much is never counted to the end.
 */
export function drawnSize(model: ChartModel, limit = MAX_DRAWN): number {
	let n = head(model);
	for (const b of model.blocks) {
		n += 500 + text(b.heading ?? "", 2);
		for (const i of b.items) {
			if (n > limit) return n;
			n += item(i, b.columns, limit - n);
		}
	}
	return n;
}
