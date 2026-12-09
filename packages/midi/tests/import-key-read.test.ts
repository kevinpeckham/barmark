import { describe, expect, test } from "bun:test";
import { keyFromChart, parseChart, printKey } from "barmark";
import { exportMidi, importMidi, type MidiImportResult } from "../src/index.js";
import { type Event, smf } from "./helpers/smf.js";

const PPQ = 480;
const BAR = 4 * PPQ;

type At = { tick: number; e: Omit<Event, "dt"> };
const at = (tick: number, e: object): At => ({ tick, e: e as Omit<Event, "dt"> });

function track(events: At[]): Event[] {
	let last = 0;
	return events
		.map((x, i) => ({ ...x, i }))
		.sort((a, b) => a.tick - b.tick || a.i - b.i)
		.map(({ tick, e }) => {
			const dt = tick - last;
			last = tick;
			return { dt, ...e } as Event;
		});
}

const chord = (pitches: number[], start: number, length: number): At[] =>
	pitches.flatMap((p) => [at(start, { on: [0, p, 80] }), at(start + length, { off: [0, p] })]);

/** A bar a chord, the progression twice. */
const bars = (progression: number[][]) =>
	[...progression, ...progression].flatMap((pitches, i) => chord(pitches, i * BAR, BAR));

const file = (meta: At[], notes: At[]) =>
	smf({ format: 1, ppq: PPQ, tracks: [track(meta), track(notes)] });

const Db = [49, 61, 65, 68];
const Gb = [42, 61, 66, 70];
const Ab = [44, 60, 63, 68];
const Bbm = [46, 61, 65, 70];
// I IV V I vi IV V I in D♭: clearly D♭ major. With no key, the IV is named F#.
const FLAT = bars([Db, Gb, Ab, Db, Bbm, Gb, Ab, Db]);
// C, Am, F and G held alike: C major and A minor tie.
const TIE = bars([
	[48, 60, 64, 67],
	[45, 60, 64, 69],
	[41, 60, 65, 69],
	[43, 62, 67, 71],
]);

const codes = (r: MidiImportResult) => r.diagnostics.map((d) => d.code);
const read = (bytes: Uint8Array) => importMidi(bytes, { readKey: true });

describe("readKey", () => {
	test("no signature and a sure read: the home key, the chords named for it", () => {
		const r = read(file([], FLAT));
		expect(r.text.split("\n")[0]).toBe("key: Db, time: 4/4, tempo: 120");
		expect(r.text).toContain("| Db | Gb | Ab | Db |");
		expect(r.text).not.toMatch(/#/);
		expect(importMidi(file([], FLAT)).text).toContain("| Db | F# | Ab | Db |");
		const info = r.diagnostics.find((d) => d.code === "key-read");
		expect(info?.severity).toBe("info");
		// a message names no value read from the file
		expect(info?.message).not.toMatch(/Db|margin/);
		expect(codes(r).filter((c) => c === "key-read")).toHaveLength(1);
	});

	test("the key written is the one `barmark key` reads from the chart", () => {
		const r = read(file([], FLAT));
		const home = keyFromChart(parseChart(r.text)).home;
		expect(home && printKey(home)).toBe("Db");
	});

	test("an unsure read writes nothing", () => {
		const r = read(file([], TIE));
		expect(r.text).toBe(importMidi(file([], TIE)).text);
		expect(r.text.startsWith("key:")).toBe(false);
		expect(codes(r)).toContain("key-unsure");
		expect(codes(r)).not.toContain("key-read");
	});

	test("a doubtful signature is replaced by the read", () => {
		const r = read(file([at(0, { key: [2, 0] })], FLAT));
		expect(codes(r)).toContain("key-doubtful");
		expect(codes(r)).toContain("key-read");
		expect(r.text.split("\n")[0]).toBe("key: Db, time: 4/4, tempo: 120");
		expect(r.text).toContain("| Db | Gb | Ab | Db |");
	});

	test("a kept signature is untouched and the read does not run", () => {
		const r = read(file([at(0, { key: [-5, 1] })], FLAT));
		expect(r.text.split("\n")[0]).toBe("key: Bbm, time: 4/4, tempo: 120");
		expect(codes(r)).not.toContain("key-read");
		expect(codes(r)).not.toContain("key-unsure");
		expect(r).toEqual(importMidi(file([at(0, { key: [-5, 1] })], FLAT)));
	});

	test("off by default: nothing read", () => {
		const off = importMidi(file([], FLAT));
		expect(off).toEqual(importMidi(file([], FLAT), { readKey: false }));
		expect(off.text.startsWith("key:")).toBe(false);
		expect(codes(off)).not.toContain("key-read");
		expect(codes(off)).not.toContain("key-unsure");
	});

	test("a line of notes: no key read, none written", () => {
		const line = [60, 62, 64, 65, 67, 69, 71, 72].flatMap((p, i) => [
			at(i * PPQ, { on: [0, p, 80] }),
			at((i + 1) * PPQ, { off: [0, p] }),
		]);
		const r = read(file([], line));
		expect(codes(r)).toContain("notes-line");
		expect(r.text.startsWith("key:")).toBe(false);
		expect(codes(r)).not.toContain("key-read");
		expect(codes(r)).not.toContain("key-unsure");
		expect(r).toEqual(importMidi(file([], line)));
	});

	test("the CLI's threshold chart (margin 0.1 by arithmetic) is sure at any tempo", () => {
		for (const tempo of [40, 52, 97]) {
			const out = exportMidi(
				`tempo: ${tempo}\n\n| C | C | C | Am |\n| F | F | F | G |\n| G | G |\n`,
			);
			if (!out.ok) throw new Error("the chart did not export");
			const r = read(out.bytes);
			expect(r.text.split("\n")[0]).toBe(`key: C, time: 4/4, tempo: ${tempo}`);
			expect(codes(r)).toContain("key-read");
		}
	});

	test("just under the threshold (margin about 0.08) writes nothing", () => {
		const out = exportMidi(
			"tempo: 120\n\n| C | F | G | C |\n| F | G | Am | F |\n| G | C | F | G |\n",
		);
		if (!out.ok) throw new Error("the chart did not export");
		const margin = keyFromChart(parseChart(importMidi(out.bytes).text)).homeMargin;
		expect(margin).toBeGreaterThan(0.08);
		expect(margin).toBeLessThan(0.09);
		const r = read(out.bytes);
		expect(r.text.startsWith("key:")).toBe(false);
		expect(codes(r)).toContain("key-unsure");
	});

	test("nothing is said twice: an unnamed chord is reported once, as without the read", () => {
		const cluster = chord([60, 61, 62, 63, 64], 16 * BAR, BAR);
		const bytes = file([], [...FLAT, ...cluster]);
		const off = importMidi(bytes);
		expect(off.diagnostics.map((d) => d.code)).toContain("chord-unnamed");
		const r = read(bytes);
		expect(r.diagnostics).toEqual([
			...off.diagnostics,
			{ severity: "info", code: "key-read", message: "the key was read from the chords" },
		]);
	});
});
