/**
 * A sung verse is placed again for every meter and hold state its bar is
 * played in, and the parse keeps every placing: each syllable's onset is a
 * different number in each meter. Plays that place it the same way (a
 * repeat, a replay in the same meter) share one placing. Expansion stops
 * once the placings would hold more than `MAX_PLACED_SYLLABLES`, shared
 * between parts as the bar cap is: one bar of a 100,000-syllable verse
 * replayed in 128 meters (202 KB) took 2.4 s and 1.3 GB, and kept 12.9
 * million syllables.
 */
import { expect, test } from "bun:test";
import { MAX_PLACED_SYLLABLES } from "../../src/chart/expand.js";
import { extractPart, parseChart } from "../../src/chart/parse.js";
import type { ChartParse } from "../../src/chart/types.js";
import { PLACED } from "../../src/chart/verses.js";

const VOICE = "part: V = Voice, instrument: voice";

/** The `i`th of 128 different legal meters: 1/4 to 32/4, 1/8 to 32/8, and so on. */
const meter = (i: number) => `${(i % 32) + 1}/${[4, 8, 2, 16][Math.floor(i / 32) % 4]}`;
const syllables = (n: number) => Array(n).fill("a").join("_");

/** One bar singing a verse of `n` syllables, its section replayed in `meters` meters (`same`: all in 4/4). */
const sung = (n: number, meters: number, { voice = false, same = false } = {}) =>
	[
		...(voice ? [VOICE] : []),
		"## A",
		voice ? "V | {C4} |" : "| C |",
		`lyrics: | ${syllables(n)} |`,
		...Array.from({ length: meters }, (_, i) => `time: ${same ? "4/4" : meter(i)}\n## A`),
	].join("\n");

/** The syllables the parse holds, each placing once however many bars share it; and all the bars sing. */
function held(p: ChartParse): { placed: number; sung: number } {
	const placings = new Set<unknown[]>();
	let sung = 0;
	for (const b of p.bars)
		for (const l of b.lyrics ?? []) {
			placings.add(l.syllables);
			sung += l.syllables.length;
		}
	let placed = 0;
	for (const s of placings) placed += s.length;
	return { placed, sung };
}

/** A chart parsed, and how many syllables its parse placed, kept in it or not: never more than the budget. */
function parsed(text: string): { p: ChartParse; made: number } {
	const before = PLACED.syllables;
	const p = parseChart(text);
	return { p, made: PLACED.syllables - before };
}

const errors = (p: ChartParse) =>
	p.diagnostics.filter((d) => d.severity === "error").map((d) => `${d.line} ${d.message}`);

test("the budget is a million syllables", () => {
	expect(MAX_PLACED_SYLLABLES).toBe(1_000_000);
});

test("a verse placed in more meters than the budget holds stops play, before the placing past it", () => {
	// 129 plays in 128 meters (4/4 first, and again as the fourth replay, which shares its placing):
	// 8,000 syllables in each would place 1,024,000. The 126th bar fills the budget; the next is past it.
	const { p, made } = parsed(sung(8_000, 128));
	expect(errors(p)).toEqual([
		"2 expansion stopped after 126 bars: its sung words place too many syllables (1,000,000)",
	]);
	expect(p.bars).toHaveLength(126);
	expect(held(p).placed).toBe(MAX_PLACED_SYLLABLES);
	// Nothing past the budget was made: the bar it refused placed nothing.
	expect(made).toBe(MAX_PLACED_SYLLABLES);
});

test("a voice's verse counts alike", () => {
	expect(errors(parseChart(sung(8_000, 128, { voice: true })))).toEqual([
		"3 expansion stopped after 126 bars: its sung words place too many syllables (1,000,000)",
	]);
});

test("under the budget nothing stops", () => {
	const p = parseChart(sung(7_000, 128));
	expect(errors(p)).toEqual([]);
	expect(p.bars).toHaveLength(129);
	expect(held(p).placed).toBe(128 * 7_000);
});

test("replays in one meter share the verse's one placing, and cost nothing", () => {
	const p = parseChart(sung(8_000, 500, { same: true }));
	expect(errors(p)).toEqual([]);
	expect(held(p)).toEqual({ placed: 8_000, sung: 501 * 8_000 });
	expect(p.bars[1]?.lyrics?.[0]?.syllables).toBe(p.bars[2]?.lyrics?.[0]?.syllables as never);
});

