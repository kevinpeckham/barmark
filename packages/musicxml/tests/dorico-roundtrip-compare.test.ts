/**
 * scripts/dorico-roundtrip-compare.ts, the comparison behind
 * scripts/dorico-roundtrip.ts (a chart against the chart that came back
 * from Dorico), on hand-written charts standing for what came back. Here
 * because the root `bun test` runs packages/ only.
 */
import { describe, expect, test } from "bun:test";
import { parseChart } from "barmark";
import { ROUNDTRIP_CHARTS } from "../../../scripts/dorico-roundtrip-charts.js";
import {
	compareCharts,
	type Difference,
	formatReport,
} from "../../../scripts/dorico-roundtrip-compare.js";
import { exampleCharts } from "../../../scripts/dorico-run.js";
import { exportMusicXml, importMusicXml } from "../src/index.js";
import { played } from "./import/played.js";

const back = (
	text: string,
	diagnostics: { severity: "error" | "warning"; message: string }[] = [],
) => ({
	text,
	diagnostics,
});
const of = (ds: Difference[], category: string) => ds.filter((d) => d.category === category);

const HEAD = "# Song\nkey: G, time: 4/4, tempo: 100\n";

describe("compareCharts", () => {
	test("the same chart: everything kept, plays the same", () => {
		const text = `${HEAD}\n## Verse\n| G | C | D7 | G |\n`;
		const r = compareCharts("same", text, back(text));
		expect(r.playsTheSame).toBe(true);
		expect(r.bars).toEqual({ was: 4, now: 4 });
		expect([...r.changed, ...r.lost, ...r.added, ...r.respelled]).toEqual([]);
		expect(r.kept.chords).toBe(4);
		expect(r.kept.bars).toBe(4);
		expect(r.kept.sections).toBe(1);
	});

	test("a respelled chord is the same chord: a note, not a change", () => {
		const r = compareCharts("spell", `${HEAD}| G | D7(b9) |\n`, back(`${HEAD}| G | D7(addb9) |\n`));
		// The parser reads both as D7(b9): the printed spelling is the same.
		expect(r.changed).toEqual([]);
		const r2 = compareCharts("spell", `${HEAD}| G | Gb |\n`, back(`${HEAD}| G | F# |\n`));
		expect(r2.changed).toEqual([]);
		expect(r2.respelled).toEqual([
			{
				category: "chords",
				bar: 2,
				was: "Gb",
				now: "F#",
				known: "Dorico names a chord from its kind and degrees",
			},
		]);
		// Same notes, same bass: it plays the same.
		expect(r2.playsTheSame).toBe(true);
	});

	test("our own round trip (no Dorico) names no Dorico behaviour", () => {
		const r = compareCharts("spell", `${HEAD}| G | Gb |\n`, back(`${HEAD}| G | F# |\n`), {
			dorico: false,
		});
		expect(r.respelled).toEqual([{ category: "chords", bar: 2, was: "Gb", now: "F#" }]);
	});

	test("a different chord is changed; a slash chord's bass counts", () => {
		const r = compareCharts("chords", `${HEAD}| C/E | Am |\n`, back(`${HEAD}| C | Am7 |\n`));
		expect(of(r.changed, "chords").map((d) => [d.bar, d.was, d.now])).toEqual([
			[1, "C/E", "C"],
			[2, "Am", "Am7"],
		]);
	});

	test("bars lost and their order: a pass lost, the bars after it kept", () => {
		const r = compareCharts(
			"x3",
			`${HEAD}|: G | C :| x3\n| D |\n`,
			back(`${HEAD}|: G | C :|\n| D |\n`),
		);
		expect(r.bars).toEqual({ was: 7, now: 5 });
		expect(r.playsTheSame).toBe(false);
		expect(of(r.lost, "structure")).toEqual([
			{
				category: "structure",
				bar: 2,
				was: "repeat x3 after bar 2",
				now: "",
				known: "Dorico neither reads nor writes a repeat's play count",
			},
		]);
		expect(of(r.added, "structure").map((d) => d.now)).toEqual(["repeat x2 after bar 2"]);
		// The third pass (bars 5 and 6) is lost; the closing D is there.
		expect(of(r.changed, "chords")).toEqual([]);
		expect(of(r.lost, "bars").map((d) => [d.bar, d.was])).toEqual([
			[5, "G"],
			[6, "C"],
		]);
		expect(r.kept.chords).toBe(5);
	});

	test("bars added where Dorico's jumps send the music, and the jumps moved", () => {
		const text = ROUNDTRIP_CHARTS.find(([n]) => n === "rt-ds-al-coda")?.[1] ?? "";
		// The chart that came back from Dorico (2026-12-08): each jump a bar late.
		const returned =
			"# Segno And Coda\nkey: C, tempo: 120\n| C | F |\n| Segno | Am | Dm |\n\n## To Coda\n| G7 | To Coda |\n| C |\n\n## Coda\nD.S. al Coda\n| Coda | F | D.S. al Coda |\n| C |\n";
		const r = compareCharts("rt-ds-al-coda", text, back(returned));
		expect(r.bars).toEqual({ was: 10, now: 12 });
		expect(of(r.added, "bars")).toEqual([
			{ category: "bars", bar: null, back: 7, was: "", now: "F" },
			{ category: "bars", bar: null, back: 10, was: "", now: "G7" },
		]);
		expect(of(r.changed, "chords")).toEqual([]);
		expect(of(r.changed, "structure").map((d) => [d.was, d.now])).toEqual([
			["To Coda after bar 4", "To Coda after bar 5"],
			["D.S. al Coda after bar 6", "D.S. al Coda after back bar 7"],
		]);
		expect(formatReport(r)).toContain("    To Coda after bar 4 moved to after bar 5");
	});

	test("a mark on the last bar is at the end, whichever identical bars were lost", () => {
		const r = compareCharts(
			"end",
			`${HEAD}|: G :| x3\n| G | ... |\n`,
			back(`${HEAD}|: G :|\n| G | ... |\n`),
		);
		expect(of(r.changed, "structure")).toEqual([]);
		// The fermata is kept; the repeat's count is what changed.
		expect(r.kept.structure).toBe(1);
	});

	test("a gradual tempo change is compared", () => {
		const r = compareCharts(
			"rit",
			"# S\nkey: C, time: 4/4, tempo: 120\n| C | F |\ntempo: rit. to 60\n| G | C |\n",
			back("# S\nkey: C, time: 4/4, tempo: 120\n| C | F | G | C |\n"),
		);
		expect(r.playsTheSame).toBe(false);
		expect(of(r.lost, "tempo").map((d) => [d.bar, d.was])).toEqual([[3, "120 rit. to 60"]]);
	});

	test("a melody line in a part after the first is compared", () => {
		const text = (note: string) =>
			`# P\npart: Gtr = Guitar\npart: Vox = Voice, instrument: voice\nkey: C, time: 4/4\n\nGtr     | C | G |\nVox     | C | G |\nVox.Mel | {C4} | ${note} |\n`;
		const r = compareCharts("lines", text("{D4}"), back(text("{E4}")));
		expect(of(r.changed, "lines").map((d) => [d.bar, d.was, d.now])).toEqual([
			[2, "Vox.Mel: {D4}", "Vox.Mel: {E4}"],
		]);
		expect(r.playsTheSame).toBe(false);
	});

	test("key, meter and tempo are compared where they change", () => {
		const r = compareCharts(
			"kmt",
			"# S\nkey: C, time: 4/4, tempo: 120\n| C | G |\nkey: Eb, time: 3/4, tempo: 90\n| Eb | Bb |\n",
			back("# S\nkey: C, time: 4/4, tempo: 120\n| C | G |\nkey: Eb, time: 3/4\n| Eb | Bb |\n"),
		);
		expect(r.kept.key).toBe(2);
		expect(r.kept.meter).toBe(2);
		expect(r.kept.tempo).toBe(1);
		expect(of(r.lost, "tempo")).toEqual([{ category: "tempo", bar: 3, was: "90", now: "" }]);
	});

	test("section names, a dropped article known", () => {
		const r = compareCharts(
			"sections",
			`${HEAD}\n## A section\n| G |\n\n## Chorus\n| C |\n`,
			back(`${HEAD}\n## section\n| G |\n\n| C |\n`),
		);
		expect(of(r.changed, "sections")).toEqual([
			{
				category: "sections",
				bar: 1,
				was: "A section",
				now: "section",
				known: 'Dorico drops a leading "a" from text',
			},
		]);
		expect(of(r.lost, "sections").map((d) => d.was)).toEqual(["Chorus"]);
	});

	test("sections are matched by their first bar: one lost heading is one difference", () => {
		const r = compareCharts(
			"sections",
			`${HEAD}\n## Intro\n| G |\n\n## Verse (Triads)\n| C |\n\n## Outro\n| D |\n`,
			back(`${HEAD}\n## Intro\n| G |\n| C |\n\n## Outro\n| D |\n`),
		);
		expect(r.kept.sections).toBe(2);
		expect([...r.changed, ...r.lost, ...r.added].filter((d) => d.category === "sections")).toEqual([
			{ category: "sections", bar: 2, was: "Verse (Triads)", now: "" },
		]);
	});

	test("the feel is compared where it changes", () => {
		const r = compareCharts(
			"feel",
			"# S\nkey: F, time: 4/4, tempo: 120, feel: swing\n| F7 | Bb7 |\n",
			back("# S\nkey: F, time: 4/4, tempo: 120\n| F7 | Bb7 |\n"),
		);
		expect(of(r.changed, "feel")).toEqual([
			{ category: "feel", bar: 1, was: "swing", now: "straight" },
		]);
	});

	test("a replayed section counts as a replay", () => {
		const text = `${HEAD}\n## Verse\n| G | C |\n\n## Verse\n`;
		const written = `${HEAD}\n## Verse\n| G | C |\n\n## Verse\n| G | C |\n`;
		const r = compareCharts("replay", text, back(written));
		expect(r.playsTheSame).toBe(true);
		expect(of(r.changed, "sections")).toEqual([
			{ category: "sections", bar: 3, was: "Verse (replay)", now: "Verse" },
		]);
	});

	test("repeats, endings and jumps", () => {
		const text = `${HEAD}|: G |\n|1 C :|\n|2 D |\n| Segno | G | To Coda | C | D.S. al Coda |\n| Coda | G |\n`;
		const r = compareCharts("structure", text, back(text));
		expect(r.kept.structure).toBe(7);
		const lost = compareCharts(
			"structure",
			text,
			back(`${HEAD}|: G |\n|1 C :|\n|2 D |\n| G | C | G |\n`),
		);
		expect(of(lost.lost, "structure").map((d) => d.was)).toEqual([
			"Segno before bar 7",
			"To Coda after bar 5",
			"D.S. al Coda after bar 6",
			"Coda before bar 8",
		]);
	});

	test("lyrics by verse", () => {
		const text = (two: string) =>
			`# L\npart: Vox = Voice, instrument: voice\nkey: C, time: 3/4\n\nVox       | C | G |\nVox.Mel   | {C4} / {E4} | {G4} / / |\nlyrics 1: | Sing / a | song / / |\nlyrics 2: | ${two} |\n`;
		const r = compareCharts(
			"lyrics",
			text("Hear / the | bells / /"),
			back(text("Hear / a | bells / /")),
		);
		expect(r.kept.lyrics).toBe(3);
		expect(of(r.changed, "lyrics")).toEqual([
			{ category: "lyrics", bar: 1, was: "2: Hear the", now: "2: Hear a" },
		]);
	});

	test("a verse that sings nothing in a bar is not a lyric", () => {
		const text = (verse: string) =>
			`# L\npart: Vox = Voice, instrument: voice\nkey: C, time: 3/4\n\nVox       | C | G |\nVox.Mel   | {C4} / {E4} | {G4} / / |\nlyrics 1: | Sing / a | ${verse} |\n`;
		const r = compareCharts("lyrics", text("-- / /"), back(text("song / /")));
		expect(of(r.added, "lyrics")).toEqual([
			{ category: "lyrics", bar: 2, was: "", now: "1: song" },
		]);
		expect(of(r.lost, "lyrics")).toEqual([]);
	});

	test("one part's chords on every part is Dorico's", () => {
		const text = (pno: string) =>
			`# P\npart: Gtr = Guitar\npart: Pno = Piano\nkey: G, time: 4/4\n\nGtr | G | C |\nPno | ${pno} |\n`;
		const r = compareCharts("parts", text("G/B | Am7"), back(text("G | C")));
		expect(r.kept.parts).toBe(2);
		expect(of(r.changed, "parts")).toEqual([
			{
				category: "parts",
				bar: 1,
				was: "Pno: G/B",
				now: "Pno: G",
				known: "Dorico puts one part's chord symbols on every part",
			},
			{
				category: "parts",
				bar: 2,
				was: "Pno: Am7",
				now: "Pno: C",
				known: "Dorico puts one part's chord symbols on every part",
			},
		]);
	});

	test("a part lost", () => {
		const r = compareCharts(
			"parts",
			"# P\npart: Gtr = Guitar\npart: Pno = Piano\n\nGtr | G |\nPno | C |\n",
			back("# P\npart: Gtr = Guitar\n\n| G |\n"),
		);
		expect(of(r.lost, "parts").map((d) => d.was)).toEqual(["Pno = Piano", "Pno: C"]);
	});

	test("words: jump marks Dorico writes again are known", () => {
		const r = compareCharts(
			"words",
			`${HEAD}| G | C |\n`,
			back(`${HEAD}| G | "D.S. al Coda" C |\n`),
		);
		expect(of(r.added, "text")).toEqual([
			{
				category: "text",
				bar: 2,
				was: "",
				now: '"D.S. al Coda"',
				known: "Dorico draws jump marks from <sound> and writes their words again",
			},
		]);
	});

	test("the import's diagnostics are carried", () => {
		const r = compareCharts(
			"diag",
			`${HEAD}| G |\n`,
			back(`${HEAD}| G |\n`, [{ severity: "warning", message: "a chord symbol was dropped" }]),
		);
		expect(r.diagnostics).toEqual(["warning: a chord symbol was dropped"]);
	});

	test("nothing came back: an error, nothing compared", () => {
		const r = compareCharts(
			"empty",
			`${HEAD}| G |\n`,
			back("", [{ severity: "error", message: "not MusicXML" }]),
		);
		expect(r.error).toBe("the import wrote no chart: not MusicXML");
		expect(r.bars).toEqual({ was: 1, now: 0 });
	});
});

