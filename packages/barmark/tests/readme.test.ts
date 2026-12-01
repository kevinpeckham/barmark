import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	conventionalKey,
	degreeOf,
	harteToBarmark,
	KEY_SURE,
	keyFromChart,
	keyFromChords,
	keyFromLabels,
	keyFromText,
	nameNotes,
	parseChart,
	parseChord,
	parseHarte,
	printKey,
	spellPitch,
	transposeChart,
} from "../src/index.js";

const readme = readFileSync(join(import.meta.dir, "../README.md"), "utf8");

describe("the README's claims hold", () => {
	test("its key from the chords", () => {
		const g = { tonic: "G", mode: "major" } as const;
		const e = { tonic: "E", mode: "minor" } as const;
		const read = keyFromChart(parseChart("tempo: 96\n| G | G | C | D |\n"));
		expect(read).toEqual({
			keys: [{ bar: 1, key: g, margin: 0.25, runnerUp: e }],
			home: g,
			homeMargin: 0.25,
			homeRunnerUp: e,
			margin: 0.25,
		});
		expect(read.homeMargin).toBeGreaterThanOrEqual(KEY_SURE);
		const runs = [
			{ label: "A:min7", start: 0, end: 129 },
			{ label: "D:min", start: 129, end: 194 },
			{ label: "E:7", start: 194, end: 258 },
			{ label: "N", start: 258, end: 270 },
			{ label: "A:min", start: 270, end: 388 },
		];
		const heard = keyFromLabels(runs, { step: 2048 / 22050 });
		expect(heard.home).toEqual({ tonic: "A", mode: "minor" });
		expect(heard.keys.map((at) => at.start)).toEqual([0]);
		// The same chords by hand, as `keyFromChords` takes them.
		const spans = runs.flatMap(({ label, start, end }) => {
			const chord = parseHarte(label);
			const step = 2048 / 22050;
			return chord && chord !== "N" && chord !== "X"
				? [{ chord, start: start * step, end: end * step }]
				: [];
		});
		expect(keyFromChords(spans)).toEqual(heard);
		expect(readme).toContain("47 of 49 songs");
	});
	test("its example chart reads cleanly", () => {
		const chart = /```\n(# Example Song[\s\S]*?)```/.exec(readme)?.[1] ?? "";
		const r = parseChart(chart);
		expect(r.title).toBe("Example Song");
		expect(r.diagnostics).toEqual([]);
	});
	test("its API comments", () => {
		const c = parseChord("Bm7(b5)");
		expect(c.ok && c.value.pitches).toEqual(["B", "D", "F", "A"]);
		expect(c.ok && c.value.harte).toBe("B:hdim7");
		expect(harteToBarmark("A:sus4(b7,9)")).toBe("A9sus4");
		expect(nameNotes([7, 11, 2, 5], 11, null)).toBe("G7/B");
		expect(transposeChart("key: D\n| D | A | Bm | G |", { to: "Eb" }).text).toBe(
			"key: Eb\n| Eb | Bb | Cm | Ab |\n",
		);
		expect(keyFromText("F♯ minor")).toEqual({ tonic: "F#", mode: "minor" });
		expect(conventionalKey({ tonic: "Ab", mode: "minor" })).toEqual({ tonic: "G#", mode: "minor" });
		expect(printKey({ tonic: "F#", mode: "minor" })).toBe("F#m");
		expect(spellPitch(10, { tonic: "D", mode: "major" })).toBe("Bb");
		expect(degreeOf("C", { tonic: "D", mode: "major" })).toEqual({ degree: 7, alter: -1 });
	});
});
