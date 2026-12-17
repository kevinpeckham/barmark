/**
 * Chord labels over chord frames as intervals, for `beatChords`: what the
 * app's per-frame array held, settled from the runs without a cell per
 * frame, and each beat's vote counted from the pieces it covers. Every
 * frame number here is the app's; only the bookkeeping is new.
 */

/** A label on the whole frames `from` up to `to`. */
export type Piece = { from: number; to: number; label: string };

/**
 * The first whole number the app's loop `for (f = from; f < end; f++)`
 * reaches, or null when none: a fractional `from` stays fractional while
 * `f + 1` is exact, and turns whole only where a step rounds (a fraction
 * under half a unit in the last place, at 0 or where `f` reaches the next
 * power of two). The loop's own values, found in at most about 55 steps.
 */
export function firstWhole(from: number, end: number): number | null {
	let f = from;
	while (f < end) {
		if (Number.isInteger(f)) return f;
		if (f <= -1)
			f += Math.floor(-f); // exact: lands in (−1, 0), as the loop's steps would
		else if (f < 1) f += 1;
		else f = stepPastBinade(f);
	}
	return null;
}

/** `f` (≥ 1, fractional) stepped by ones to its last value under the next power of two, exactly, then once more (the step that may round). */
function stepPastBinade(f: number): number {
	let p = 2 ** Math.floor(Math.log2(f));
	while (p > f) p /= 2;
	while (p * 2 <= f) p *= 2;
	// p ≤ f < 2p: within the binade a step of one is exact, so this many steps are one sum.
	return f + Math.floor(2 * p - f) + 1;
}

/** Index of `x` in the sorted, distinct `xs`. */
function indexOf(xs: number[], x: number): number {
	let [lo, hi] = [0, xs.length - 1];
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if ((xs[mid] as number) < x) lo = mid + 1;
		else hi = mid;
	}
	return lo;
}

/** The next cell at or after `i` with no owner yet (a disjoint-set walk, compressed as it goes). */
function nextFree(next: Int32Array, i: number): number {
	let root = i;
	while (next[root] !== root) root = next[root] as number;
	for (let k = i; next[k] !== root; ) {
		const after = next[k] as number;
		next[k] = root;
		k = after;
	}
	return root;
}

/**
 * The labels the frames end with when `writes` are written in order, each
 * on its whole frames `from` up to `to` (`from` < `to`), a later write
 * overwriting an earlier one: disjoint pieces in frame order, a frame no
 * write reached in none. The writes are settled last first, each claiming
 * only the cells between its distinct ends no later write claimed.
 */
export function settle(writes: Piece[]): Piece[] {
	const xs = [...new Set(writes.flatMap((w) => [w.from, w.to]))].sort((a, b) => a - b);
	const owner = new Array<string | undefined>(Math.max(0, xs.length - 1));
	const next = Int32Array.from({ length: xs.length }, (_, i) => i);
	for (let w = writes.length - 1; w >= 0; w--) {
		const { from, to, label } = writes[w] as Piece;
		const end = indexOf(xs, to);
		for (let i = nextFree(next, indexOf(xs, from)); i < end; i = nextFree(next, i + 1)) {
			owner[i] = label;
			next[i] = i + 1;
		}
	}
	const pieces: Piece[] = [];
	for (let i = 0; i < owner.length; i++) {
		const label = owner[i];
		if (label === undefined) continue;
		const last = pieces[pieces.length - 1];
		if (last && last.to === xs[i] && last.label === label) last.to = xs[i + 1] as number;
		else pieces.push({ from: xs[i] as number, to: xs[i + 1] as number, label });
	}
	return pieces;
}

/** The first piece that ends after `frame`. */
function firstAfter(pieces: Piece[], frame: number): number {
	let [lo, hi] = [0, pieces.length];
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if ((pieces[mid] as Piece).to > frame) hi = mid;
		else lo = mid + 1;
	}
	return lo;
}

/** Each label's count of the whole frames `lo` up to `end`, in the order of its first frame; a frame in no piece counts as `undefined` (the app's array held nothing there). */
function countsOver(pieces: Piece[], lo: number, end: number): Map<string | undefined, number> {
	const counts = new Map<string | undefined, number>();
	const add = (label: string | undefined, n: number) =>
		counts.set(label, (counts.get(label) ?? 0) + n);
	let at = lo;
	for (let i = firstAfter(pieces, lo); at < end; i++) {
		const p = pieces[i];
		if (p === undefined || p.from >= end) {
			add(undefined, end - at);
			break;
		}
		if (p.from > at) add(undefined, p.from - at);
		const to = Math.min(p.to, end);
		add(p.label, to - Math.max(p.from, at));
		at = to;
	}
	return counts;
}

/**
 * The label most of the frames `lo..hi` carry and its share of them, the
 * app's `vote`: the frames are the whole numbers from `lo` (whole, from
 * `Math.round`) while under `hi`; a tie goes to the label whose first frame
 * comes first; no frames: "N.C." at 0. A span with no end (a beat at
 * −∞ frames, where the app's loop never ends) is the share of its
 * endless label, 1.
 */
export function voteOver(
	pieces: Piece[],
	lo: number,
	hi: number,
): { chord: string; confidence: number } {
	if (!(hi > lo)) return { chord: "N.C.", confidence: 0 };
	let chord: string | undefined = "N.C.";
	let votes = 0;
	for (const [label, n] of countsOver(pieces, lo, Math.ceil(hi))) {
		if (n > votes) {
			chord = label;
			votes = n;
		}
	}
	const span = hi - lo;
	return { chord: chord as string, confidence: votes === span ? 1 : votes / span };
}
