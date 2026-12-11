/**
 * A key whose tonic a chart can't write (`key:` takes one sharp or flat) is
 * respelled as the enharmonic key twelve fifths away, when that one can be
 * written (Kevin, 2026-12-11), and everything the part reads under it moves
 * with it: chord roots and basses, and notes. Changing the part's diatonic
 * step by one, its semitones unchanged, moves every name twelve fifths and
 * no sound at all: an alto sax's major sixth down read as a diminished
 * seventh down, as a notation program shows a transposing part at concert
 * pitch.
 */
import { describe, expect, test } from "bun:test";
import { importMusicXml } from "../../src/index.js";
import { partOf } from "./helpers.js";

const ALTO = "<transpose><diatonic>-5</diatonic><chromatic>-9</chromatic></transpose>";

const harmony = (step: string, alter = 0, bass = "") =>
	`<harmony><root><root-step>${step}</root-step>${alter ? `<root-alter>${alter}</root-alter>` : ""}</root><kind>major</kind>${bass}</harmony>`;
const SLASH =
	"<note><pitch><step>B</step><octave>4</octave></pitch><duration>4</duration><notehead>slash</notehead></note>";
const note = (step: string, alter: number, octave: number, duration = 1, extra = "") =>
	`<note><pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ""}<octave>${octave}</octave></pitch><duration>${duration}</duration>${extra}</note>`;
const key = (fifths: number, mode = "") =>
	`<key><fifths>${fifths}</fifths>${mode ? `<mode>${mode}</mode>` : ""}</key>`;
const measure = (n: number, attrs: string, inner: string) =>
	`<measure number="${n}">${attrs ? `<attributes>${attrs}</attributes>` : ""}${inner}</measure>`;
const first = (attrs: string) => `<divisions>1</divisions>${attrs}`;

const score = (parts: { id: string; name: string; measures: string }[]) =>
	`<?xml version="1.0"?><score-partwise version="4.0"><part-list>${parts
		.map((p) => `<score-part id="${p.id}"><part-name>${p.name}</part-name></score-part>`)
		.join(
			"",
		)}</part-list>${parts.map((p) => `<part id="${p.id}">${p.measures}</part>`).join("")}</score-partwise>`;

const run = (measures: string, part?: string) => {
	const r = importMusicXml(score([{ id: "P1", name: "Alto Sax", measures }]), part ? { part } : {});
	return { text: r.text, messages: r.diagnostics.map((d) => d.message) };
};

/** One measure of a chord and a slash per chord, the first with the attributes. */
const chords = (attrs: string, ...names: [string, number][]) =>
	names
		.map(([s, a], i) => measure(i + 1, i === 0 ? first(attrs) : "", harmony(s, a) + SLASH))
		.join("");

