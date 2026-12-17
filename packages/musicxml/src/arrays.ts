/**
 * Array work without spreading an array into a call's arguments: a spread
 * of an input-sized array overflows the stack (Bun between 600,000 and
 * 700,000 arguments, Node at about 125,000), and the import reported that
 * as an importer bug.
 */

/** Pushes every item of `lists` onto `into`, in order. */
export function pushAll<T>(into: T[], ...lists: readonly (readonly T[])[]): void {
	for (const list of lists) for (const item of list) into.push(item);
}

/** `Math.max(from, ...values)`, by a loop: `-Infinity` for none, `NaN` if any is. */
export function most(values: Iterable<number>, from = Number.NEGATIVE_INFINITY): number {
	let out = from;
	for (const v of values) out = Math.max(out, v);
	return out;
}
