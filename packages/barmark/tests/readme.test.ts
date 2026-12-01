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
		const read = keyFromChart(parseChart("tempo: 96\n| G | G | C | D |\n"));
		expect(read.keys).toEqual([{ bar: 1, key: { tonic: "G", mode: "major" } }]);
		expect(read.home).toEqual({ tonic: "G", mode: "major" });
		expect(read.margin).toBe(0.25);
		expect(read.margin).toBeGreaterThanOrEqual(KEY_SURE);
		const runs = [
			["A:min7", 0, 12],
			["D:min", 12, 18],
			["E:7", 18, 24],
			["A:min", 24, 36],
		] as const;
		const spans = runs.flatMap(([label, start, end]) => {
			const chord = parseHarte(label);
			return chord && chord !== "N" && chord !== "X" ? [{ chord, start, end }] : [];
		});
		expect(keyFromChords(spans).keys).toEqual([{ start: 0, key: { tonic: "A", mode: "minor" } }]);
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
