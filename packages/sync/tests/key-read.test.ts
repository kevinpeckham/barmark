import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { keyFromLabels } from "barmark";
import { chartFromDetections } from "../src/build/build.js";
import type { Detections } from "../src/build/types.js";

/** Twenty two-second bars, one chord a bar, the labels cycling. */
function song(labels: string[], extra: Partial<Detections> = {}): Detections {
	const bars = Array.from({ length: 21 }, (_, i) => i * 2);
	const runs = bars
		.slice(0, -1)
		.map((start, i) => ({ start, end: start + 2, label: labels[i % labels.length] as string }));
	return { grid: { bars }, meter: "4/4", chords: { runs }, ...extra };
}

// I IV V I vi IV V I in A♭, the detector's sharps: clearly A♭ major.
const FLAT = ["G#:maj", "C#:maj", "D#:maj", "G#:maj", "F:min", "C#:maj", "D#:maj", "G#:maj"];
// C, F, G and Am held alike: C major and A minor tie.
const TIE = ["C:maj", "A:min", "F:maj", "G:maj"];

const codes = (r: ReturnType<typeof chartFromDetections>) => r.diagnostics.map((d) => d.code);

describe("readKey", () => {
	test("a sure read writes the home key and spells the chords for it, as a given key would", () => {
		const read = chartFromDetections(song(FLAT), { readKey: true });
		const given = chartFromDetections(song(FLAT, { key: "Ab major" }));
		expect(read.chart.split("\n")[0]).toBe("key: Ab, time: 4/4, tempo: 120");
		expect(read.chart).toContain("| Ab | Db | Eb | Ab |");
		expect(read.chart).toBe(given.chart);
		const info = read.diagnostics.find((d) => d.code === "key-read");
		expect(info).toMatchObject({ severity: "info", path: "chords.runs" });
		expect(info?.message).toContain("Ab");
		expect(info?.message).toMatch(/margin 0\.\d\d/);
	});

	test("the margin is not a detector's confidence", () => {
		expect(chartFromDetections(song(FLAT), { readKey: true }).confidence?.key).toBeUndefined();
	});

	test("an unsure read writes nothing and names the guess and its runner-up", () => {
		const r = chartFromDetections(song(TIE), { readKey: true });
		expect(r.chart).toBe(chartFromDetections(song(TIE)).chart);
		expect(r.chart.startsWith("time:")).toBe(true);
		const info = r.diagnostics.find((d) => d.code === "key-unsure");
		expect(info?.severity).toBe("info");
		expect(info?.message).toBe(
			"The chords may be in C, but Am fits nearly as well (margin 0.00); no key written",
		);
		expect(codes(r)).not.toContain("key-read");
	});

	test("no chords: unsure, nothing written", () => {
		const r = chartFromDetections(song(["N"]), { readKey: true });
		expect(r.chart.startsWith("time:")).toBe(true);
		expect(codes(r)).toContain("key-unsure");
	});

	test("the caller's key wins and the read does not run", () => {
		const r = chartFromDetections(song(FLAT, { key: "E major" }), { readKey: true });
		expect(r.chart.startsWith("key: E,")).toBe(true);
		expect(codes(r)).not.toContain("key-read");
		expect(codes(r)).not.toContain("key-unsure");
	});

	test("a caller's key change suppresses the read", () => {
		const changes = [{ kind: "key" as const, start: 20, value: "E major" }];
		const r = chartFromDetections(song(FLAT, { changes }), { readKey: true });
		expect(r.chart.startsWith("time:")).toBe(true);
		expect(r.chart).toContain("key: E");
		expect(codes(r)).not.toContain("key-read");
		expect(codes(r)).not.toContain("key-unsure");
	});

	test("an unreadable key is replaced by a sure read", () => {
		const r = chartFromDetections(song(FLAT, { key: "H major" }), { readKey: true });
		expect(codes(r)).toContain("key-unreadable");
		expect(r.chart.startsWith("key: Ab,")).toBe(true);
	});

	test("symbol runs are read as chords", () => {
		const d = song(FLAT);
		d.chords.runs = d.chords.runs.map(({ start, end, label }) => ({
			start,
			end,
			symbol: (label as string).replace(":maj", "").replace(":min", "m"),
		}));
		const r = chartFromDetections(d, { readKey: true });
		expect(r.chart.startsWith("key: Ab,")).toBe(true);
	});

	test("labels in frames are read in seconds, to the recording's end", () => {
		// 10 s of C, 20 s of D♭, then 70 s of E past the recording's end (30 s).
		const cycle = (labels: string[], from: number, to: number) =>
			Array.from({ length: (to - from) / 2 }, (_, i) => ({
				start: (from + i * 2) * 2,
				end: (from + i * 2 + 2) * 2,
				label: labels[i % labels.length] as string,
			}));
		const runs = [
			...cycle(["C:maj", "F:maj", "G:maj", "C:maj", "C:maj"], 0, 10),
			...cycle(["C#:maj", "F#:maj", "G#:maj", "C#:maj", "A#:min"], 10, 30),
			...cycle(["E:maj", "A:maj", "B:maj", "E:maj", "C#:min"], 30, 100),
		];
		const d: Detections = {
			grid: { bars: Array.from({ length: 16 }, (_, i) => i * 2) },
			meter: "4/4",
			chords: { frameSec: 0.5, runs },
			recording: { duration: 30 },
		};
		const first = (r: ReturnType<typeof chartFromDetections>) => r.chart.split("\n")[0];
		// Read in seconds and to 30 s: C and D♭, D♭ held longer.
		expect(first(chartFromDetections(d, { readKey: true }))).toBe("key: Db, time: 4/4, tempo: 120");
		const expected = keyFromLabels(runs, { step: 0.5, duration: 30 });
		const info = chartFromDetections(d, { readKey: true }).diagnostics.find(
			(x) => x.code === "key-read",
		);
		expect(info?.message).toBe(
			`The key Db was read from the chords (margin ${expected.homeMargin.toFixed(2)})`,
		);
		// With no end, E (70 s) is home; read as seconds, the first 30 frames are 15 s of C and D♭: C.
		const unbounded = { ...d, recording: {} };
		expect(first(chartFromDetections(unbounded, { readKey: true }))).toBe(
			"key: E, time: 4/4, tempo: 120",
		);
	});

	test("the CLI's threshold chart (margin 0.1 by arithmetic) is sure at any tempo", () => {
		const chords = [
			"C:maj",
			"C:maj",
			"C:maj",
			"A:min",
			"F:maj",
			"F:maj",
			"F:maj",
			"G:maj",
			"G:maj",
			"G:maj",
		];
		for (const tempo of [40, 52, 97]) {
			const bar = 240 / tempo;
			const bars = Array.from({ length: 11 }, (_, i) => i * bar);
			const runs = chords.map((label, i) => ({
				start: bars[i] as number,
				end: bars[i + 1] as number,
				label,
			}));
			const r = chartFromDetections(
				{ grid: { bars }, meter: "4/4", chords: { runs } },
				{ readKey: true },
			);
			expect(r.chart.split("\n")[0]).toBe(`key: C, time: 4/4, tempo: ${tempo}`);
			expect(r.diagnostics.find((d) => d.code === "key-read")?.message).toBe(
				"The key C was read from the chords (margin 0.10)",
			);
		}
	});

	test("just under the threshold (margin 0.07) is unsure", () => {
		const r = chartFromDetections(
			song([
				"C:maj",
				"F:maj",
				"G:maj",
				"C:maj",
				"F:maj",
				"G:maj",
				"A:min",
				"F:maj",
				"G:maj",
				"C:maj",
				"F:maj",
				"G:maj",
			]),
			{ readKey: true },
		);
		expect(r.chart.startsWith("time:")).toBe(true);
		expect(r.diagnostics.find((d) => d.code === "key-unsure")?.message).toBe(
			"The chords may be in C, but Am fits nearly as well (margin 0.07); no key written",
		);
	});

	test("a label over 64 characters, which the builder writes ?, is not read", () => {
		const long = `E:(${Array.from({ length: 30 }, () => "3,5").join(",")})`;
		expect(long).toHaveLength(123);
		const runs = [
			{ start: 0, end: 24, label: long },
			...["C:maj", "F:maj", "G:maj", "C:maj"].map((label, i) => ({
				start: 24 + i * 2,
				end: 26 + i * 2,
				label,
			})),
		];
		const bars = Array.from({ length: 17 }, (_, i) => i * 2);
		const r = chartFromDetections(
			{ grid: { bars }, meter: "4/4", chords: { runs } },
			{ readKey: true },
		);
		expect(codes(r)).toContain("label-unknown");
		expect(r.chart.split("\n")[0]).toBe("key: C, time: 4/4, tempo: 120");
		expect(keyFromLabels(runs).home).toMatchObject({ tonic: "C", mode: "major" });
	});

	test("off by default: the fixtures build byte for byte as before", () => {
		for (const name of ["eat-all-the-clocks", "letter-lands"]) {
			const dir = join(import.meta.dir, "fixtures");
			const input = JSON.parse(readFileSync(join(dir, `${name}.detections.json`), "utf8"));
			const want = readFileSync(join(dir, `${name}.chart.md`), "utf8");
			expect(chartFromDetections(input).chart).toBe(want);
			expect(chartFromDetections(input, { readKey: false }).chart).toBe(want);
		}
	});
});
