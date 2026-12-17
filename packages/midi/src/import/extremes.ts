/**
 * The largest and smallest of a list, by a loop: spreading an input-sized
 * list into `Math.max` or `Math.min` overflows the stack past a few
 * hundred thousand items (findings 23 and 24's review, 2026-12-12).
 * Empty, they are what `Math.max()` and `Math.min()` are.
 */
export function maxOf(items: Iterable<number>): number {
	let out = Number.NEGATIVE_INFINITY;
	for (const x of items) out = Math.max(out, x);
	return out;
}

export function minOf(items: Iterable<number>): number {
	let out = Number.POSITIVE_INFINITY;
	for (const x of items) out = Math.min(out, x);
	return out;
}
