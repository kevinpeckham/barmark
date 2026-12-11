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
 * measure stays, having no measure before. After a measure ending in a
 * backward repeat in any part, which is passed through more than once, a
 * D.C. or D.S. stays (moved there it would be taken on the repeat's first
 * pass), acting a bar late. A To Coda or Fine does move there: it does
 * nothing until the jump, and after the jump the repeat plays once
 * (`order.ts`). Unless that measure is in an ending (after the jump only
 * the last ending is played, and a mark moved into an earlier one would
 * never be reached) or the mark's own measure carries the segno (the
 * return from a D.S. never passes the measure before): then it stays too,
 * a bar late. A `<sound>` or direction
 * whose `<offset>` is not 0 is not at the start.
 */
import { directionOf, tidy } from "./marks.js";
import type { Mark, ReadMeasure } from "./read.js";

/** What moves from a measure's start: the `<sound>` attributes, and the direction cells words name (grammar 5.2). */
type Moving = { sounds: readonly string[]; cells: ReadonlySet<string> };
/** Every jump, and what ends play: where the measure before is played once. */
const ALL: Moving = {
	sounds: ["dacapo", "dalsegno", "tocoda", "fine"],
	cells: new Set(["jump", "to coda", "fine"]),
};
/** Only what acts after the jump: where the measure before closes a repeat. */
const AFTER_THE_JUMP: Moving = { sounds: ["tocoda", "fine"], cells: new Set(["to coda", "fine"]) };

const pick = (attrs: Record<string, string>, keep: (name: string) => boolean) =>
	Object.fromEntries(Object.entries(attrs).filter(([name]) => keep(name)));

type Split = { moves: Mark | null; stays: Mark | null };

const STAYS = (mark: Mark): Split => ({ moves: null, stays: mark });

/** A lead `<sound>`'s jump, to move, and the rest of it, to stay: either may be null. */
function splitSound(mark: Mark, { sounds }: Moving): Split {
	if (mark.kind !== "sound") return STAYS(mark);
	const jump = pick(mark.node.attrs, (a) => sounds.includes(a));
	if (Object.keys(jump).length === 0) return STAYS(mark);
	const rest = pick(mark.node.attrs, (a) => !sounds.includes(a));
	const moves = { ...mark, node: { ...mark.node, attrs: jump, children: [] } };
	const keeps = Object.keys(rest).length > 0 || mark.node.children.length > 0;
	return { moves, stays: keeps ? { ...mark, node: { ...mark.node, attrs: rest } } : null };
}

/** A lead mark's jump, to move, and what stays, once a `<sound>` at the measure's start moves (in any part). */
function split(mark: Mark, moving: Moving): Split {
	if (mark.kind !== "words") return splitSound(mark, moving);
	const d = mark.placement === "below" ? null : directionOf(tidy(mark.text));
	return d && moving.cells.has(d.kind) ? { moves: mark, stays: null } : STAYS(mark);
}

/** Whether a `<sound>` at the measure's start jumps: then it, and the words that spell a jump there, move. */
const movesSound = (m: ReadMeasure, moving: Moving) =>
	m.marks.some((k) => k.lead && k.kind === "sound" && splitSound(k, moving).moves !== null);

/** What one part says of each measure, added to what the parts before said. */
type Seen = {
	closes: Set<number>;
	inEnding: Set<number>;
	segno: Set<number>;
	all: Set<number>;
	after: Set<number>;
};

/** Whether the measure carries the segno, drawn or named by a `<sound>`, as play looks for it (`order.ts`). */
const hasSegno = (m: ReadMeasure) =>
	m.marks.some(
		(k) => k.kind === "segno" || (k.kind === "sound" && k.node.attrs.segno !== undefined),
	);

const startsEnding = (m: ReadMeasure) => m.ending?.start === true;
const endsEnding = (m: ReadMeasure) => m.ending?.stop === true || m.ending?.discontinue === true;

/** The jumps at a measure's start, by what may move. */
function seeJumps(m: ReadMeasure, i: number, seen: Seen): void {
	if (movesSound(m, ALL)) seen.all.add(i);
	if (movesSound(m, AFTER_THE_JUMP)) seen.after.add(i);
	if (hasSegno(m)) seen.segno.add(i);
}

function see(part: ReadMeasure[], seen: Seen): void {
	let open = false;
	part.forEach((m, i) => {
		if (m.repeatEnd) seen.closes.add(i);
		const inside = open || startsEnding(m);
		if (inside) seen.inEnding.add(i);
		open = inside && !endsEnding(m);
		seeJumps(m, i, seen);
	});
}

/** What moves from measure `i`'s start to the end of the measure before, null for nothing. */
function movingAt(i: number, seen: Seen): Moving | null {
	if (!seen.closes.has(i - 1)) return seen.all.has(i) ? ALL : null;
	const reached = !seen.inEnding.has(i - 1) && !seen.segno.has(i);
	return seen.after.has(i) && reached ? AFTER_THE_JUMP : null;
}

/**
 * Moves each measure's lead jumps to the end of the measure before, in
 * place, in every part. Whether a measure's jump moves is decided across
 * the parts, as play reads them (`structure.ts`, `scoreMeasures`): a jump
 * `<sound>` at its start in any part moves the jump words at that start in
 * every part, and a backward repeat closing the measure before in any part
 * keeps the D.C. or D.S. of them all where it is.
 */
export function moveLeadJumps(parts: ReadMeasure[][]): void {
	const seen: Seen = {
		closes: new Set(),
		inEnding: new Set(),
		segno: new Set(),
		all: new Set(),
		after: new Set(),
	};
	for (const part of parts) see(part, seen);
	// Each part's own measures, so the work is the file's measures, never measures times parts.
	for (const part of parts)
		for (let i = 1; i < part.length; i++) {
			const moving = movingAt(i, seen);
			if (moving) moveInto(part, i, moving);
		}
}

/** Moves measure `i`'s lead jumps, and the jump words at its start, to the end of measure `i - 1`. */
function moveInto(part: ReadMeasure[], i: number, moving: Moving): void {
	const m = part[i];
	const before = part[i - 1];
	if (!m || !before) return;
	const stays: Mark[] = [];
	for (const mark of m.marks) {
		const pieces = mark.lead ? split(mark, moving) : STAYS(mark);
		if (pieces.moves) before.marks.push({ ...pieces.moves, at: before.length, lead: false });
		if (pieces.stays) stays.push(pieces.stays);
	}
	m.marks = stays;
}