test("a repeat in one meter shares its placing too", () => {
	const p = parseChart(`|: C :| x200\nlyrics: | ${syllables(8_000)} |\n`);
	expect(errors(p)).toEqual([]);
	expect(held(p)).toEqual({ placed: 8_000, sung: 200 * 8_000 });
});

test("parts share the budget: each of two streams places at most half", () => {
	const text = [
		"part: V = Voice, instrument: voice",
		"part: G = Guitar",
		"## A",
		"V | {C4} |",
		"G | C |",
		`lyrics: | ${syllables(4_000)} |`,
		...Array.from({ length: 128 }, (_, i) => `time: ${meter(i)}\n## A`),
	].join("\n");
	// 4,000 syllables in 128 meters would place 512,000; each stream places at most 500,000.
	expect(errors(parseChart(text))).toEqual([
		"4 expansion stopped after 126 bars: its sung words place too many syllables (500,000)",
	]);
	// The voice alone is a chart of one part, with the whole budget.
	expect(errors(extractPart(text, "V") as ChartParse)).toEqual([]);
});

test("the syllables on a bar's notes count as they are placed in each meter", () => {
	const text = [
		"## A",
		`| ${Array(8_000).fill("{C4}:a").join(" ")} |`,
		...Array.from({ length: 128 }, (_, i) => `time: ${meter(i)}\n## A`),
	].join("\n");
	const p = parseChart(text);
	expect(errors(p)).toEqual([
		"2 expansion stopped after 126 bars: its sung words place too many syllables (1,000,000)",
	]);
	expect(held(p).placed).toBe(MAX_PLACED_SYLLABLES);
});

test("a row opening with / is placed again for each thing it can begin holding", () => {
	// Section A's verse holds on from what was sung before it: a syllable (A's own), or nothing after C's breath.
	const text = [
		"## A",
		"| C |",
		`lyrics: | / ${syllables(3_999)} |`,
		"## C",
		"| C |",
		"lyrics: | -- |",
		...Array.from(
			{ length: 128 },
			(_, i) => `time: ${meter(i)}\n## A\n## C\ntime: ${meter(i)}\n## A`,
		),
	].join("\n");
	// Two placings of 4,000 in each of 128 meters would be 1,024,000 (386 bars); play stops at the budget.
	const p = parseChart(text);
	expect(errors(p)).toEqual([
		"2 expansion stopped after 376 bars: its sung words place too many syllables (1,000,000)",
	]);
	expect(held(p).placed).toBeLessThanOrEqual(MAX_PLACED_SYLLABLES);
});

/** A bar of `n` notes each carrying a syllable, then in each of 128 meters a replay with its own row (which the notes do not sing under), and `then`. */
const replayedRows = (n: number, then: string[]) =>
	[
		"## A",
		`| ${Array(n).fill("{C4}:a").join(" ")} |`,
		"## Z",
		"| C |",
		...Array.from({ length: 128 }, (_, i) =>
			[`time: ${meter(i)}`, "## A", "lyrics: | x |", ...then].join("\n"),
		),
	].join("\n");

test("notes placed in a meter where they do not sing are charged, and a later play that sings them is not free", () => {
	// Each replay with a row places the notes' syllables (kept for any play in that meter); the bare replay sings them.
	const { p, made } = parsed(replayedRows(8_000, ["## A"]));
	expect(errors(p)).toEqual([
		"2 expansion stopped after 250 bars: its sung words place too many syllables (1,000,000)",
	]);
	expect(made).toBeLessThanOrEqual(MAX_PLACED_SYLLABLES);
	expect(held(p).placed).toBeLessThanOrEqual(MAX_PLACED_SYLLABLES);
});

test("notes placed and never sung are charged too", () => {
	const { p, made } = parsed(replayedRows(8_000, []));
	// The parse keeps only the notes' first play, in 4/4, and each replay's one-syllable row.
	expect(held(p).placed).toBe(8_000 + p.bars.length - 2);
	expect(errors(p)).toEqual([
		"2 expansion stopped after 126 bars: its sung words place too many syllables (1,000,000)",
	]);
	expect(made).toBeLessThanOrEqual(MAX_PLACED_SYLLABLES);
});
