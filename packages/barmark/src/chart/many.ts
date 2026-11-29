/**
 * Arrays as long as the input, used whole without spreading them into a
 * call: a spread passes one argument per element, and an engine takes only
 * so many (V8 about 100,000, Bun more), so `xs.push(...ys)` and
 * `Math.max(...ys)` throw a `RangeError` on a large enough chart.
 */

/** Append `items` to `to` in order, as `to.push(...items)` would. */
export function append<T>(to: T[], items: readonly T[]): void {
	for (const x of items) to.push(x);
}

/** The largest of `from` and `xs`, as `Math.max(from, ...xs)` would be; -Infinity for none. */
export function largest(xs: Iterable<number>, from = Number.NEGATIVE_INFINITY): number {
	let most = from;
	for (const x of xs) most = Math.max(most, x);
	return most;
}
