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
		expect(info?.message).toContain("C");
		expect(info?.message).toContain("Am");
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
		const d = song(FLAT, { recording: { duration: 40 } });
		const frames = {
			frameSec: 0.5,
			runs: d.chords.runs.map((r) => ({ ...r, start: r.start * 2, end: r.end * 2 })),
		};
		const r = chartFromDetections({ ...d, chords: frames }, { readKey: true });
		const expected = keyFromLabels(frames.runs as { label: string; start: number; end: number }[], {
			step: 0.5,
			duration: 40,
		});
		const info = r.diagnostics.find((x) => x.code === "key-read");
		expect(info?.message).toContain(`margin ${expected.homeMargin.toFixed(2)}`);
		expect(r.chart).toBe(chartFromDetections(d, { readKey: true }).chart);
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
