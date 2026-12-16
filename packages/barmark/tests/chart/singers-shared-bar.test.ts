/**
 * Many singers playing one long bar keep nothing for each singer that
 * grows with the bar. Each voice remembers what a bar's slots give its
 * words (`carriedBy`), and the voices of a parse all live until the last
 * stream has played: when each kept its own reading, 1,000 singers over
 * one tutti bar of 8,000 chords (65 KB) held eight million records, 744 MB
 * where 124 MB had done. A bar with no note and no syllable now keeps
 * nothing, the voices of one parse share what a bar's slots give, and
 * what is kept of a bar is its slots in one array, with no record each.
 *
 * The count is the heap's live objects after a collection, with every
 * voice and every stream's play still held, as `parseChart` holds them
 * until its streams are zipped.
 */

import { heapStats } from "bun:jsc";
import { expect, test } from "bun:test";
import { readDocument } from "../../src/chart/document.js";
import { expand } from "../../src/chart/expand.js";
import { parseChart } from "../../src/chart/parse.js";
import { projectPart } from "../../src/chart/parts.js";
import { singersIn, voicesOf } from "../../src/chart/verses.js";

const SINGERS = 20;
const label = (k: number) => `S${k}`;

/** `SINGERS` voice parts, each with a sung note of its own, then the tutti `bars`. */
const chart = (bars: string) =>
	[
		...Array.from({ length: SINGERS }, (_, k) => `part: ${label(k)} = V, instrument: voice`),
		...Array.from({ length: SINGERS }, (_, k) => `${label(k)} | {C4}:la |`),
		bars,
		"",
	].join("\n");

const live = () => {
	Bun.gc(true);
	return heapStats().objectCount;
};

/** The objects every singer's play of the chart leaves held, the document aside. */
function kept(text: string): number {
	const doc = readDocument(text);
	const who = singersIn(doc.lines, doc.parts);
	const before = live();
	const voices = voicesOf(who);
	const played = voices.map((v) => {
		const part = v.singer?.label ?? "";
		return expand(projectPart(doc.lines, doc.parts, part), part, voices.length, true, v.sing);
	});
	const after = live();
	expect(played).toHaveLength(SINGERS);
	expect(played.every((p) => p.events.length > 0)).toBe(true);
	return after - before;
}

/** What `slots` more slots in the tutti bar add to what is kept. */
const grown = (bar: (slots: number) => string, slots: number) =>
	kept(chart(bar(slots))) - kept(chart(bar(1)));

const N = 2_000;
const row = (slot: string, n: number) => Array(n).fill(slot).join(" ");

test("the charts parse cleanly, every singer playing the tutti bars", () => {
	for (const bars of [`| ${row("C", 64)} | % |`, `| ${row("{C4}", 64)} |`]) {
		const parse = parseChart(chart(bars));
		expect(parse.diagnostics).toEqual([]);
		expect(parse.parts).toHaveLength(SINGERS);
	}
});

test("a tutti bar of chords keeps nothing for each singer", () => {
	// Twenty singers each keeping the bar's 2,000 shares kept 40,000 records.
	expect(grown((n) => `| ${row("C", n)} |`, N)).toBeLessThan(N / 2);
});

test("nor does a % after it, which each singer plays from a copy of its own", () => {
	// A copy is one array to each singer; the 40,000 records were kept for the % bars too.
	expect(grown((n) => `| ${row("C", n)} | % |`, N)).toBeLessThan(N / 2);
});

test("a tutti bar of notes is read once for all its singers", () => {
	// Its notes' shares are kept, once: 2,000 records and not 40,000.
	expect(grown((n) => `| ${row("{C4}", n)} |`, N)).toBeLessThan(3 * N);
});

test("and a % after it keeps no record for each of its slots", () => {
	// Each singer's copy is read for itself: an array of its slots, where 2,000 records were kept.
	expect(grown((n) => `| ${row("{C4}", n)} | % |`, N)).toBeLessThan(3 * N);
});
