/** A drawn box, as `getBoundingClientRect` gives it: its edges, in px. */
export type Box = { left: number; top: number; right: number };

/**
 * For Down (`down`) or Up from the bar at `from`: the bar on the next visual
 * line that way whose horizontal centre is nearest its own, the first in
 * order on a tie; -1 when no line is there. A line is the bars whose tops
 * are within a pixel of each other (a row's bars share their top whatever
 * their heights; the pixel allows for subpixel layout, which can leave one
 * a fraction off), and the next is the one whose top is nearest past
 * `from`'s by more than a pixel. Boxes, not order, decide: a wrapped row's later line
 * and a system's next part both come later in the markup.
 */
export function lineNeighbour(boxes: readonly Box[], from: number, down: boolean): number {
	const at = boxes[from];
	// How far past `from`'s top a bar's is, the way the key goes.
	const past = (b: Box) => (at ? (down ? b.top - at.top : at.top - b.top) : 0);
	let line = Number.POSITIVE_INFINITY;
	for (const b of boxes) if (past(b) > 1) line = Math.min(line, past(b));
	let best = -1;
	let gap = Number.POSITIVE_INFINITY;
	boxes.forEach((b, i) => {
		const off = at ? Math.abs(b.left + b.right - at.left - at.right) : gap;
		if (past(b) > 1 && past(b) < line + 1 && off < gap) {
			best = i;
			gap = off;
		}
	});
	return best;
}
