/**
 * `scoreCost` on bars that share their arrays: a `%` bar, a repeat's
 * second pass and a replay play their written bar's own slots, words and
 * lyric lines, and a part's or a line's too. What each costs depends only
 * on what is in it, so it is read once however often it plays: one bar of
 * 30,000 chords then 10,000 `%` (100 KB) took 7 to 18 s, and a bar under
 * a lyric row of 20,000 syllables, repeated 5,000 times, about 10 s.
 */
import { describe, expect, test } from "bun:test";
import { type ChartParse, type PlayedBar, parseChart } from "barmark";
import { costUpTo, scoreCost } from "../src/engrave.js";

const percents = (n: number) => Array.from({ length: n }, () => "%").join(" | ");

type Arrays = { slots: unknown[]; words?: unknown[]; lines?: Arrays[] };

/**
 * How many items of the parse's slots, words and syllables arrays `cost`
 * reads, and how many items those arrays hold: each array is read through
 * one counting proxy, however many bars share it.
 */
function reads(parse: ChartParse, cost: (p: ChartParse) => number = scoreCost) {
	const count = { n: 0 };
	const proxies = new Map<unknown[], unknown[]>();
	const counted = <T>(list: T[]): T[] => {
		let proxy = proxies.get(list);
		if (!proxy) {
			proxy = new Proxy(list, {
				get(target, key, receiver) {
					if (typeof key === "string" && /^\d+$/.test(key)) count.n++;
					return Reflect.get(target, key, receiver);
				},
			});
			proxies.set(list, proxy);
		}
		return proxy as T[];
	};
	const written = <T extends Arrays>(w: T): T => ({
		...w,
		slots: counted(w.slots),
		...(w.words ? { words: counted(w.words) } : {}),
		...(w.lines ? { lines: w.lines.map(written) } : {}),
	});
	const bars: PlayedBar[] = parse.bars.map((b) => ({
		...written(b),
		...(b.parts ? { parts: b.parts.map((p) => (p === null ? null : written(p))) } : {}),
		...(b.lyrics
			? { lyrics: b.lyrics.map((l) => ({ ...l, syllables: counted(l.syllables) })) }
			: {}),
	}));
	const value = cost({ ...parse, bars });
	const items = [...proxies.keys()].reduce((n, list) => n + list.length, 0);
	return { count: count.n, value, items };
}

/** A chart read once, failing the test if it did not read cleanly. */
const parsed = (text: string) => {
	const parse = parseChart(text);
	const errors = parse.diagnostics.filter((d) => d.severity === "error");
	if (errors.length) throw new Error(errors.map((d) => d.message).join("; "));
	return parse;
};

describe("scoreCost on bars that share their arrays", () => {
	test("reads a shared slots array once, not once a bar", () => {
		const parse = parsed(`| C D E F G A B C |\n| ${percents(999)} |\n`);
		const r = reads(parse);
		expect(r.value).toBe(scoreCost(parse));
		// The written bar's 8 and the `%` bars' shared 8: not 999 times 8.
		expect(r.items).toBe(16);
		expect(r.count).toBe(16);
	});

	test("a part's and a line's slots too", () => {
		const parse = parsed(
			[
				"part: Gtr = Guitar",
				"part: Pno = Piano",
				"Gtr |: C D E F :| x500",
				"Pno.RH |: {C4} {D4} {E4} {F4} :| x500",
				"Pno.LH |: {C3} {D3} {E3} {F3} :| x500",
			].join("\n"),
		);
		expect(parse.bars).toHaveLength(500);
		expect(parse.bars[0]?.parts?.[1]?.lines).toHaveLength(2);
		const r = reads(parse);
		expect(r.value).toBe(scoreCost(parse));
		// The guitar's 4 and the piano's two lines' 4 each.
		expect(r.items).toBe(12);
		expect(r.count).toBe(12);
	});

	test("a bar's words and a lyric line's syllables too", () => {
		const parse = parsed(`|: "a" C "b" D :| x500\nlyrics: | la la |\n`);
		expect(parse.bars[0]?.words).toHaveLength(2);
		const r = reads(parse);
		expect(r.value).toBe(scoreCost(parse));
		// Two slots, two words, two syllables.
		expect(r.items).toBe(6);
		expect(r.count).toBe(6);
	});

	test("costUpTo reads no more than scoreCost", () => {
		const parse = parsed(`| C D E F G A B C |\n| ${percents(999)} |\n`);
		const half = scoreCost(parse) / 2;
		const r = reads(parse, (p) => costUpTo(p, half));
		expect(r.value).toBe(costUpTo(parse, half));
		expect(r.count).toBe(16);
	});
});
