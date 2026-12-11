/**
 * The budget's count is an upper bound on the characters the sheet
 * writes, for every chart: a chart under the limit can never write more
 * than the limit. Over the fixtures, the examples and seeded charts, with
 * and without diagrams, and for each part.
 */
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseChart } from "barmark";
import { chargeOf } from "../src/export/index.js";
import { exportLyricsheet, type LyricsheetOptions } from "../src/index.js";
import { seededChart } from "./seeded.js";

const SEEDS = 2000;

function corpus(): string[] {
	const read = (dir: string) =>
		readdirSync(dir)
			.filter((f) => f.endsWith(".chart.md"))
			.map((f) => readFileSync(join(dir, f), "utf8"));
	return [
		...read(join(import.meta.dir, "fixtures")),
		...read(join(import.meta.dir, "../../../examples")),
		...Array.from({ length: SEEDS }, (_, i) => seededChart(i + 1)),
	];
}

function optionsOf(chart: string): LyricsheetOptions[] {
	const labels = parseChart(chart).parts.map((p) => p.label);
	return [undefined, ...labels].flatMap((part) => [
		part === undefined ? {} : { part },
		{ ...(part === undefined ? {} : { part }), diagrams: "guitar" as const },
	]);
}

test("no sheet is longer than its count", () => {
	let exported = 0;
	let worst = { ratio: 0, chart: "" };
	for (const chart of corpus())
		for (const options of optionsOf(chart)) {
			const r = exportLyricsheet(chart, options);
			if (!r.ok) continue;
			exported++;
			const ratio = r.text.length / chargeOf(chart, options);
			if (ratio > worst.ratio) worst = { ratio, chart };
		}
	expect(exported).toBeGreaterThan(SEEDS);
	expect(worst.ratio === 0 ? null : worst.ratio <= 1 ? "bounded" : worst).toBe("bounded");
}, 60_000);

/**
 * A grid writes chords that attack between beats in their beat's cell,
 * joined by `~` (`C~D~E~F`): each chord costs its name and its separator.
 * Found by Vercel's review of the pull request: counted without the `~`,
 * a bar of many one-letter chords wrote nearly twice its count.
 */
test("a dense bar with no words is no longer than its count, in a grid of any meter", () => {
	const names = ["C", "D", "E", "F", "G", "A", "B"];
	const dense = (n: number, kinds: readonly string[]) =>
		Array.from({ length: n }, (_, i) => kinds[i % kinds.length]).join(" ");
	const over: string[] = [];
	for (const meter of ["4/4", "1/4", "6/8", "7/8"])
		for (const n of [8, 64, 400, 2000])
			for (const [what, bar] of [
				["chords", dense(n, names)],
				["note sets", dense(n, ["{C}", "{D4}", "C"])],
				["others", dense(n, ["N.C.", "C", "--", "?", "/", "D"])],
			] as const) {
				const chart = `time: ${meter}\n\n## A\n| ${bar} |\n\n## A\n\n## A\n`;
				for (const options of [{}, { diagrams: "guitar" as const }]) {
					const r = exportLyricsheet(chart, options);
					if (r.ok && r.text.length > chargeOf(chart, options))
						over.push(`${what} x${n} in ${meter}: ${r.text.length} > ${chargeOf(chart, options)}`);
				}
			}
	expect(over).toEqual([]);
});