describe("a key respelled as the enharmonic key a chart can write", () => {
	test("an alto sax in Gb major sounds in Bbb major: read as A major, its chords Gb Cb Db as A D E", () => {
		const r = run(chords(key(-6) + ALTO, ["G", -1], ["C", -1], ["D", -1]));
		expect(r).toEqual({ text: "key: A\n| A | D | E |\n", messages: [] });
	});

	test("its notes in A major's spelling, the octave as they sound", () => {
		const notes = note("G", -1, 4) + note("B", -1, 4) + note("D", -1, 5) + note("C", -1, 5);
		const r = run(measure(1, first(key(-6) + ALTO), notes), "P1");
		// Bbb3 Db4 Fb4 Ebb4, read a diminished seventh down: A3 C#4 E4 D4.
		expect(r).toEqual({ text: "key: A\n| {A3} {C#4} {E4} {D4} |\n", messages: [] });
	});

	test("a slash bass moves with the root", () => {
		const bass = "<bass><bass-step>B</bass-step><bass-alter>-1</bass-alter></bass>";
		const r = run(measure(1, first(key(-6) + ALTO), harmony("G", -1, bass) + SLASH));
		expect(r.text).toBe("key: A\n| A/C# |\n");
	});

	test("a part at concert pitch in <fifths>-9</fifths>: Bbb major read as A major", () => {
		const r = run(chords(key(-9), ["B", -2], ["E", -2]));
		expect(r).toEqual({ text: "key: A\n| A | D |\n", messages: [] });
		const notes = note("B", -2, 3) + note("C", 0, 4) + note("F", -1, 4) + note("A", -2, 4);
		// C4 is A major's minor third, inside its harmonic chromatic scale (Bb to D#): it keeps its name, not B#3.
		expect(run(measure(1, first(key(-9)), notes), "P1").text).toBe(
			"key: A\n| {A3} {C4} {E4} {G4} |\n",
		);
	});

	test("a note whose nearer name is past the octaves a chart writes takes the other", () => {
		// Under A major, Cb0 is nearer as B-1, which no note set writes: it stays Cb0, the same sound.
		const flat = run(measure(1, first(key(-9)), note("C", -1, 0, 2) + note("B", -2, 3, 2)), "P1");
		expect(flat).toEqual({ text: "key: A\n| {Cb0} {A3} |\n", messages: [] });
		// Under G major, B#8 is nearer as C9: it stays B#8.
		const sharp = run(measure(1, first(key(13)), note("B", 1, 8, 2) + note("F", 2, 4, 2)), "P1");
		expect(sharp).toEqual({ text: "key: G\n| {B#8} {G4} |\n", messages: [] });
		// C0 needs no fallback: C is inside A major's harmonic chromatic scale.
		expect(run(measure(1, first(key(-9)), note("C", 0, 0, 4)), "P1").text).toBe(
			"key: A\n| {C0} |\n",
		);
	});

	test("the sharp side: <fifths>13</fifths> is F## major, read as G major", () => {
		expect(run(chords(key(13), ["F", 2], ["B", 1]))).toEqual({
			text: "key: G\n| G | C |\n",
			messages: [],
		});
	});

	test("a name inside the new key's harmonic chromatic scale keeps its name", () => {
		// C under G major (respelled F## major) is its fourth: C, not Dbb.
		expect(run(chords(key(13), ["C", 0]))).toEqual({ text: "key: G\n| C |\n", messages: [] });
	});

	test("the alto's chords outside Gb major: each spelled as A major's nearest chromatic note", () => {
		// Written E, B and A (the writer's Fb, Cb and Bbb) sound G, D and C: A major's b7, 4 and b3, not F##, C## and B#.
		expect(run(chords(key(-6) + ALTO, ["E", 0], ["B", 0], ["A", 0])).text).toBe(
			"key: A\n| G | D | C |\n",
		);
		// Written C, Gb major's raised fourth, is A major's: D#.
		expect(run(chords(key(-6) + ALTO, ["C", 0])).text).toBe("key: A\n| D# |\n");
	});

	test("a voicing is spelled by the same rule as its chord", () => {
		const chord = (step: string, alter: number, octave: number) =>
			note(step, alter, octave, 4).replace("<note>", "<note><chord/>");
		const voiced = note("E", 0, 4, 4) + chord("G", 1, 4) + chord("B", 0, 4);
		// A comping part (a slash bar after): written E G# B sound G B D, not F##3 A##3 C##4.
		const r = run(measure(1, first(key(-6) + ALTO), harmony("E") + voiced) + measure(2, "", SLASH));
		expect(r).toEqual({ text: "key: A\n| G{G3 B3 D4} | / |\n", messages: [] });
	});

	test("a chord whose nearer name barmark can't read takes the other", () => {
		// Bbbb major respelled is Ab major: Bbb is its b2, but barmark reads no Bbb root, so A.
		expect(run(chords(key(-16), ["B", -2]))).toEqual({ text: "key: Ab\n| A |\n", messages: [] });
	});

	test("the tonic that must be writable is the mode's own", () => {
		// Minor: -12 is Bbb minor (A minor), 10 is F## minor (G minor); -11 and 9 as before.
		expect(run(chords(key(-12, "minor"), ["B", -2])).text).toBe("key: Am\n| A |\n");
		expect(run(chords(key(10, "minor"), ["F", 2])).text).toBe("key: Gm\n| G |\n");
		expect(run(chords(key(-11, "minor"), ["F", -1])).text).toBe("key: Fbm\n| Fb |\n");
		// Dorian: 11 is F## dorian, read as G dorian; lydian: -8 is Bbb lydian, read as A lydian.
		expect(run(chords(key(11, "dorian"), ["F", 2])).text).toBe("key: G dorian\n| G |\n");
		expect(run(chords(key(-8, "lydian"), ["B", -2])).text).toBe("key: A lydian\n| A |\n");
		// -7 lydian is Fb lydian, written as it is.
		expect(run(chords(key(-7, "lydian"), ["F", -1])).text).toBe("key: Fb lydian\n| Fb |\n");
	});

	test("a key change to a writable key reads plainly again, and back; a tie across it still holds", () => {
		const measures =
			measure(1, first(key(-6) + ALTO), note("G", -1, 4, 4)) +
			measure(2, "", note("G", -1, 4, 4, '<tie type="start"/>')) +
			measure(3, key(-3), note("G", -1, 4, 2, '<tie type="stop"/>') + note("G", -1, 4, 2)) +
			measure(4, key(-6), note("G", -1, 4, 4));
		// Measure 3 is Eb major written, Gb major sounding: Bbb is its own spelling there.
		// The tied note keeps the name it started with (A3) and holds (`/`): a tie joins by its marks, not its names.
		expect(run(measures, "P1")).toEqual({
			text: "key: A\n| {A3} | % |\nkey: Gb\n| / {Bbb3} |\nkey: A\n| {A3} |\n",
			messages: [],
		});
	});

	test("chords follow the key change too", () => {
		const measures =
			measure(1, first(key(-6) + ALTO), harmony("G", -1) + SLASH) +
			measure(2, key(-3), harmony("E", -1) + SLASH) +
			measure(3, key(-6), harmony("G", -1) + SLASH);
		expect(run(measures).text).toBe("key: A\n| A |\nkey: Gb\n| Gb |\nkey: A\n| A |\n");
	});

	test("two parts, only the second respelled: its chords and notes still as they sound", () => {
		const piano = measure(1, first(key(0)), harmony("C") + SLASH);
		const twoParts = (alto: string) =>
			score([
				{ id: "P", name: "Piano", measures: piano },
				{ id: "AS", name: "Alto Sax", measures: measure(1, first(key(-6) + ALTO), alto) },
			]);
		// The piano's key is the chart's (C); the alto's Cb chord sounds D in its own A major, not Ebb.
		expect(importMusicXml(twoParts(harmony("C", -1) + SLASH)).text).toBe(
			"part: P = Piano\npart: AS = Alto Sax\nkey: C\nP  | C |\nAS | D |\n",
		);
		// Its notes, as note sets under the score's key: Gb4 and Cb5 sound A3 and D4.
		const notes = twoParts(note("G", -1, 4, 2) + note("C", -1, 5, 2));
		expect(importMusicXml(notes, { part: "AS" }).text).toBe("key: C\n| {A3} {D4} |\n");
	});

	test("a voicing struck again after a key change is compared by sound, not read as a melody", () => {
		const chord = (step: string, alter: number, octave: number, duration: number) =>
			note(step, alter, octave, duration).replace("<note>", "<note><chord/>");
		const voicing = (d: number) =>
			note("G", -1, 4, d) + chord("B", -1, 4, d) + chord("D", -1, 5, d);
		const measures =
			measure(1, `<divisions>2</divisions>${key(-9)}`, harmony("G", -1) + voicing(8)) +
			measure(2, key(-6), `<note><rest/><duration>1</duration></note>${voicing(7)}`) +
			measure(3, "", SLASH.replace("<duration>4</duration>", "<duration>8</duration>"));
		// Bar 1 is read in A major (Gb4 Bb4 Db5 as F#4 Bb4 C#5), bar 2 in Gb major: the same sounds, struck again.
		expect(run(measures)).toEqual({
			text: "key: A\n| F#{F#4 Bb4 C#5} |\nkey: Gb\n| --_{Gb4 Bb4 Db5} / / / | / |\n",
			messages: [],
		});
	});

	test("a <key> with no <fifths> is not read and keeps the respelling", () => {
		const keyless = "<key><key-step>B</key-step><key-alter>-1</key-alter></key>";
		const measures =
			measure(1, first(key(-9)), harmony("B", -2) + SLASH) +
			measure(2, keyless, harmony("B", -2) + SLASH);
		expect(run(measures)).toEqual({ text: "key: A\n| A | % |\n", messages: [] });
	});

	test("a fifths that is not a whole number is read as before, nothing respelled", () => {
		// -8.5 has no tonic and is left out; 12.5 reads as C# (the base's arithmetic), both unchanged.
		expect(run(chords(key(-8.5), ["C", 0]))).toEqual({
			text: "| C |\n",
			messages: ["keys whose tonic a chart can't write left out in measure 1"],
		});
		expect(run(chords(key(12.5), ["C", 0]))).toEqual({ text: "key: C#\n| C |\n", messages: [] });
	});

	test("a key still unwritable after the step ends the respelling", () => {
		// Eb under A major would be D#; under a key left out it is read plainly again.
		const measures =
			measure(1, first(key(-9)), harmony("B", -2) + SLASH) +
			measure(2, key(-30), harmony("E", -1) + SLASH);
		expect(run(measures)).toEqual({
			text: "key: A\n| A | Eb |\n",
			messages: ["keys whose tonic a chart can't write left out in measure 2"],
		});
	});

	test("a note with both names past the octaves a chart writes keeps the nearer, left out", () => {
		// B#9 sounds C10: under G major C is the nearer name, and neither octave is written.
		const doc = score([
			{ id: "P1", name: "Alto Sax", measures: measure(1, first(key(13)), note("B", 1, 9, 4)) },
		]);
		expect(partOf(doc).measures[0]?.lines[0]?.[0]?.pitches).toEqual([
			{ name: "C", octave: 10, root: false },
		]);
	});

	test("a transposition with no <diatonic> respells its chords and notes the same way", () => {
		const noStep = "<transpose><chromatic>-9</chromatic></transpose>";
		expect(run(chords(key(-6) + noStep, ["G", -1], ["C", -1])).text).toBe("key: A\n| A | D |\n");
		const notes = note("G", -1, 4, 2) + note("C", -1, 5, 2);
		expect(run(measure(1, first(key(-6) + noStep), notes), "P1").text).toBe(
			"key: A\n| {A3} {D4} |\n",
		);
	});

	test("an <octave-change> moves the respelled notes' octave too", () => {
		// A baritone sax: an alto an octave lower.
		const BARI =
			"<transpose><diatonic>-5</diatonic><chromatic>-9</chromatic><octave-change>-1</octave-change></transpose>";
		const notes = note("G", -1, 4, 2) + note("C", -1, 5, 2);
		expect(run(measure(1, first(key(-6) + BARI), notes), "P1").text).toBe(
			"key: A\n| {A2} {D3} |\n",
		);
	});

	test("a key still past one sharp or flat after one step stays left out, nothing respelled", () => {
		const LEFT = "keys whose tonic a chart can't write left out in measure 1";
		for (const fifths of [26, -21, 100_000_000, -100_000_000])
			expect(run(chords(key(fifths), ["C", 0]))).toEqual({ text: "| C |\n", messages: [LEFT] });
	});
});
