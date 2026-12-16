/**
 * A bar replayed in many meters reads its slots once, not once per meter:
 * its pushes need only the share of its slot each pushed slot's neighbour
 * and its last slot take, and its words (the syllables on its notes, where
 * a melody's notes start) only each simple slot's share of its slot, read
 * once; a meter then times them in one plain pass. One bar of 48,500
 * chords replayed in 128 meters (99 KB) took 3 to 4.5 s, all of it timing
 * the bar's slots twice in each meter.
 *
 * The count sees every read of the bar's slots, by any method: the bar
 * line's slots are wrapped in a proxy before play. What is left in each
 * meter (the pass over the shares, and the pushes) it does not see.
 */
import { describe, expect, test } from "bun:test";
import { readDocument } from "../../src/chart/document.js";
import { expand } from "../../src/chart/expand.js";
import { parseChart } from "../../src/chart/parse.js";
import type { Line, Slot } from "../../src/chart/types.js";
import { singersIn, together, voicesOf } from "../../src/chart/verses.js";

const VOICE = "part: V = Voice, instrument: voice";

/** The `i`th of `count` different legal meters: 1/4 to 32/4, then 1/8 on. */
const meter = (i: number) => `${(i % 32) + 1}/${i < 32 ? 4 : 8}`;
const replays = (count: number) =>
	Array.from({ length: count }, (_, i) => `time: ${meter(i)}\n## A`);

/** A section of one bar, `bar` then `n` slots `slot`, and `rows` under it, replayed in `meters` meters. */
const chart = (
	bar: string,
	n: number,
	meters: number,
	{ head = [], slot = "C", rows = [] }: { head?: string[]; slot?: string; rows?: string[] } = {},
) =>
	[...head, "## A", `${bar}${Array(n).fill(slot).join(" ")} |`, ...rows, ...replays(meters)].join(
		"\n",
	);

/** How many of the long bar's slots the whole chart's play reads, as `parseChart` plays it. */
function reads(text: string): number {
	const doc = readDocument(text);
	const count = { n: 0 };
	const counted = (slots: Slot[]) =>
		new Proxy(slots, {
			get(target, key, receiver) {
				if (typeof key === "string" && /^\d+$/.test(key)) count.n++;
				return Reflect.get(target, key, receiver);
			},
		});
	const lines = doc.lines.map((l): Line => {
		if (l.kind !== "bars") return l;
		const cells = l.cells.map((c) =>
			c.kind === "slots" && c.slots.length > 100 ? { ...c, slots: counted(c.slots) } : c,
		);
		return { ...l, cells };
	});
	const who = singersIn(lines, doc.parts);
	const voices = voicesOf(who);
	const played = expand(lines, undefined, 1, true, together(voices.map((v) => v.sing)));
	for (const v of voices) v.finish(played.stopped);
	return count.n;
}

const SHAPES: [string, (meters: number) => string][] = [
	// Pushes: the bar's pushes and its last slot's length, in each meter.
	["chords with pushes", (m) => chart("| C <C ", 1998, m)],
	// Words on notes: none carries a syllable, but the shares are found to see so.
	["chords", (m) => chart("| ", 2000, m)],
	// A voice's onsets, found in each meter.
	["a voice's chords", (m) => chart("V | ", 2000, m, { head: [VOICE] })],
	// The same under a row, which reads them.
	[
		"a voice's notes under a row",
		(m) => chart("V | ", 2000, m, { head: [VOICE], slot: "{C4}", rows: ["lyrics: | a |"] }),
	],
	// The syllables on its notes, placed in each meter.
	[
		"a voice's notes with syllables",
		(m) => chart("V | ", 2000, m, { head: [VOICE], slot: "{C4}:la" }),
	],
];

describe("a bar replayed in many meters reads its slots once", () => {
	for (const [shape, text] of SHAPES)
		test(shape, () => {
			const [one, many] = [text(1), text(64)];
			const parsed = parseChart(many);
			expect(parsed.bars).toHaveLength(65);
			// Play never stops; the pushes' slots are short in every meter.
			expect([...new Set(parsed.diagnostics.map((d) => d.message))]).toEqual(
				shape.includes("pushes") ? ["an eighth push is longer than the slot before it"] : [],
			);
			// Sixty-four times the meters: the slots read again in each meter read 64 times as many.
			expect(reads(many)).toBeLessThan(reads(one) * 2);
		});
});
