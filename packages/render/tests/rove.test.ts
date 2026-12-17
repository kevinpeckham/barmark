import { describe, expect, test } from "bun:test";
import { lineNeighbour } from "../src/rove.js";

/** A bar's drawn box: its left edge, top, width and height. */
const box = (left: number, top: number, width = 100, height = 40) => ({
	left,
	top,
	right: left + width,
	bottom: top + height,
});

describe("lineNeighbour: the bar on the next or previous visual line, nearest by its centre", () => {
	// Two rows of four, the second offset by 30px.
	const rows = [
		box(0, 0),
		box(100, 0),
		box(200, 0),
		box(300, 0),
		box(30, 40),
		box(130, 40),
		box(230, 40),
		box(330, 40),
	];

	test("down and up go to the nearest centre on the line below or above", () => {
		expect(lineNeighbour(rows, 0, true)).toBe(4);
		expect(lineNeighbour(rows, 3, true)).toBe(7);
		expect(lineNeighbour(rows, 6, false)).toBe(2);
		expect(lineNeighbour(rows, 4, false)).toBe(0);
	});

	test("an even tie goes to the bar first in order", () => {
		// Bar 0's centre (150) is 50 from bar 1's (100) and from bar 2's (200).
		const tie = [box(100, 0), box(50, 40), box(150, 40)];
		expect(lineNeighbour(tie, 0, true)).toBe(1);
		expect(lineNeighbour(rows, 1, true)).toBe(5);
	});

	test("there is no line past the first or the last: -1", () => {
		expect(lineNeighbour(rows, 2, false)).toBe(-1);
		expect(lineNeighbour(rows, 5, true)).toBe(-1);
		expect(lineNeighbour([], 0, true)).toBe(-1);
	});

	test("only the next line, never one further on, even when a bar there is nearer", () => {
		const three = [box(0, 0), box(300, 40), box(0, 80)];
		expect(lineNeighbour(three, 0, true)).toBe(1);
		expect(lineNeighbour(three, 2, false)).toBe(1);
	});

	test("a wrapped row: its later line is below, though the bars come after in order", () => {
		// Bars 0 to 2 on the first line, 3 and 4 wrapped under them; then the next row.
		const wrapped = [box(0, 0), box(100, 0), box(200, 0), box(0, 40), box(100, 40), box(0, 100)];
		expect(lineNeighbour(wrapped, 2, true)).toBe(4);
		expect(lineNeighbour(wrapped, 4, true)).toBe(5);
		expect(lineNeighbour(wrapped, 5, false)).toBe(3);
	});

	test("a system: the line below is the next part's bars, which come later in order", () => {
		// Guitar's bars 0 to 3, then piano's 4 to 7 under them; rows touch, sharing a border pixel.
		const system = [
			box(0, 0),
			box(100, 0),
			box(200, 0),
			box(300, 0),
			box(0, 39),
			box(100, 39),
			box(200, 39),
			box(300, 39),
		];
		expect(lineNeighbour(system, 2, true)).toBe(6);
		expect(lineNeighbour(system, 6, false)).toBe(2);
		expect(lineNeighbour(system, 6, true)).toBe(-1);
	});

	test("bars of one line with different heights are one line", () => {
		const uneven = [box(0, 0, 100, 40), box(100, 0, 100, 70), box(0, 80), box(100, 80)];
		expect(lineNeighbour(uneven, 0, true)).toBe(2);
		expect(lineNeighbour(uneven, 1, true)).toBe(3);
		expect(lineNeighbour(uneven, 3, false)).toBe(1);
	});
});
