/**
 * `pedalStates` on bars that share a slots array: a `%` bar, a repeat's
 * second pass and a replay play their written bar's own array. A row
 * depends only on the slots, whether the bar is tacet and whether the
 * pedal is down coming in, so such bars share one row, read once: one
 * bar of 30,000 chords then 10,000 `%` took 6.5 to 8 s and 3.4 GB building
 * 300 million booleans.
 */
import { describe, expect, test } from "bun:test";
import { parseChart } from "../../src/chart/parse.js";
import { pedalStates } from "../../src/chart/pedal.js";
import type { PlayedBar, Slot } from "../../src/chart/types.js";

/** The walk as it was: each bar's every slot read, one row each. */
function reference(bars: PlayedBar[]): boolean[][] {
	let down = false;
	return bars.map((bar) => {
		if (bar.tacet) down = false;
		return bar.slots.map((slot) => {
			for (const m of slot.kind === "group" ? slot.members : [slot]) {
				const pedal = m.kind === "chord" ? m.pedal : undefined;
				if (pedal) down = pedal === "press";
				else if (m.kind === "silence") down = false;
			}
			return down && !bar.tacet;
		});
	});
}

/** The bars, every bar sharing `shared`'s slots array read through one counting proxy. */
function counted(bars: PlayedBar[], shared: Slot[]) {
	const count = { n: 0 };
	const proxy = new Proxy(shared, {
		get(target, key, receiver) {
			if (typeof key === "string" && /^\d+$/.test(key)) count.n++;
			return Reflect.get(target, key, receiver);
		},
	});
	return { count, bars: bars.map((b) => (b.slots === shared ? { ...b, slots: proxy } : b)) };
}

const percents = (n: number) => Array.from({ length: n }, () => "%").join(" | ");

describe("pedalStates on bars that share their slots", () => {
	test("reads a shared slots array once from each state, not once a bar", () => {
		const parse = parseChart(`| +C D E *F G A B C |\n| ${percents(999)} |\n`);
		// The `%` bars share one array (the written bar has its own).
		const shared = parse.bars[1]?.slots ?? [];
		expect(parse.bars.slice(1).every((b) => b.slots === shared)).toBe(true);
		const { count, bars } = counted(parse.bars, shared);
		const rows = pedalStates(bars);
		expect(rows).toEqual(reference(parse.bars));
		// Every `%` starts with the pedal up (`*` lifted it): one walk of 8 slots, not 999.
		expect(count.n).toBeLessThanOrEqual(2 * 8);
		expect(rows[1]).toBe(rows[2] as boolean[]);
	});

	test("a row is shared only by bars with the same slots and the same state coming in", () => {
		// The pedal is up into bar 1 and down into every `%`: two rows.
		const parse = parseChart(`| C +D |\n| ${percents(5)} |\n`);
		const rows = pedalStates(parse.bars);
		expect(rows).toEqual([
			[false, true],
			[true, true],
			[true, true],
			[true, true],
			[true, true],
			[true, true],
		]);
		expect(rows[0]).not.toBe(rows[1] as boolean[]);
		expect(rows[1]).toBe(rows[5] as boolean[]);
	});

	test("a tacet bar's row is its own, even on slots a playing bar shares", () => {
		// `@barmark/midi` gives every tacet bar one stand-in array; any caller may share one.
		const [bar] = parseChart("| C +D |").bars;
		if (!bar) throw new Error("no bar");
		const bars = [bar, { ...bar, tacet: true as const }, bar, { ...bar, tacet: true as const }];
		const rows = pedalStates(bars);
		expect(rows).toEqual(reference(bars));
		expect(rows).toEqual([
			[false, true],
			[false, false],
			// The tacet bar's `+D` is down at its end, as the walk it replaces read it.
			[true, true],
			[false, false],
		]);
	});

	test("matches the walk it replaces on repeats, replays, groups, tacet bars and parts", () => {
		const shapes = [
			"|: +C D :| x3\n| *E | % | % |",
			"## A\n| +C | D -- |\n## B\n| E |\n## A\n## A\n| *F |",
			"| G_+C D | % | % | *E_F | % |",
			"|: C | +D :|\n| % | -- | % |",
			"part: Pno = Piano\npart: Bs = Bass\n## A\nPno.RH | +C |\nBs | {C2} |\n## B\nBs | {F1} |\n## C\nPno.RH | *G |\nBs | {G1} |\n## B\n## A\n",
			"| +C D | % |\n| D.C. |",
		];
		for (const text of shapes) {
			const parse = parseChart(text);
			expect(pedalStates(parse.bars)).toEqual(reference(parse.bars));
		}
	});
});
