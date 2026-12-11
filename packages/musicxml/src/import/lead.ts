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
 * measure stays, having no measure before.
 *
 * After a measure ending in a backward repeat in any part, which is passed
 * through more than once, a D.C. or D.S. stays on its own measure (moved
 * there it would be taken on the repeat's first pass) and is marked
 * `enter`: play takes it on entering that measure, once the repeat has
 * played, and the chart writes it there (`structure.ts`). A To Coda or
 * Fine does move onto the repeat's last measure: it does nothing until the
 * jump, and after the jump the repeat plays once (`order.ts`). Unless that
 * measure is in an ending (after the jump only the last ending is played,
 * and a mark moved into an earlier one would never be reached): then it
 * stays and enters too. And unless the mark's own measure carries the
 * segno: the return from a D.S. arrives at the sign, not through the bar
 * line before it, so the mark stays as written, acting at its measure's
 * end, a bar late. A `<sound>` or direction whose `<offset>` is not 0 is
 * not at the start.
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
/** Only the jump itself. */
const THE_JUMP: Moving = { sounds: ["dacapo", "dalsegno"], cells: new Set(["jump"]) };

const pick = (attrs: Record<string, string>, keep: (name: string) => boolean) =>
	Object.fromEntries(Object.entries(attrs).filter(([name]) => keep(name)));

type Split = { moves: Mark | null; stays: Mark | null };

const STAYS = (mark: Mark | null): Split => ({ moves: null, stays: mark });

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
	jump: Set<number>;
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
	if (movesSound(m, THE_JUMP)) seen.jump.add(i);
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

/** What becomes of measure `i`'s lead marks: what moves to the end of the measure before, and what enters. */
type Fate = { moves: Moving | null; enters: Moving | null };

const only = (moving: Moving, has: boolean) => (has ? moving : null);

function fateAt(i: number, seen: Seen): Fate {
	if (!seen.closes.has(i - 1)) return { moves: only(ALL, seen.all.has(i)), enters: null };
	const jump = only(THE_JUMP, seen.jump.has(i));
	const after = seen.after.has(i) && !seen.segno.has(i);
	if (!after) return { moves: null, enters: jump };
	if (!seen.inEnding.has(i - 1)) return { moves: AFTER_THE_JUMP, enters: jump };
	return { moves: null, enters: jump ? ALL : AFTER_THE_JUMP };
}

/**
 * Moves each measure's lead jumps to the end of the measure before, or
 * marks them `enter`, in place, in every part. What a measure's jump does
 * is decided across the parts, as play reads them (`structure.ts`,
 * `scoreMeasures`): a jump `<sound>` at its start in any part takes the
 * jump words at that start in every part with it, and a backward repeat
 * closing the measure before in any part keeps the D.C. or D.S. of them
 * all on its own measure.
 */
export function moveLeadJumps(parts: ReadMeasure[][]): void {
	const seen: Seen = {
		closes: new Set(),
		inEnding: new Set(),
		segno: new Set(),
		all: new Set(),
		after: new Set(),
		jump: new Set(),
	};
	for (const part of parts) see(part, seen);
	// Each part's own measures, so the work is the file's measures, never measures times parts.
	for (const part of parts)
		for (let i = 1; i < part.length; i++) {
			const fate = fateAt(i, seen);
			if (fate.moves || fate.enters) settle(part, i, fate);
		}
}

/** A lead mark in pieces: what moves, what enters, what stays as written. */
function pieces(
	mark: Mark,
	fate: Fate,
): { moves: Mark | null; enters: Mark | null; stays: Mark | null } {
	const first = fate.moves ? split(mark, fate.moves) : STAYS(mark);
	const second = first.stays && fate.enters ? split(first.stays, fate.enters) : STAYS(first.stays);
	return { moves: first.moves, enters: second.moves, stays: second.stays };
}

/** Moves measure `i`'s lead jumps, and the jump words at its start, to the end of measure `i - 1`, or marks them `enter` where they are. */
function settle(part: ReadMeasure[], i: number, fate: Fate): void {
	const m = part[i];
	const before = part[i - 1];
	if (!m || !before) return;
	const kept: Mark[] = [];
	for (const mark of m.marks) {
		const p = mark.lead ? pieces(mark, fate) : { moves: null, enters: null, stays: mark };
		if (p.moves) before.marks.push({ ...p.moves, at: before.length, lead: false });
		if (p.enters) kept.push({ ...p.enters, enter: true });
		if (p.stays) kept.push(p.stays);
	}
	m.marks = kept;
}
