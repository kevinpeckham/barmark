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

	test("nearest by the bars' centres, not their left edges: bars of different widths", () => {
		// From a bar centred at 50: a wide bar starting at the same left edge (centre 150) and a
		// narrow one starting at 60 (centre 70). By left edge the wide one; by centre the narrow one.
		const widths = [box(0, 0, 100), box(0, 40, 300), box(60, 40, 20)];
		expect(lineNeighbour(widths, 0, true)).toBe(2);
		expect(lineNeighbour([box(0, 0, 100), box(60, 40, 20), box(0, 40, 300)], 0, true)).toBe(1);
	});

	test("tops within a pixel are one line (subpixel layout); 3px apart are two", () => {
		// Below a bar centred at 250: one line at 40 and 40.6, and another bar at 43.
		const tops = [box(200, 0), box(0, 40), box(210, 40.6), box(200, 43)];
		// 43 is a line of its own, though its bar is nearer: the line at 40 comes first, and of it the bar at 40.6.
		expect(lineNeighbour(tops, 0, true)).toBe(2);
		// A bar 0.6px lower than the one it starts from is on its line, not below it.
		expect(lineNeighbour([box(0, 0), box(0, 0.6)], 0, true)).toBe(-1);
		expect(lineNeighbour([box(0, 0), box(0, 3)], 0, true)).toBe(1);
	});
});
