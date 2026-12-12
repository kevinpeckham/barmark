/**
 * A rehearsal mark sharing its cell with words: the suggestion puts each
 * word back in its place once, so the cell costs its length, not its length
 * squared (Vercel findings 38 and 39).
 */
import { expect, test } from "bun:test";
import { growth, TIMING_TIMEOUT } from "../../../../test-support/growth.js";
import { parseChart } from "../../src/chart/parse.js";

/** `| @A C "w" C "w" … |`: one cell, a mark, `n` chords each with its words. */
const worded = (n: number) => `| @A ${Array(n).fill('C "w"').join(" ")} |\n`;

test(
	"a mark's cell with many words takes time in its length",
	() => {
		const [small, large] = [worded(3000), worded(30000)];
		const d = parseChart(large).diagnostics[0];
		expect(d?.message).toBe("words go on a bar, not on a rehearsal mark");
		expect(d?.suggestion).toBe(`| @A | ${worded(30000).slice(5, -3)} |`);
		// Ten times the cell: linear is ten times as long, the old filter per token a hundred.
		expect(
			growth(
				() => parseChart(small),
				() => parseChart(large),
				{ runs: 3, balance: 10, under: 30 },
			),
		).toBeLessThan(30);
	},
	TIMING_TIMEOUT,
);
