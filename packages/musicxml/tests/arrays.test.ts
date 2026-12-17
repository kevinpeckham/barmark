import { expect, test } from "bun:test";
import { most, pushAll } from "../src/arrays.js";

const MANY = 1_000_000;

test("most is Math.max without a spread: empty, NaN and one value alike", () => {
	expect(most([])).toBe(Math.max());
	expect(most([3])).toBe(3);
	expect(most([1, Number.NaN, 2])).toBeNaN();
	expect(most([], 5)).toBe(5);
	expect(most(new Set([4, 9, 2]))).toBe(9);
});

test("most and pushAll take a million values, which a spread can't", () => {
	const values = Array.from({ length: MANY }, (_, i) => i);
	expect(() => Math.max(...values)).toThrow(RangeError);
	expect(most(values)).toBe(MANY - 1);
	const into = [-1];
	pushAll(into, values, [MANY]);
	expect(into.length).toBe(MANY + 2);
	expect(into.at(-1)).toBe(MANY);
});
