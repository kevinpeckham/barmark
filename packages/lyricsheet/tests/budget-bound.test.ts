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
