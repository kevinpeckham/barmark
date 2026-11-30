import type { Line, SectionOccurrence } from "./types.js";

/**
 * The lines with each section heading's `pageShift` (grammar A.7): what
 * numbers the bars drawn under it on the page, every drawn bar once from
 * the top. A replay heading a pass plays stands for its section written
 * again in its place: its shift numbers the redrawn bars on from the
 * count, and every heading after it counts them. `spans` is the parser's
 * own numbering: by each heading's line, how many bars were written
 * before its section, and before the next heading.
 */
export function withPageShift(
	lines: Line[],
	played: { sections: SectionOccurrence[]; spans: Map<number, number[]> },
): Line[] {
	const replays = playedReplays(played.sections);
	const span = (line: number) => {
		const [from = 0, to = from] = played.spans.get(line) ?? [];
		return { from, bars: to - from };
	};
	let added = 0;
	return lines.map((l) => {
		if (l.kind !== "section") return l;
		const of = replays.get(l.line);
		const own = span(l.line);
		const replayed = of === undefined ? null : span(of);
		const shift = added + (replayed ? own.from - replayed.from : 0);
		added += replayed?.bars ?? 0;
		return (replayed ?? own).bars && shift ? { ...l, pageShift: shift } : l;
	});
}

/**
 * The heading lines a pass plays as a replay, each with the heading of the
 * section it replays: a heading's first occurrence decides, as a host that
 * draws the chart finds it. A written section the return of a jump plays
 * again is no replay where it is written.
 */
function playedReplays(sections: SectionOccurrence[]): Map<number, number> {
	const first = new Map<number, number | null>();
	for (const s of sections) if (!first.has(s.line)) first.set(s.line, s.replayOf);
	const out = new Map<number, number>();
	for (const [line, of] of first) if (of !== null && of !== line) out.set(line, of);
	return out;
}
