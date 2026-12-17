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
/** A bar of `n` slots drawn from `kinds` in turn, in `meter`, its section played three times. */
function denseChart(meter: string, n: number, kinds: readonly string[]): string {
	const bar = Array.from({ length: n }, (_, i) => kinds[i % kinds.length]).join(" ");
	return `time: ${meter}\n\n## A\n| ${bar} |\n\n## A\n\n## A\n`;
}

/** How far a chart's sheet is over its count: nothing when it is within it or refused. */
function over(chart: string, options: LyricsheetOptions): string[] {
	const r = exportLyricsheet(chart, options);
	const count = chargeOf(chart, options);
	return r.ok && r.text.length > count ? [`${r.text.length} > ${count}`] : [];
}

test("a dense bar with no words is no longer than its count, in a grid of any meter", () => {
	const kinds = [
		["C", "D", "E", "F", "G", "A", "B"],
		["{C}", "{D4}", "C"],
		["N.C.", "C", "--", "?", "/", "D"],
	];
	const charts = ["4/4", "1/4", "6/8", "7/8"].flatMap((meter) =>
		[8, 64, 400, 2000].flatMap((n) => kinds.map((k) => denseChart(meter, n, k))),
	);
	const found = charts.flatMap((chart) => [
		...over(chart, {}),
		...over(chart, { diagrams: "guitar" }),
	]);
	expect(found).toEqual([]);
});
