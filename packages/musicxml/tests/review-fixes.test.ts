import { describe, expect, test } from "bun:test";
import { exportMusicXml } from "../src/index.js";
import { measures, xmlOf } from "./helpers.js";
import { expected, play } from "./play.js";
import { validate } from "./schema.js";

const plays = (text: string) => {
	const xml = xmlOf(text);
	expect(play(xml)).toEqual(expected(text));
	return xml;
};

describe("a repeated section holding repeats", () => {
	test("with a D.S. through it, the chart is written out in play order", () => {
		plays(
			"## Verse\n| Segno | G | C |\n## Chorus x2\n|: D | G :|\n| C | To Coda |\n## Bridge\n| E | D.S. al Coda |\n## Coda\n| Coda | G |",
		);
		plays(
			"## A x2\n|: Segno | C :|\n| D | To Coda |\n## B\n| E | D.S. al Coda |\n## Coda\n| Coda | F |",
		);
		plays("## A x2\n|: C :|\n| D | Fine |\n## B\n| E | D.C. al Fine |");
		plays("| Segno | G |\n## A x2\n|: C :|\n| D |\n## B\n| E | D.S. |");
	});
	test("keeps its text lines, rehearsal marks and fermatas", () => {
		const xml = plays(
			"## Chorus x2\nla la la\n|: C | D :|\n### note here\n| @X | E | ... |\n## Out\n| G |",
		);
		expect(xml).toContain("<words>la la la</words>");
		expect(xml).toContain("note here</words>");
		expect(xml.match(/<rehearsal>X<\/rehearsal>/g)?.length).toBeGreaterThan(0);
		expect(xml).toContain("<fermata/>");
	});
	test("a replay keeps its rehearsal marks and fermatas", () => {
		const xml = plays("## A\n| @X | C | ... |\n## B\n| E |\n## A");
		expect(xml.match(/<rehearsal>X<\/rehearsal>/g)).toHaveLength(2);
		expect(xml.match(/<fermata\/>/g)).toHaveLength(2);
	});
});

// A Segno or Coda waits for the next measure and a To Coda, Fine or jump
// goes on the last, so with no bar between them their order flipped: the
// D.S. landed past the To Coda and played a bar barmark never plays.
describe("a Segno or Coda with no bar between it and a To Coda, Fine or jump", () => {
	test.each([
		[
			"a line of signs alone",
			"| C |\n| Segno | To Coda |\n## Chorus\n| D.S. al Coda | B |\n| Coda | F#m |",
		],
		[
			"before the chart's first bar",
			"| Segno | To Coda |\n## Chorus\n| D.S. al Coda | B |\n| Coda | F#m |",
		],
		["at a line's end", "| C | Segno | To Coda |\n| D.S. al Coda | B |\n| Coda | F#m |"],
		["a Fine before the first bar, a D.C. back to it", "| Fine |\n| C | D.C. al Fine |"],
		[
			"a To Coda before the first bar, a D.C. back to it",
			"| To Coda |\n| C | D.C. al Coda |\n| Coda | F |",
		],
		["a D.C. in a repeated section", "## A x2\n| D.C. | C |"],
		["a D.S. after its Segno in a repeated section", "## A x2\n| C | Segno | D.S. | D |"],
		["a D.S. at the end of a repeated section", "## A x3\n| C | Segno | D.S. |"],
		[
			"a D.S. al Coda straight after its Segno, a To Coda later",
			"| C | Segno | D.S. al Coda | D | To Coda | E |\n| Coda | F |",
		],
	])("plays as barmark plays it: %s", (_name, text) => {
		plays(text);
	});

	// Written out only where the file's order would be wrong: a jump is taken
	// on the forward pass, before anything lands on a Coda waiting before it,
	// and a D.S. that lands on the next bar changes nothing when no Fine, To
	// Coda or repeat follows. Each of these played and round-tripped with its
	// signs before the fix above, and keeps them.
	test.each([
		[
			"a D.C. al Coda after a waiting Coda",
			"| A | To Coda |\n| B | D | Coda | D.C. al Coda |\n| E |\n",
		],
		[
			"a D.S. straight after its Segno, nothing after it",
			"## A\n| D |\n| Segno |\nsome text\n| D.S. | C G | % |\n",
		],
		[
			"a To Coda before the first bar, never reached",
			"| To Coda |\n| C |\n| Segno | D.S. al Coda | % | F | Coda | % |\n",
		],
		[
			"a D.S. al Fine after its Segno, the Fine before it",
			"| Fine | A | C G |\n## A\n| Segno | D.S. al Fine | G | G |\n## B\n| % |\n",
		],
		[
			"a D.S. after its Segno, then a replay of a section with no stop or repeat",
			"## A\n| [2/4] Dm | C |\n| E |\n## B\n| G | % | Segno | D.S. |\nsome text\n| Am | C |\n## A\n## C2\n| % |\n",
		],
		[
			"a D.S. al Fine after its Segno, the Fine the chart's last cell",
			"time: 3/4\n## A\n| C | C | E | Segno | D.S. al Fine | A | G | Am | Am |\n## B\n| % | Fine |\n",
		],
	])("keeps its signs: %s", (_name, text) => {
		expect(plays(text)).toMatch(/dacapo=|dalsegno=/);
	});
});

describe("pushes the giver can't simply shorten", () => {
	test("after a group whose last member is just the push's length, the push stays on the beat, marked", () => {
		// Taking the whole member would drop its written chord.
		for (const text of ["| C_D_E_F_G_A_B_C | <D |", "| C_D_E_F_G_A_B_C <<D |"]) {
			const xml = plays(text);
			expect(xml).toContain("<words>push</words>");
			expect(xml.match(/<harmony>/g)).toHaveLength(9);
		}
	});
	test("after a tacet bar, the push comes early out of the rest (grammar 7.4)", () => {
		const text = "part: Gtr = Guitar\npart: Pno = Piano\n| C | D |\nGtr | E |\n| <F |";
		const xml = xmlOf(text, "Pno");
		// The piano's upper staff: its lower staff rests, hidden, below.
		const ms = measures(xml).map((m) => m.split("<backup>")[0] ?? "");
		expect(ms[2]).not.toContain('<rest measure="yes"/>');
		expect(ms[2]).toMatch(/<rest\/>[\s\S]*<harmony>[\s\S]*<tie type="start"\/>/);
		expect(ms[3]).toContain('<tie type="stop"/>');
	});
});

describe("files that must still be MusicXML", () => {
	test("a chart with no bars exports nothing, and says so", () => {
		for (const text of ["", "# Title", "time: 6/8\ntempo: 120", "just words"]) {
			const r = exportMusicXml(text);
			expect(r.ok).toBe(false);
			expect(r.diagnostics.map((d) => d.message)).toContain("the chart has no bars to export");
		}
	});
	test("characters XML can't hold are left out", () => {
		const r = exportMusicXml("# A\u0001B\n| C |\nline\u000bbreak￿");
		if (!r.ok) throw new Error("not ok");
		expect(validate(r.xml)).toEqual([]);
		expect(r.xml).toContain("<work-title>AB</work-title>");
	});
});