describe("formatReport", () => {
	test("kept, changed, lost and added by category, Dorico's known behaviours marked", () => {
		const text =
			"# P\npart: Gtr = Guitar\npart: Pno = Piano\nkey: G, time: 4/4\n\nGtr | G | C |\nPno | G/B | Am7 |\n";
		const r = compareCharts(
			"parts",
			text,
			back(
				"# P\npart: Gtr = Guitar\npart: Pno = Piano\nkey: G, time: 4/4\n\nGtr | G | C |\nPno | G | C |\n",
			),
		);
		const out = formatReport(r);
		expect(out.split("\n")[0]).toBe("parts: 2 played bars, 2 back; plays differently");
		expect(out).toContain("  parts: 2 kept, 2 changed, 0 lost, 0 added");
		expect(out).toContain(
			"    bar 1: Pno: G/B became Pno: G (Dorico puts one part's chord symbols on every part)",
		);
	});

	test("a difference our own round trip also shows is marked as ours", () => {
		const r = compareCharts("x", `${HEAD}| G | Am |\n`, back(`${HEAD}| G | Am7 |\n`));
		const out = formatReport(r, r);
		expect(out).toContain("    bar 2: Am became Am7 [also without Dorico]");
	});

	test("an import diagnostic our own round trip also gives is marked as ours", () => {
		const w = [{ severity: "warning" as const, message: "accents and articulations left out" }];
		const r = compareCharts("d", `${HEAD}| G |\n`, back(`${HEAD}| G |\n`, w));
		expect(formatReport(r, r)).toContain(
			"    warning: accents and articulations left out [also without Dorico]",
		);
	});

	test("an error is reported alone", () => {
		const r = compareCharts(
			"e",
			`${HEAD}| G |\n`,
			back("", [{ severity: "error", message: "bad" }]),
		);
		expect(formatReport(r)).toBe("e: 1 played bar, 0 back\n  the import wrote no chart: bad");
	});
});

