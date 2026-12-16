/**
 * Whether a row's syllable falls where the voice starts a note is found in
 * one walk of the syllables and the notes' onsets, not by searching every
 * onset for every syllable: a voice of 12,500 notes under a row of 25,000
 * syllables took about 0.8 s in each meter its bar played in (124 meters,
 * 102 KB: 97 s), for a verse no pass sings as for one that is sung. Each
 * answer is the search's, its tolerance included.
 */
import { expect, test } from "bun:test";
import { parseChart } from "../../src/chart/parse.js";
import type { LyricSlot } from "../../src/chart/types.js";
import { onBeats, startsNote } from "../../src/chart/verses.js";

/** How many onsets `onBeats` reads placing a cell of `n` syllables over `k` notes. */
function reads(k: number, n: number): number {
	const count = { n: 0 };
	const onsets = new Proxy(
		Array.from({ length: k }, (_, i) => i / k),
		{
			get(target, key, receiver) {
				if (typeof key === "string" && /^\d+$/.test(key)) count.n++;
				return Reflect.get(target, key, receiver);
			},
		},
	);
	const cell: LyricSlot[] = Array.from({ length: n }, () => ({
		kind: "syllable",
		syllable: { kind: "sung", parts: ["a"], continues: false },
	}));
	onBeats(cell, { n: 4, d: 4 }, onsets, "start");
	return count.n;
}

test("a cell's syllables and the notes' onsets are walked once together", () => {
	// 2,000 notes under 4,000 syllables: a search per syllable read about four million onsets.
	expect(reads(2_000, 4_000)).toBeLessThan(2 * (2_000 + 4_000));
});

test("each answer is the search's, within the tolerance and just past it", () => {
	const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
	const onsets = [0, 0.25, 0.25 + 9.99e-10, 0.5 - 1e-9, 0.5 + 2e-9, 0.75, 1 - 5e-10];
	const asked = [
		0,
		1e-9,
		0.25 - 9e-10,
		0.25 + 1.5e-9,
		0.5,
		0.5 + 1e-9,
		0.75 + 1e-9,
		0.9999999995,
		1,
	];
	const walk = startsNote(onsets);
	expect(asked.map((at) => walk(at))).toEqual(asked.map((at) => onsets.some((o) => near(o, at))));
	// An onset exactly the tolerance above what is asked is not near it.
	expect(startsNote([1e-9, 0.5])(0)).toBe(false);
});

test("a row barely off the melody's notes warns as before", () => {
	// 3 syllables over 7 notes: the second and third fall between notes.
	const p = parseChart(
		"part: V = Voice, instrument: voice\nV | {C4} {D4} {E4} {F4} {G4} {A4} {B4} |\nlyrics 2: | a b c |\n",
	);
	expect(p.diagnostics.map((d) => d.message)).toContain('"b" falls where the voice starts no note');
});

test("a verse no pass sings is checked in every meter: where its syllables fall near a note depends on the meter", () => {
	// 8,000 syllables over 8,001 notes: in 1/16 a syllable falls within the tolerance of a note it misses in 32/2.
	const row = Array.from({ length: 8_000 }, (_, i) => `s${i}`).join("_");
	const chart = (replay: string[]) =>
		[
			"part: V = Voice, instrument: voice",
			"time: 32/2",
			"## A",
			`V |: ${Array(8_001).fill("{C4}").join(" ")} :|`,
			"lyrics 1: | la |",
			`lyrics 3: | ${row} |`,
			...replay,
		].join("\n");
	const falls = (text: string) =>
		parseChart(text)
			.diagnostics.filter((d) => d.message.includes("falls"))
			.map((d) => d.message);
	expect(falls(chart([]))).toEqual(['"s1" falls where the voice starts no note']);
	expect(falls(chart(["time: 1/16", "## A"]))).toEqual([
		'"s1" falls where the voice starts no note',
		'"s2" falls where the voice starts no note',
	]);
});
