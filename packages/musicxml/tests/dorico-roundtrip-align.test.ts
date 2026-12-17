/** scripts/dorico-roundtrip-align.ts: the played bars of two charts paired before they are compared. */
import { expect, test } from "bun:test";
import { alignBars } from "../../../scripts/dorico-roundtrip-align.js";

const pairs = (a: string, b: string) => alignBars(a.split(" "), b.split(" ")).pairs;

test("the same bars pair one to one", () => {
	expect(pairs("C F G", "C F G")).toEqual([
		[0, 0],
		[1, 1],
		[2, 2],
	]);
});

test("a pass lost is one run of lost bars, the bars after it still paired", () => {
	// |: D G A D :| x3 | G D | came back as a plain repeat.
	expect(pairs("D G A D D G A D D G A D G D", "D G A D D G A D G D")).toEqual([
		[0, 0],
		[1, 1],
		[2, 2],
		[3, 3],
		[4, 4],
		[5, 5],
		[6, 6],
		[7, 7],
		[8, null],
		[9, null],
		[10, null],
		[11, null],
		[12, 8],
		[13, 9],
	]);
});

test("inserted bars are added where they are, not at the end", () => {
	expect(pairs("C F Am Dm G7 C Am Dm F C", "C F Am Dm G7 C F Am Dm G7 F C")).toEqual([
		[0, 0],
		[1, 1],
		[2, 2],
		[3, 3],
		[4, 4],
		[5, 5],
		[null, 6],
		[6, 7],
		[7, 8],
		[null, 9],
		[8, 10],
		[9, 11],
	]);
});

test("as many bars lost as added between two pairs are paired as changed bars", () => {
	expect(pairs("C Am F G", "C Am7 F G")).toEqual([
		[0, 0],
		[1, 1],
		[2, 2],
		[3, 3],
	]);
	expect(pairs("C Am F G", "C Am7 Dm F G")).toEqual([
		[0, 0],
		[1, null],
		[null, 1],
		[null, 2],
		[2, 3],
		[3, 4],
	]);
});

test("a long chart past the bound is paired by index, and says so, quickly", () => {
	const a = Array.from({ length: 10_000 }, (_, i) => `a${i}`);
	const b = Array.from({ length: 10_001 }, (_, i) => `b${i}`);
	const t = performance.now();
	const r = alignBars(a, b);
	expect(performance.now() - t).toBeLessThan(1000);
	expect(r.byIndex).toBe(true);
	expect(r.pairs[0]).toEqual([0, 0]);
	expect(r.pairs.at(-1)).toEqual([null, 10_000]);
	expect(alignBars(["C"], ["D"]).byIndex).toBe(false);
});

test("a long chart with a short difference is aligned, not paired by index", () => {
	const a = Array.from({ length: 10_000 }, (_, i) => `x${i}`);
	const b = [...a.slice(0, 5000), "new", ...a.slice(5000)];
	const r = alignBars(a, b);
	expect(r.byIndex).toBe(false);
	expect(r.pairs[5000]).toEqual([null, 5000]);
	expect(r.pairs.at(-1)).toEqual([9999, 10_000]);
});

test("among identical bars, the pairing whose written bars match is preferred", () => {
	const r = alignBars(["F", "F", "F"], ["F", "F", "F", "F"], ["1", "2", "3"], ["1", "9", "2", "3"]);
	expect(r.pairs).toEqual([
		[0, 0],
		[null, 1],
		[1, 2],
		[2, 3],
	]);
	// In the middle too, past a common start and end.
	const m = alignBars(
		["C", "F", "F", "F", "G"],
		["C", "F", "F", "F", "F", "G"],
		["0", "1", "2", "3", "4"],
		["0", "1", "2", "9", "3", "4"],
	);
	expect(m.pairs.filter(([i]) => i === null)).toEqual([[null, 3]]);
});
