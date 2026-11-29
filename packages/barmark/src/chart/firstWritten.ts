import type { Line } from "./types.js";

type BarLine = Extract<Line, { kind: "bars" | "invalid" }>;

const isBarLine = (l: Line): l is BarLine => l.kind === "bars" || l.kind === "invalid";

/** Whether a line writes a bar: a bar or `%` cell, or for an excluded line a bar its pipes write. */
const writesBar = (l: BarLine) =>
	l.kind === "invalid"
		? l.written > 0
		: l.cells.some((c) => c.kind === "slots" || c.kind === "simile");

/**
 * The lines with each bar line's `firstWritten` (grammar 2.4, A.7), from the
 * numbering the parse's bars were played with: `firsts`, `expand`'s first
 * number of each line it read (counting from 1, by line number), one
 * lower when the chart opens with a pickup. A system's lines take the
 * number of the one line of it that stream read, found among `written`
 * (the chart's lines as written); a line that writes no bar takes none.
 */
export function withFirstWritten(
	lines: Line[],
	written: Line[],
	firsts: Map<number, number>,
	pickup: boolean,
): Line[] {
	const bySystem = new Map<number, number>();
	for (const l of written) {
		if (!isBarLine(l) || l.system === undefined) continue;
		const first = firsts.get(l.line);
		if (first !== undefined) bySystem.set(l.system, first);
	}
	const shift = pickup ? 1 : 0;
	return lines.map((l) => {
		if (!isBarLine(l) || !writesBar(l)) return l;
		const first = l.system === undefined ? firsts.get(l.line) : bySystem.get(l.system);
		return first === undefined ? l : { ...l, firstWritten: first - shift };
	});
}
