/**
 * A jump or To Coda written at the very start of a measure, before any
 * note, rest, harmony or forward in it, as Dorico writes one: it means
 * "jump here, before this measure plays", so it acts at the end of the
 * measure before, where MuseScore and barmark's own export write it. Only
 * Dorico's files are read this way (`readScore`): ireal-musicxml writes a
 * jump at the start of the measure it ends. Each such `<sound>` moves
 * there, with the words at the measure's start that spell a jump (only
 * when a jump `<sound>` at that start moves, in any part: words alone
 * stay where they are), and play
 * (`order.ts`) and the chart's cells (`marks.ts`) read them as written at
 * that measure's end. A `<sound>` that also says something else (a tempo,
 * a sign) is split: its jump moves, the rest stays. A mark in the first
 * measure stays, having no measure before; so does one after a measure
 * ending in a backward repeat in any part, which is passed through more
 * than once. A `<sound>` or direction whose `<offset>` is not 0 is not at
 * the start.
 */
import { directionOf, tidy } from "./marks.js";
import type { Mark, ReadMeasure } from "./read.js";

/** The `<sound>` attributes that jump, or end play. */
const JUMP_SOUNDS = ["dacapo", "dalsegno", "tocoda", "fine"];
/** The direction cells words name that act where play leaves a bar (grammar 5.2). */
const JUMP_CELLS = new Set(["jump", "to coda", "fine"]);

const pick = (attrs: Record<string, string>, keep: (name: string) => boolean) =>
	Object.fromEntries(Object.entries(attrs).filter(([name]) => keep(name)));

type Split = { moves: Mark | null; stays: Mark | null };

const STAYS = (mark: Mark): Split => ({ moves: null, stays: mark });

/** A lead `<sound>`'s jump, to move, and the rest of it, to stay: either may be null. */
function splitSound(mark: Mark): Split {
	if (mark.kind !== "sound") return STAYS(mark);
	const jump = pick(mark.node.attrs, (a) => JUMP_SOUNDS.includes(a));
	if (Object.keys(jump).length === 0) return STAYS(mark);
	const rest = pick(mark.node.attrs, (a) => !JUMP_SOUNDS.includes(a));
	const moves = { ...mark, node: { ...mark.node, attrs: jump, children: [] } };
	const keeps = Object.keys(rest).length > 0 || mark.node.children.length > 0;
	return { moves, stays: keeps ? { ...mark, node: { ...mark.node, attrs: rest } } : null };
}

/** A lead mark's jump, to move, and what stays, once a `<sound>` at the measure's start moves (in any part). */
function split(mark: Mark): Split {
	if (mark.kind !== "words") return splitSound(mark);
	const d = mark.placement === "below" ? null : directionOf(tidy(mark.text));
	return d && JUMP_CELLS.has(d.kind) ? { moves: mark, stays: null } : STAYS(mark);
}

/** Whether a `<sound>` at the measure's start jumps: then it, and the words that spell a jump there, move. */
const movesSound = (m: ReadMeasure) =>
	m.marks.some((k) => k.lead && k.kind === "sound" && splitSound(k).moves !== null);

/**
 * Moves each measure's lead jumps to the end of the measure before, in
 * place, in every part. Whether a measure's jump moves is decided across
 * the parts, as play reads them (`structure.ts`, `scoreMeasures`): a jump
 * `<sound>` at its start in any part moves the jump words at that start in
 * every part, and a backward repeat closing the measure before in any part
 * keeps them all where they are.
 */
export function moveLeadJumps(parts: ReadMeasure[][]): void {
	const closes = new Set<number>();
	const moves = new Set<number>();
	for (const part of parts)
		part.forEach((m, i) => {
			if (m.repeatEnd) closes.add(i);
			if (movesSound(m)) moves.add(i);
		});
	// Each part's own measures, so the work is the file's measures, never measures times parts.
	for (const part of parts)
		for (let i = 1; i < part.length; i++) if (moves.has(i) && !closes.has(i - 1)) moveInto(part, i);
}

/** Moves measure `i`'s lead jumps, and the jump words at its start, to the end of measure `i - 1`. */
function moveInto(part: ReadMeasure[], i: number): void {
	const m = part[i];
	const before = part[i - 1];
	if (!m || !before) return;
	const stays: Mark[] = [];
	for (const mark of m.marks) {
		const pieces = mark.lead ? split(mark) : STAYS(mark);
		if (pieces.moves) before.marks.push({ ...pieces.moves, at: before.length, lead: false });
		if (pieces.stays) stays.push(pieces.stays);
	}
	m.marks = stays;
}
