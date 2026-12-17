/** The yardstick: every corpus chart without rhythm figures plays the same after export and import, its text lines where they were. */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { parseChart, printChart } from "barmark";
import { exportMusicXml, importMusicXml } from "../../src/index.js";
import { corpus, examples, NESTED } from "../charts.js";
import { sounding } from "../sounding.js";
import { played, texts, usesRhythmFigures } from "./played.js";

const inScope = corpus().filter(([, t]) => !usesRhythmFigures(parseChart(t)));

test("the examples and the export's three-part chart are in scope", () => {
	expect(inScope.map(([name]) => name)).toEqual(
		expect.arrayContaining([
			"morning-song.chart.md",
			"peaceful-dreams.chart.md",
			"three-parts.chart.md",
		]),
	);
});

test.each(inScope)("%s plays the same after export and import", (_name, text) => {
	const exported = exportMusicXml(text);
	if (!exported.ok) throw new Error(exported.diagnostics.map((d) => d.message).join("; "));
	const back = importMusicXml(exported.xml);
	expect(back.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
	expect(played(back.text)).toEqual(played(text));
	expect(texts(back.text)).toEqual(texts(text));
	expect(printChart(back.text)).toBe(back.text);
});

/** The chart after export and import. */
function roundTrip(text: string): string {
	const exported = exportMusicXml(text);
	if (!exported.ok) throw new Error(exported.diagnostics.map((d) => d.message).join("; "));
	return importMusicXml(exported.xml).text;
}

describe("text lines stay where they were (issue #173)", () => {
	test("text before the first heading stays above it", () => {
		const text = "title: Lead Sheet Test\nkey: G\n\n## Verse\n| G | C |\n";
		const back = roundTrip(text);
		expect(texts(back)).toEqual([
			{ occurrence: 0, section: null, place: "alone", text: "title: Lead Sheet Test" },
		]);
		expect(back.indexOf("title: Lead Sheet Test")).toBeLessThan(back.indexOf("## Verse"));
	});
	test("text at a section's foot stays in that section", () => {
		const text = "# T\n\n## Verse\n| G | C |\nWatch\n\n## Chorus\n| D | G |\n";
		expect(roundTrip(text)).toBe(text);
	});
	test("text after the last bar stays at the end", () => {
		const text = "# T\n\n## Verse\n| G | C |\nFine\n";
		expect(roundTrip(text)).toBe(text);
	});
	test.each([
		["first section written out", "intro\n\n## Verse x2\n|: G | C :|\n| D |\n\n## Chorus\n| D |\n"],
		[
			"first section written out, two parts",
			"part: A = Alpha\npart: B = Beta\n\nintro\n\n## Verse x2\nA |: G | C :|\nB |: {G2} | {C3} :|\nA | D |\nB | {D3} |\n\n## Chorus\nA | D |\nB | {D3} |\n",
		],
		[
			"first section written out, then a jump",
			"intro\n\n## Verse x2\n|: G | C :|\n| D |\n\n## Chorus\n| D | D.C. |\n",
		],
		[
			"a written-out section's foot",
			"# T\n\n## Verse x2\n|: G | C :|\n| D |\nWatch\n\n## Chorus\n| D | G |\n",
		],
		[
			"two parts that agree, imported as one line",
			"part: A = Alpha\npart: B = Beta\n\n## Verse\nA | G | C |\nB | G | C |\nmid\nA | D |\nB | D |\nWatch\n\n## Chorus\nA | D |\nB | D |\n",
		],
	])("%s: text lines stay where they were", (_name, text) => {
		const back = roundTrip(text);
		expect(texts(back)).toEqual(texts(text));
		expect(texts(text).length).toBeGreaterThan(0);
	});
});

describe("the texts() yardstick", () => {
	test("sees text move from a replay heading's foot", () => {
		const moved = texts(
			"## Chorus\n| D | G |\n\n## Verse\n| G | C |\n\n## Chorus x2\nfoot\n| D | G |\n",
		);
		const there = texts(
			"## Chorus\n| D | G |\n\n## Verse\n| G | C |\n\n## Chorus x2\nfoot\n\n## Outro",
		);
		expect(moved).not.toEqual(there);
	});
	test("a line among a section's bars, before them and after them", () => {
		expect(texts("a\n## V\nb\n| G |\nc\n| C |\nd\n## W\n| D |").map((t) => t.place)).toEqual([
			"alone",
			"before",
			1,
			"after",
		]);
	});
});

const importFixtures = readdirSync(new URL("../fixtures/import/", import.meta.url))
	.filter((f) => f.endsWith(".chart.md"))
	.map((f): [string, string] => [
		f,
		readFileSync(new URL(`../fixtures/import/${f}`, import.meta.url), "utf8"),
	]);

test.each(importFixtures)(
	"%s keeps its text lines in place after export and import",
	(_name, text) => {
		expect(texts(roundTrip(text))).toEqual(texts(text));
	},
);

// Known limit: the import writes a replay heading with `x2` out as a section
// of its own bars (`## Chorus` then `| D | G | D | G |`), so its text, alone
// under the heading, comes back before those bars. Where it lands is right;
// the replay itself isn't recovered.
test.todo("a replay heading's own text after it stays there", () => {
	const text =
		"## Chorus\n| D | G |\n\n## Verse\n| G | C |\n\n## Chorus x2\nfoot\n\n## Outro\n| G |\n";
	expect(texts(roundTrip(text))).toEqual(texts(text));
});

test.each(NESTED)("a repeat inside a repeat plays the same after export and import: %p", (text) => {
	expect(played(roundTrip(text))).toEqual(played(text));
});

test.each([
	[
		"after bars no pass plays",
		"## A x2\n|: C | D :|\n## B\n| E | Fine |\n| F | D.C. al Fine |\nmid\n| G |\nwatch\n",
	],
	[
		"under a replay no pass plays",
		"## A\n| C | Fine |\n|: D | E :|\n| D.C. al Fine |\n## A\nwatch\n",
	],
	[
		"before later text, after bars no pass plays",
		"|: C | To Coda | F :|\n| D.C. al Coda |\n### unplayed\n| Am |\n\n## Coda\n| Coda | C |\n### end\n",
	],
	[
		"before later text, imported in played order",
		"| Am | To Coda |\n| D.C. al Coda |\n\n## Verse x2\n| E7 |\n| G7 | x3\nplay softly\n\n## Coda\n| Coda | Em |\n### end\n",
	],
	[
		"in a section no pass plays, imported in played order",
		"| Am | To Coda |\n| D.C. al Coda |\n\n## Verse x2\n| E7 |\n| G7 | x3\nplay softly\n\n## Coda\n| Coda | Em |\n",
	],
	[
		"under a replay, after a repeat holding one with the jump inside it",
		"## Intro\n|: G7 | x2\n| Em | Segno |\n| D.S. |\n| Em | Am :|\n\n## Intro\nwatch\n",
	],
	["among a repeated section's bars", "## V x2\n| E7 | Fine | D.C. al Fine | x3\nwatch\n| E7 |\n"],
	[
		"after a repeat holding one, through a jump",
		"|: E7 | To Coda | x2\n| G7 | D.C. al Coda | E7 :|\n### hits\n| Coda | Dm |\n",
	],
])("a chart written in play order keeps its text lines %s", (_name, text) => {
	expect(texts(roundTrip(text)).map((t) => t.text)).toEqual(texts(text).map((t) => t.text));
});

test.each([
	["after the last bar", "| C |\nhi\nhi\n"],
	["before the first bar", "hi\nhi\n| C |\n"],
	[
		"among bars, two parts",
		"part: A = Alpha\npart: B = Beta\nA | C |\nB | D |\nhi\nhi\nA | E |\nB | F |\n",
	],
])("a text line written twice comes back twice: %s", (_name, text) => {
	expect(roundTrip(text)).toBe(text);
});

// The import's self-check called a bar the file itself never plays an
// importer bug ("written bar 3 (measure 3) never plays").
test.each([
	["after a D.C. al Fine", "| C | G | Fine |\n| D.C. al Fine |\n\n## Unused\n| F | G |\n"],
	[
		"between a To Coda's jump and the Coda",
		"## Intro\n| C | G |\n\n## Verse\n| Segno | Am | To Coda |\n\n## Chorus\n| F | D.S. al Coda |\n\n## Bridge x2\n| E |\n\n## Coda\n| Coda | G7 |\n",
	],
	// A Segno and a To Coda with no bar between them: the export flipped their
	// order, so the import dropped them and bar B played.
	[
		"skipped by a To Coda right after its Segno",
		"| Segno | To Coda |\n## Chorus\n| D.S. al Coda | B |\n| Coda | F#m |\n",
	],
	// A D.C. al Coda straight after a Coda: written with its signs, as before.
	[
		"after a jump straight after a Coda",
		"| A | To Coda |\n## A\n| B | D | Coda | D.C. al Coda |\nsome text\n| % |\n",
	],
	[
		"after a D.S. al Coda straight after its Segno",
		"| C | Segno | D.S. al Coda | D | To Coda | E |\n| Coda | F |\n",
	],
	["after a D.C. in a repeated section", "## A x2\n| D.C. | C |\n"],
	["after a D.S. after its Segno in a repeated section", "## A x2\n| C | Segno | D.S. | D |\n"],
	["after a D.S. at the end of a repeated section", "## A x3\n| C | Segno | D.S. |\n"],
	// The file's play order runs past `playedOrder`'s cap, so the import can't
	// tell which bars it reaches: no bar is reported as never played.
	[
		"in a file whose play order is too long to work out",
		"| C | x100\n| D | Fine |\n| E | D.C. al Fine |\n\n## Unused\n| F |\n",
	],
])("a bar no pass plays is no importer bug: %s", (_name, text) => {
	const exported = exportMusicXml(text);
	if (!exported.ok) throw new Error(exported.diagnostics.map((d) => d.message).join("; "));
	const back = importMusicXml(exported.xml);
	expect(back.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
	expect(played(back.text)).toEqual(played(text));
});

// A D.S. back into an earlier section, in a chart the import writes out in
// played order (here, for the repeated section the To Coda skips): the
// return's bars came back under the section the jump was in.
test("a jump back into an earlier section names it again, imported in played order", () => {
	const text =
		"## Intro\n| C |\n| Segno | Am | To Coda |\n\n## Chorus\n| F | D.S. al Coda |\n\n## Bridge x2\n| G |\n| E | x3\n\n## Coda\n| Coda | Dm |\n";
	const exported = exportMusicXml(text);
	if (!exported.ok) throw new Error(exported.diagnostics.map((d) => d.message).join("; "));
	const r = importMusicXml(exported.xml);
	expect(r.diagnostics.map((d) => d.message)).toContain(
		"repeats, endings or jumps barmark can't hold as written; bars written out in played order",
	);
	expect(played(r.text)).toEqual(played(text));
});

// The owner's decision (2026-12-02): the `part:` lines survive the import
// whenever the file has two or more parts, or one part with a known instrument.
test.each([
	[
		"two parts playing the same chords",
		"part: G1 = Guitar 1, instrument: acoustic guitar\npart: G2 = Guitar 2, instrument: acoustic guitar\n| C | G |\n",
	],
	["two parts with no instrument named", "part: A = Alpha\npart: B = Beta\n| C | G |\n"],
	[
		"one part with an instrument",
		"part: Fl = Flute, instrument: flute\nFl | {C5} {D5} {E5} {F5} | {G5} |\n",
	],
])("the parts survive the round trip: %s", (_name, text) => {
	const back = roundTrip(text);
	expect(parseChart(back).parts).toEqual(parseChart(text).parts);
	expect(played(back)).toEqual(played(text));
});

test("a lone part with no instrument barmark knows writes no part: line", () => {
	expect(roundTrip("part: A = Alpha\n| C | G |\n")).toBe("| C | G |\n");
});

// The owner's decision (2026-12-02): the export marks a keyboard that writes its hands
// as lines (`<?barmark lines?>`), so the import keeps them apart even where the left
// hand's rhythm fits the right hand's; a one-line voiced keyboard still comes back one line.
test.each([
	[
		"a piano",
		"part: Pno = Piano, instrument: piano\nPno.RH | G{B3 D4 G4} | C{C4 E4 G4} |\nPno.LH | {G2}        | {C3}        |\n",
	],
	[
		"a keyboard by its name, beside a bass",
		"part: Pno = Piano\npart: Bs = Bass\nPno.RH | G{B3 D4 G4} | C{C4 E4 G4} |\nPno.LH | {G2}        | {C3}        |\nBs     | {G1}        | {C2}        |\n",
	],
	[
		"one voiced line",
		"part: Pno = Piano, instrument: piano\n| G{G2 B3 D4 G4} | C{C3 C4 E4 G4} |\n",
	],
])("a keyboard's lines survive the round trip: %s", (_name, text) => {
	const back = roundTrip(text);
	expect(played(back)).toEqual(played(text));
	expect(back).toBe(
		printChart(text).replace("part: Pno = Piano\n", "part: Pno = Piano, instrument: piano\n"),
	);
});

// The owner's decision (2026-12-02): a one-staff part's melody line beside its chords is
// marked (`<?barmark melody?>`), so it comes back as the two lines, not as chords voiced
// with the melody's notes.
test.each([
	[
		"alone",
		"part: Fl = Flute, instrument: flute\nFl     | C                   | G    |\nFl.Mel | {C5} {D5} {E5} {F5} | {G5} |\n",
	],
	[
		"beside a bass",
		"part: Fl = Flute, instrument: flute\npart: Bs = Bass\nFl     | C                   | G D    |\nFl.Mel | {C5} {D5} {E5} {F5} | {G5} / |\nBs     | {C2}                | {G1}   |\n",
	],
])("a melody beside its chords survives the round trip: %s", (_name, text) => {
	const back = roundTrip(text);
	expect(played(back)).toEqual(played(text));
	expect(back).toBe(printChart(text));
});

test("a melody that rests a bar: that bar comes back as the chords alone, sounding the same", () => {
	const text =
		"part: Fl = Flute, instrument: flute\nFl     | C    | G    | F  |\nFl.Mel | {C5} | {G5} | -- |\n";
	const back = roundTrip(text);
	// A named line not written in a system rests there (grammar 7.6).
	expect(back).toBe(
		"part: Fl = Flute, instrument: flute\nFl     | C    | G    |\nFl.Mel | {C5} | {G5} |\n| F |\n",
	);
	const sounds = (chart: string) => {
		const r = exportMusicXml(chart);
		if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("; "));
		return sounding(r.xml);
	};
	expect(sounds(back)).toEqual(sounds(text));
});

test("a voiced line with no melody mark still comes back voiced", () => {
	const text = "part: Fl = Flute, instrument: flute\n| C{C5} {D5} {E5} {F5} | G{G5} |\n";
	expect(roundTrip(text)).toBe(text);
});

/** Each part's staff count and MIDI program, as the export writes them. */
function staffing(xml: string) {
	const programs = (xml.match(/<score-part [\s\S]*?<\/score-part>/g) ?? []).map(
		(sp) => /<midi-program>(\d+)<\/midi-program>/.exec(sp)?.[1] ?? null,
	);
	return xml
		.split('<part id="')
		.slice(1)
		.map((part, i) => [Number(/<staves>(\d+)<\/staves>/.exec(part)?.[1] ?? 1), programs[i]]);
}

/** The export, then the export of the chart its import gives back. */
function twice(text: string): [string, string] {
	const first = exportMusicXml(text);
	if (!first.ok) throw new Error(first.diagnostics.map((d) => d.message).join("; "));
	const again = exportMusicXml(importMusicXml(first.xml).text);
	if (!again.ok) throw new Error(again.diagnostics.map((d) => d.message).join("; "));
	return [first.xml, again.xml];
}

// The owner's ruling (2026-12-02): a one-staff part whose instrument its name alone already
// gives comes back without `instrument:`, so it exports again on the same staves, same sound.
test.each([
	...examples,
	[
		"a voiced piano line beside a bass",
		"part: Pno = Piano\npart: Bs = Bass\nPno | G{G2 B3 D4 G4} | C{C3 C4 E4 G4} |\nBs  | {G1}           | {C2}           |\n",
	],
])("%s: the staves and sounds survive export, import and export", (_name, text) => {
	const [first, again] = twice(text);
	expect(staffing(again)).toEqual(staffing(first));
});

test("Morning Song's piano comes back named, not declared: one staff again", () => {
	const morning = examples.find(([name]) => name === "morning-song.chart.md")?.[1] ?? "";
	const back = roundTrip(morning);
	expect(back).toContain("part: Pno = Piano\n");
	expect(staffing(twice(morning)[1])).toEqual([
		[1, "28"],
		[1, "1"],
	]);
});

// A part mark is read only as the export writes it: `<?barmark melody off?>` is not the mark.
test.each([
	["the exact mark", "<?barmark melody?>", "Fl.Mel"],
	["other words after it", "<?barmark melody off?>", null],
])("the melody mark is read exactly: %s", (_name, pi, line) => {
	const text =
		"part: Fl = Flute, instrument: flute\nFl     | C                   | G    |\nFl.Mel | {C5} {D5} {E5} {F5} | {G5} |\n";
	const r = exportMusicXml(text);
	if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("; "));
	expect(r.xml).toContain("<?barmark melody?>");
	const back = importMusicXml(r.xml.replace("<?barmark melody?>", pi)).text;
	if (line) expect(back).toContain(line);
	else expect(back).not.toContain(".Mel");
});
