/**
 * A jump or To Coda written at the very start of a measure, before any
 * note, rest, harmony or forward in it, as Dorico writes one: it means
 * "jump here, before this measure plays", so it acts at the end of the
 * measure before, where MuseScore and barmark's own export write it. Each
 * such mark moves there, and play (`order.ts`) and the chart's cells
 * (`marks.ts`) read it as written at that measure's end. A `<sound>` that
 * also says something else (a tempo, a sign) is split: its jump moves,
 * the rest stays. The first measure has no measure before, and a measure
 * ending in a backward repeat is passed through more than once, so a mark
 * after either stays where it is.
 */
import { directionOf, tidy } from "./marks.js";
import type { Mark, ReadMeasure } from "./read.js";

/** The `<sound>` attributes that jump, or end play. */
const JUMP_SOUNDS = ["dacapo", "dalsegno", "tocoda", "fine"];
/** The direction cells words name that act where play leaves a bar (grammar 5.2). */
const JUMP_CELLS = new Set(["jump", "to coda", "fine"]);

const pick = (attrs: Record<string, string>, keep: (name: string) => boolean) =>
	Object.fromEntries(Object.entries(attrs).filter(([name]) => keep(name)));

/** A lead mark's jump, to move, and what stays: either may be null. */
function split(mark: Mark): { moves: Mark | null; stays: Mark | null } {
	if (mark.kind === "words") {
		const d = mark.placement === "below" ? null : directionOf(tidy(mark.text));
		return d && JUMP_CELLS.has(d.kind)
			? { moves: mark, stays: null }
			: { moves: null, stays: mark };
	}
	if (mark.kind !== "sound") return { moves: null, stays: mark };
	const jump = pick(mark.node.attrs, (a) => JUMP_SOUNDS.includes(a));
	if (Object.keys(jump).length === 0) return { moves: null, stays: mark };
	const rest = pick(mark.node.attrs, (a) => !JUMP_SOUNDS.includes(a));
	const moves = { ...mark, node: { ...mark.node, attrs: jump, children: [] } };
	const keeps = Object.keys(rest).length > 0 || mark.node.children.length > 0;
	return { moves, stays: keeps ? { ...mark, node: { ...mark.node, attrs: rest } } : null };
}

/** Moves each measure's lead jumps to the end of the measure before, in place. */
export function moveLeadJumps(measures: ReadMeasure[]): void {
	for (let i = 1; i < measures.length; i++) {
		const m = measures[i] as ReadMeasure;
		const before = measures[i - 1] as ReadMeasure;
		if (before.repeatEnd || !m.marks.some((k) => k.lead)) continue;
		const stays: Mark[] = [];
		for (const mark of m.marks) {
			const parts = mark.lead ? split(mark) : { moves: null, stays: mark };
			if (parts.moves) before.marks.push({ ...parts.moves, at: before.length, lead: false });
			if (parts.stays) stays.push(parts.stays);
		}
		m.marks = stays;
	}
}
