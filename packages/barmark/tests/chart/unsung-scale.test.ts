/**
 * A verse no pass sings is not read again, nor kept, for each meter its bar
 * is replayed in: a chart's cost is its written size plus its plays (Vercel
 * finding 31).
 */
import { expect, test } from "bun:test";
import { growth, TIMING_TIMEOUT } from "../../../../test-support/growth.js";
import { parseChart } from "../../src/chart/parse.js";

/** A repeated bar under verse 1 and a verse 3 of `n` syllables no pass sings, its section replayed in `meters` meters. */
const unsung = (n: number, meters: number) =>
	[
		"## A",
		"|: C :|",
		"lyrics 1: | la |",
		`lyrics 3: | ${Array(n).fill("a").join("_")} |`,
		...Array.from({ length: meters }, (_, i) => `\ntime: ${i + 1}/4\n## A`),
	].join("\n");

test(
	"an unsung verse costs its length once, not once per replay meter",
	() => {
		const [few, many] = [unsung(50_000, 2), unsung(50_000, 40)];
		const p = parseChart(many);
		expect(p.bars).toHaveLength(82);
		expect(
			p.bars.every((b) => b.lyrics === undefined || b.lyrics.every((l) => l.verse === 1)),
		).toBe(true);
		expect(p.diagnostics.map((d) => d.message)).toContain(
			"verse 3 is never sung: no pass of its repeat is pass 3",
		);
		// Twenty times the meters, the same written size: the old read of the verse per meter took several times as long.
		expect(
			growth(
				() => parseChart(few),
				() => parseChart(many),
				{ runs: 3, under: 2.5 },
			),
		).toBeLessThan(2.5);
	},
	TIMING_TIMEOUT,
);