/** The headline and the list agree: "plays differently" lists a difference, "plays the same" lists no played one. */
function expectHonest(r: ReturnType<typeof compareCharts>) {
	const played = new Set(["bars", "chords", "lines", "key", "meter", "tempo", "feel", "sections"]);
	const all = [...r.changed, ...r.lost, ...r.added];
	if (!r.playsTheSame) expect(all.length, `${r.name} plays differently`).toBeGreaterThan(0);
	else
		expect(
			all.filter((d) => played.has(d.category) || (d.category === "parts" && d.bar !== null)),
			`${r.name} plays the same`,
		).toEqual([]);
}

describe("the headline and the list agree", () => {
	const constructed: [string, string, string][] = [
		["respelled", `${HEAD}| G | Gb |\n`, `${HEAD}| G | F# |\n`],
		["changed", `${HEAD}| C/E | Am |\n`, `${HEAD}| C | Am7 |\n`],
		["x3", `${HEAD}|: G | C :| x3\n| D |\n`, `${HEAD}|: G | C :|\n| D |\n`],
		["feel", `${HEAD}feel: swing\n| G |\n`, `${HEAD}| G |\n`],
		["rit", `${HEAD}| G |\ntempo: rit.\n| C |\n`, `${HEAD}| G | C |\n`],
		["words", `${HEAD}| G | C |\n`, `${HEAD}| G | "x" C |\n`],
	];
	test.each(constructed)("%s", (name, was, now) =>
		expectHonest(compareCharts(name, was, back(now))),
	);
	test.each([...exampleCharts(), ...ROUNDTRIP_CHARTS])(
		"%s against itself and our own round trip",
		(name, text) => {
			expectHonest(compareCharts(name, text, back(text)));
			const e = exportMusicXml(text);
			if (e.ok) expectHonest(compareCharts(name, text, importMusicXml(e.xml)));
		},
	);
});

describe("the round-trip charts", () => {
	test.each(ROUNDTRIP_CHARTS)("%s parses cleanly and survives our own round trip", (_n, text) => {
		expect(parseChart(text).diagnostics).toEqual([]);
		const e = exportMusicXml(text);
		if (!e.ok) throw new Error(e.diagnostics.map((d) => d.message).join("; "));
		const b = importMusicXml(e.xml);
		expect(played(b.text)).toEqual(played(text));
		const r = compareCharts("self", text, b);
		expect([...r.changed, ...r.lost, ...r.added, ...r.respelled]).toEqual([]);
	});
});
