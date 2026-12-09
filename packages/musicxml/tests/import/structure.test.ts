import { describe, expect, test } from "bun:test";
import { type ImportDiagnostic, Losses } from "../../src/import/losses.js";
import { readScore } from "../../src/import/read.js";
import { type BarInfo, readStructure } from "../../src/import/structure.js";
import { parseXml } from "../../src/import/tree.js";
import { corpus } from "../charts.js";
import { xmlOf } from "../helpers.js";
import { attributes, measure, note, xml } from "./helpers.js";

type Read = { bars: BarInfo[]; writtenOut: boolean; diagnostics: ImportDiagnostic[] };

function structureOf(text: string): Read {
	const losses = new Losses();
	const root = parseXml(text);
	const score = root ? readScore(root, losses) : null;
	if (!score) throw new Error("no score read");
	return { ...readStructure(score, losses), diagnostics: losses.list() };
}

/** The structure the import reads back from a chart's export. */
const fromChart = (chart: string) => structureOf(xmlOf(chart));

const pick = <K extends keyof BarInfo>(bars: BarInfo[], key: K) => bars.map((b) => b[key]);

const start = (meter = "<beats>4</beats><beat-type>4</beat-type>") =>
	attributes(`<divisions>1</divisions><time>${meter}</time>`);
const whole = note("C", 4, 4);
const words = (text: string, attrs = "", placement = "above") =>
	`<direction placement="${placement}"><direction-type><words${attrs}>${text}</words></direction-type></direction>`;

describe("what it reads", () => {
	test("bold words above at a bar's start are a heading", () => {
		const { bars } = fromChart("## Verse\n| C | G |\n## Chorus\n| F |");
		expect(pick(bars, "heading")).toEqual(["Verse", null, "Chorus"]);
		expect(pick(bars, "words")).toEqual([[], [], []]);
		expect(pick(bars, "index")).toEqual([0, 1, 2]);
		expect(pick(bars, "measure")).toEqual(["1", "2", "3"]);
	});

	test("in another program's file plain words above naming a section at a bar's start are a heading (Dorico's system text)", () => {
		const dorico = ' font-family="Academico" font-size="11.9055" justify="left"';
		const bar = (n: number, text: string, attrs = dorico) =>
			measure(n, (n === 1 ? start() : "") + words(text, attrs) + whole);
		const { bars } = structureOf(
			xml`${bar(1, "Intro")}${bar(2, "Verse 2")}${bar(3, "pre-chorus")}${bar(4, "Chorus B")}${bar(5, "Outro")}`,
		);
		expect(pick(bars, "heading")).toEqual(["Intro", "Verse 2", "pre-chorus", "Chorus B", "Outro"]);
		expect(pick(bars, "words")).toEqual([[], [], [], [], []]);
	});

	test("a section word's trailing colon or full stop is left out of the heading", () => {
		const bar = (n: number, text: string) =>
			measure(n, (n === 1 ? start() : "") + words(text) + whole);
		const { bars } = structureOf(xml`${bar(1, "Intro.")}${bar(2, "Verse 1:")}${bar(3, "Chorus:")}`);
		expect(pick(bars, "heading")).toEqual(["Intro", "Verse 1", "Chorus"]);
	});

	test("plain section words are a heading only on the score's first part, where Dorico writes system text", () => {
		const part = (id: string, text: string) =>
			`<part id="${id}"><measure number="1">${start()}${words(text)}${whole}</measure></part>`;
		const two = `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>A</part-name></score-part><score-part id="P2"><part-name>B</part-name></score-part></part-list>${part("P1", "Verse")}${part("P2", "Solo")}</score-partwise>`;
		const { bars } = structureOf(two);
		expect(bars[0]?.heading).toBe("Verse");
		expect(bars[0]?.words).toEqual([{ text: "Solo", at: 0 }]);
	});

	test("plain words that are not a section name, italic or mid-bar section words, and Coda stay what they were", () => {
		const { bars } = structureOf(
			xml`${measure(1, start() + words("Intro please") + whole)}${measure(2, words("Verse", ' font-style="italic"') + whole)}${measure(3, note("C", 4, 2) + words("Chorus") + note("C", 4, 2))}${measure(4, words("Coda") + whole)}`,
		);
		expect(pick(bars, "heading")).toEqual([null, null, null, null]);
		expect(bars[0]?.words).toEqual([{ text: "Intro please", at: 0 }]);
		expect(bars[1]?.words).toEqual([{ text: "Verse", at: 0 }]);
		expect(bars[2]?.words).toEqual([{ text: "Chorus", at: 2 }]);
	});

	test("in the export's own files plain words are a bar's words, whatever they say", () => {
		const { bars } = fromChart('| "Intro" C | G |');
		expect(pick(bars, "heading")).toEqual([null, null]);
		expect(bars[0]?.words).toEqual([{ text: "Intro", at: 0 }]);
	});

	test("words below the staff are a text line; a ### note keeps its marks", () => {
		const { bars } = fromChart("| C |\nla la la\n### hits\n| G |");
		expect(pick(bars, "textLines")).toEqual([[], ["la la la", "### hits"]]);
		expect(pick(bars, "words")).toEqual([[], []]);
	});

	test("in another program's file words below before the heading still follow it; words below after the notes close the bar", () => {
		const bold = words("Verse", ' font-weight="bold"');
		const below = (text: string) => words(text, "", "below");
		const { bars } = structureOf(
			xml`${measure(1, start() + below("first") + bold + below("then") + whole + below("last"))}`,
		);
		expect(bars[0]?.heading).toBe("Verse");
		expect(bars[0]?.leadLines).toEqual([]);
		expect(bars[0]?.textLines).toEqual(["first", "then"]);
		expect(bars[0]?.footLines).toEqual(["last"]);
	});

	test("the export's text before a heading and at a section's foot", () => {
		const { bars } = fromChart("intro\n## Verse\n| C | G |\nWatch\n## Chorus\n| F |");
		expect(pick(bars, "leadLines")).toEqual([["intro"], [], []]);
		expect(pick(bars, "textLines")).toEqual([[], [], []]);
		expect(pick(bars, "footLines")).toEqual([[], ["Watch"], []]);
	});

	test("other words are words on the bar, at their beat", () => {
		const { bars } = fromChart('| "solo" C "fill" G | D "out" |');
		expect(bars[0]?.words).toEqual([
			{ text: "solo", at: 0 },
			{ text: "fill", at: 2 },
		]);
		expect(bars[1]?.words).toEqual([{ text: "out", at: 4 }]);
	});

	test("a rehearsal mark", () => {
		const { bars } = fromChart("| C | @B | G |");
		expect(pick(bars, "rehearsal")).toEqual([null, "B"]);
	});

	test("segno, coda and the jump's <sound> are direction cells", () => {
		const { bars, writtenOut } = fromChart(
			"## Verse\n| Segno | C | F | G | To Coda | C |\n| Am | F | G | C | D.S. al Coda |\n## Coda\n| Coda | F | G | C | ... |",
		);
		expect(writtenOut).toBe(false);
		expect(pick(bars, "before")).toEqual([["Segno"], [], [], [], [], [], [], [], ["Coda"], [], []]);
		expect(pick(bars, "after")).toEqual([
			[],
			[],
			["To Coda"],
			[],
			[],
			[],
			[],
			["D.S. al Coda"],
			[],
			[],
			["..."],
		]);
		expect(pick(bars, "heading")[8]).toBe("Coda");
		expect(bars.flatMap((b) => b.words)).toEqual([]);
	});

	test("a jump's <sound> alone is a direction cell", () => {
		const text = xml`${measure(1, start() + whole)}${measure(2, `${whole}<sound dacapo="yes"/>`)}`;
		expect(pick(structureOf(text).bars, "after")).toEqual([[], ["D.C."]]);
	});

	test("a fermata at the bar's end is ...", () => {
		const { bars } = fromChart("| C | G | ... |");
		expect(pick(bars, "after")).toEqual([[], ["..."]]);
	});

	test("a fermata on the bar's last note is ...", () => {
		const text = xml`${measure(1, start() + note("C", 4, 4, "<notations><fermata/></notations>"))}`;
		expect(structureOf(text).bars[0]?.after).toEqual(["..."]);
	});

	test("a key, its mode as written", () => {
		const { bars } = fromChart("key: D dorian\n| C |\nkey: G\n| D |");
		expect(pick(bars, "directives")).toEqual(["key: D dorian", "key: G"]);
	});

	test("a time signature that lasts is a directive", () => {
		const { bars } = fromChart("| C |\ntime: 3/4\n| C | C |");
		expect(pick(bars, "directives")).toEqual([null, "time: 3/4", null]);
		expect(pick(bars, "meter")).toEqual([null, null, null]);
	});

	test("a time signature for one bar is the bar's meter, never a directive", () => {
		const { bars } = fromChart("| C | [2/4] C | C |");
		expect(pick(bars, "meter")).toEqual([null, { n: 2, d: 4 }, null]);
		expect(pick(bars, "directives")).toEqual([null, null, null]);
	});

	test("a metronome is tempo in the chart's beat", () => {
		expect(fromChart("time: 6/8, tempo: 60\n| C |").bars[0]?.directives).toBe(
			"time: 6/8, tempo: 60",
		);
		expect(fromChart("tempo: 120\n| C |").bars[0]?.directives).toBe("tempo: 120");
	});

	test("a tempo on a one-bar meter counts the time: meter's beat (grammar 2.4)", () => {
		const pickup = fromChart("time: 6/8, tempo: 60\n| [2/8] E7 | Am | Dm |").bars;
		expect(pick(pickup, "meter")).toEqual([{ n: 2, d: 8 }, null, null]);
		expect(pick(pickup, "directives")).toEqual(["time: 6/8, tempo: 60", null, null]);
		const odd = fromChart(
			"time: 6/8, tempo: 60\n| C |\ntempo: rit. to 40\n| C | [3/4] D | C |",
		).bars;
		expect(pick(odd, "directives")).toEqual([
			"time: 6/8, tempo: 60",
			"tempo: rit. to 40",
			null,
			null,
		]);
	});

	test("without a metronome, <sound tempo> counts quarters: 90 is 6/8's 60", () => {
		const text = xml`${measure(1, `${start("<beats>6</beats><beat-type>8</beat-type>")}<sound tempo="90"/>${note("C", 4, 3)}`)}`;
		expect(structureOf(text).bars[0]?.directives).toBe("time: 6/8, tempo: 60");
	});

	test("rit. and accel. are gradual changes, to the later <sound tempo>; a tempo returns", () => {
		const { bars } = fromChart(
			"tempo: 120\n| C | C |\ntempo: rit. to 90\n| C | C |\ntempo: a tempo\n| C |\ntempo: accel.\n| C |",
		);
		expect(pick(bars, "directives")).toEqual([
			"tempo: 120",
			null,
			"tempo: rit. to 90",
			null,
			"tempo: a tempo",
			"tempo: accel.",
		]);
		expect(bars.flatMap((b) => b.words)).toEqual([]);
	});

	test("<swing> is feel", () => {
		expect(fromChart("feel: swing\n| C |").bars[0]?.directives).toBe("feel: swing");
		expect(fromChart("feel: shuffle\n| C |").bars[0]?.directives).toBe("feel: shuffle");
		expect(fromChart("feel: swing 16 55%\n| C |").bars[0]?.directives).toBe("feel: swing 16 55%");
		const { bars } = fromChart("feel: swing 58%\n| C |\nfeel: straight\n| C |");
		expect(pick(bars, "directives")).toEqual(["feel: swing 58%", "feel: straight"]);
		expect(bars.flatMap((b) => b.words)).toEqual([]);
	});

	test("<swing> without words", () => {
		const swing =
			"<sound><swing><first>2</first><second>1</second><swing-type>eighth</swing-type></swing></sound>";
		const text = xml`${measure(1, start() + swing + whole)}`;
		expect(structureOf(text).bars[0]?.directives).toBe("feel: swing");
	});
});

describe("the export's own marks", () => {
	test("? alone on a bar is consumed and marked", () => {
		const { bars } = fromChart("| C | ? |");
		expect(pick(bars, "question")).toEqual([false, true]);
		expect(pick(bars, "words")).toEqual([[], []]);
	});

	test("×N beside a backward repeat is that repeat's count", () => {
		const { bars } = fromChart("|: C | G :| x3\n| D |");
		expect(pick(bars, "opens")).toEqual([true, false, false]);
		expect(pick(bars, "closes")).toEqual([null, 3, null]);
		expect(bars.flatMap((b) => b.words)).toEqual([]);
	});

	test('times="1" with "repeat as needed" is an open repeat', () => {
		const { bars } = fromChart("| C | G | x ...\n| D |");
		expect(pick(bars, "opens")).toEqual([true, false, false]);
		expect(pick(bars, "closes")).toEqual([null, "open", null]);
		expect(bars.flatMap((b) => b.words)).toEqual([]);
	});

	test("words on a bar stay words, even when they spell a tempo change or a direction", () => {
		const { bars } = fromChart('| D "rit." G | A "To Coda" |');
		expect(pick(bars, "directives")).toEqual([null, null]);
		expect(pick(bars, "after")).toEqual([[], []]);
		expect(bars[0]?.words).toEqual([{ text: "rit.", at: 2 }]);
		expect(bars[1]?.words).toEqual([{ text: "To Coda", at: 4 }]);
	});

	test("another program's rit., Fine and D.C. words are a tempo change and directions", () => {
		const text = xml`${measure(1, start() + words("rit.") + whole + words("Fine"))}${measure(2, whole + words("D.C. al fine"))}`;
		const { bars, writtenOut } = structureOf(text);
		expect(writtenOut).toBe(false);
		expect(pick(bars, "directives")).toEqual(["tempo: rit.", null]);
		expect(pick(bars, "after")).toEqual([["Fine"], ["D.C. al Fine"]]);
		expect(pick(bars, "words")).toEqual([[], []]);
	});

	test("the no-break space after a leading A is a plain space", () => {
		const { bars } = fromChart('## A section\n| "a tempo feel" C |');
		expect(bars[0]?.heading).toBe("A section");
		expect(bars[0]?.words).toEqual([{ text: "a tempo feel", at: 0 }]);
	});
});

describe("sections and repeats", () => {
	test("endings 1 and 2", () => {
		const { bars, writtenOut } = fromChart("|: C | F |\n|1 G | G7 :|\n|2 C |");
		expect(writtenOut).toBe(false);
		expect(pick(bars, "ending")).toEqual([null, null, [1], [1], [2]]);
		expect(pick(bars, "opens")).toEqual([true, false, false, false, false]);
		expect(pick(bars, "closes")).toEqual([null, null, null, 2, null]);
	});

	test("a repeat crossing a heading is written out in played order, with a warning", () => {
		const text = xml`${measure(1, `${start()}<barline location="left"><repeat direction="forward"/></barline>${whole}`)}${measure(2, `${words("Chorus", ' font-weight="bold"') + whole}<barline location="right"><repeat direction="backward"/></barline>`)}${measure(3, whole)}`;
		const { bars, writtenOut, diagnostics } = structureOf(text);
		expect(writtenOut).toBe(true);
		expect(pick(bars, "index")).toEqual([0, 1, 0, 1, 2]);
		expect(pick(bars, "heading")).toEqual([null, "Chorus", null, "Chorus", null]);
		expect(pick(bars, "opens")).toEqual([false, false, false, false, false]);
		expect(pick(bars, "closes")).toEqual([null, null, null, null, null]);
		expect(diagnostics.map((d) => d.message)).toContain(
			"repeats, endings or jumps barmark can't hold as written; bars written out in played order",
		);
	});

	test("written out, a bar keeps the key it plays in", () => {
		const text = xml`${measure(1, `${attributes("<divisions>1</divisions><key><fifths>1</fifths><mode>major</mode></key><time><beats>4</beats><beat-type>4</beat-type></time>")}<barline location="left"><repeat direction="forward"/></barline>${whole}`)}${measure(2, `${attributes("<key><fifths>2</fifths><mode>major</mode></key>") + words("B", ' font-weight="bold"') + whole}<barline location="right"><repeat direction="backward"/></barline>`)}`;
		const { bars } = structureOf(text);
		expect(pick(bars, "directives")).toEqual(["key: G", "key: D", "key: G", "key: D"]);
	});
});

describe("the corpus", () => {
	for (const [name, chart] of corpus())
		test(`${name}: its export's structure holds as written, with nothing lost`, () => {
			const { writtenOut, diagnostics } = fromChart(chart);
			expect(writtenOut).toBe(false);
			// Accents, hits and pedal marks are a non-goal, reported by the reader.
			const figures = /^(pedal marks|accents and articulations) left out/;
			expect(diagnostics.filter((d) => !figures.test(d.message))).toEqual([]);
		});
});

describe("several parts", () => {
	const twoParts = (one: string, two: string) =>
		`<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>A</part-name></score-part><score-part id="P2"><part-name>B</part-name></score-part></part-list><part id="P1">${one}</part><part id="P2">${two}</part></score-partwise>`;

	test("marks two parts share are read once; text that differs is kept from each", () => {
		const bold = words("Verse", ' font-weight="bold"');
		const one = measure(
			1,
			start() + bold + words("both", "", "below") + words("one", "", "below") + whole,
		);
		const two = measure(
			1,
			start() + bold + words("both", "", "below") + words("two", "", "below") + whole,
		);
		const { bars } = structureOf(twoParts(one, two));
		expect(bars).toHaveLength(1);
		expect(bars[0]?.heading).toBe("Verse");
		expect(bars[0]?.textLines).toEqual(["both", "one", "two"]);
	});
});

describe("losses", () => {
	test("a rehearsal mark barmark can't write is left out, with a diagnostic", () => {
		const mark =
			'<direction placement="above"><direction-type><rehearsal>!!</rehearsal></direction-type></direction>';
		const { bars, diagnostics } = structureOf(xml`${measure(1, start() + mark + whole)}`);
		expect(bars[0]?.rehearsal).toBeNull();
		expect(diagnostics.map((d) => d.message)).toContain(
			"a rehearsal mark that isn't letters or digits left out in measure 1",
		);
	});
});

describe("fix round 1", () => {
	const segno =
		'<direction placement="above"><direction-type><segno/></direction-type></direction>';
	const coda = '<direction placement="above"><direction-type><coda/></direction-type></direction>';
	const jump = (text: string, sound: string) =>
		`<direction placement="above"><direction-type><words>${text}</words></direction-type><sound ${sound}/></direction>`;
	const bars = (...bodies: string[]) =>
		structureOf(
			xml`${bodies.map((b, i) => measure(i + 1, (i === 0 ? start() : "") + b)).join("")}`,
		);
	const messages = (d: ImportDiagnostic[]) => d.map((x) => x.message);

	test("a stray Fine is dropped with a loss, and the repeats stay", () => {
		const r = bars(
			`<barline location="left"><repeat direction="forward"/></barline>${whole}${words("Fine")}`,
			`${whole}<barline location="right"><repeat direction="backward"/></barline>`,
		);
		expect(r.writtenOut).toBe(false);
		expect(pick(r.bars, "after")).toEqual([[], []]);
		expect(pick(r.bars, "opens")).toEqual([true, false]);
		expect(pick(r.bars, "closes")).toEqual([null, 2]);
		expect(messages(r.diagnostics)).toEqual(["a Fine barmark can't place left out in measure 1"]);
	});

	test("a D.S. with no segno is dropped with a loss", () => {
		const r = bars(whole, whole + jump("D.S.", 'dalsegno="s1"'));
		expect(r.writtenOut).toBe(false);
		expect(pick(r.bars, "after")).toEqual([[], []]);
		expect(messages(r.diagnostics)).toEqual(["a D.S. barmark can't place left out in measure 2"]);
	});

	test("a To Coda with no coda is dropped with a loss", () => {
		const r = bars(
			segno + whole + jump("To Coda", 'tocoda="c1"'),
			whole + jump("D.S. al Coda", 'dalsegno="s1"'),
			whole,
		);
		expect(r.writtenOut).toBe(false);
		expect(r.bars.flatMap((b) => b.after)).not.toContain("To Coda");
		expect(messages(r.diagnostics)).toContain(
			"a To Coda barmark can't place left out in measure 1",
		);
	});

	test("of two codas, one is dropped with a loss", () => {
		const r = bars(
			segno + whole + jump("To Coda", 'tocoda="c1"'),
			whole + jump("D.S. al Coda", 'dalsegno="s1"'),
			coda + whole,
			coda + whole,
		);
		expect(r.writtenOut).toBe(false);
		expect(r.bars.flatMap((b) => b.before)).toEqual(["Segno", "Coda"]);
		expect(pick(r.bars, "after")).toEqual([["To Coda"], ["D.S. al Coda"], [], []]);
		expect(messages(r.diagnostics)).toEqual(["a Coda barmark can't place left out in measure 4"]);
	});

	test("a jump after a bar's notes goes after the bar, where it is taken", () => {
		const r = bars(segno + whole, whole + jump("D.S.", 'dalsegno="s1"'));
		expect(pick(r.bars, "before")).toEqual([["Segno"], []]);
		expect(pick(r.bars, "after")).toEqual([[], ["D.S."]]);
	});

	test("a jump before a bar's notes (Dorico's place) goes after the bar before, where it is taken", () => {
		const r = bars(segno + whole, whole, jump("D.S.", 'dalsegno="s1"') + whole);
		expect(pick(r.bars, "before")).toEqual([["Segno"], [], []]);
		expect(pick(r.bars, "after")).toEqual([[], ["D.S."], []]);
	});

	test("an ending for passes 1 and 2 closes with a plain :|", () => {
		const r = fromChart("|: A |\n|1,2 B :|\n|3 C |");
		expect(r.writtenOut).toBe(false);
		expect(r.diagnostics).toEqual([]);
		expect(pick(r.bars, "ending")).toEqual([null, [1, 2], [3]]);
		expect(pick(r.bars, "closes")).toEqual([null, 2, null]);
	});

	test("a key change inside a repeat", () => {
		const r = fromChart("|: C |\nkey: G\n| D :|\n| E |");
		expect(r.writtenOut).toBe(false);
		expect(pick(r.bars, "directives")).toEqual([null, "key: G", null]);
	});

	test("a metronome with a dotted beat unit", () => {
		const dotted =
			'<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><beat-unit-dot/><per-minute>60</per-minute></metronome></direction-type></direction>';
		const in44 = xml`${measure(1, start() + dotted + whole)}`;
		expect(structureOf(in44).bars[0]?.directives).toBe("tempo: 90");
		const in68 = xml`${measure(1, start("<beats>6</beats><beat-type>8</beat-type>") + dotted + note("C", 4, 3))}`;
		expect(structureOf(in68).bars[0]?.directives).toBe("time: 6/8, tempo: 60");
	});

	test("a dotted metronome in a meter that isn't compound counts the bottom number (grammar 2.1)", () => {
		const dotted = (unit: string) =>
			`<direction placement="above"><direction-type><metronome><beat-unit>${unit}</beat-unit><beat-unit-dot/><per-minute>60</per-minute></metronome></direction-type></direction>`;
		const inMeter = (n: number, d: number, unit: string, quarters: number) =>
			xml`${measure(1, attributes(`<divisions>4</divisions><time><beats>${n}</beats><beat-type>${d}</beat-type></time>`) + dotted(unit) + note("C", 4, 4 * quarters))}`;
		const in158 = inMeter(15, 8, "quarter", 7.5);
		expect(structureOf(in158).bars[0]?.directives).toBe("time: 15/8, tempo: 180");
		const in616 = inMeter(6, 16, "eighth", 1.5);
		expect(structureOf(in616).bars[0]?.directives).toBe("time: 6/16, tempo: 180");
	});

	test("a tempo round-trips in every meter, compound or not", () => {
		for (const time of ["6/8", "9/8", "12/8", "15/8", "6/16", "12/16", "3/8", "2/4"])
			expect(fromChart(`time: ${time}, tempo: 120\n| C |`).bars[0]?.directives).toBe(
				`time: ${time}, tempo: 120`,
			);
	});

	test("a backward repeat with none before it opens at the bar after the last repeat", () => {
		const back = '<barline location="right"><repeat direction="backward"/></barline>';
		const r = bars(whole + back, whole + back);
		expect(r.writtenOut).toBe(false);
		expect(pick(r.bars, "opens")).toEqual([true, true]);
	});
});

describe("chord symbols written as text", () => {
	const twelve = Array.from({ length: 12 }, (_, i) =>
		measure(i + 1, (i === 0 ? start() : "") + words(i % 2 ? "G7" : "Cmaj7") + whole),
	).join("");

	test("stay words, with one warning counting their measures", () => {
		const r = structureOf(xml`${twelve}`);
		expect(r.bars.map((b) => b.words.map((w) => w.text))).toEqual(
			Array.from({ length: 12 }, (_, i) => [i % 2 ? "G7" : "Cmaj7"]),
		);
		expect(r.diagnostics).toEqual([
			{
				severity: "warning",
				message:
					"text that looks like chord symbols in 12 measures: 1, 2, 3, …; the program exported them as text",
				measure: "1",
				measures: Array.from({ length: 12 }, (_, i) => String(i + 1)),
			},
		]);
	});

	test("one measure is named", () => {
		const r = structureOf(
			xml`${measure(1, start() + words("solo") + whole)}${measure(2, words("Bb7") + whole)}`,
		);
		expect(r.diagnostics.map((d) => d.message)).toEqual([
			"text that looks like chord symbols in measure 2; the program exported them as text",
		]);
	});

	test("a lone root letter is a label, not a chord: no warning", () => {
		const r = structureOf(
			xml`${measure(1, start() + words("A") + whole)}${measure(2, words("B") + whole)}${measure(3, words("D") + whole)}`,
		);
		expect(r.bars.map((b) => b.words.map((w) => w.text))).toEqual([["A"], ["B"], ["D"]]);
		expect(r.diagnostics).toEqual([]);
	});

	test("a lone root letter counts beside other chord-like words", () => {
		const r = structureOf(
			xml`${measure(1, start() + words("Am7") + whole)}${measure(2, words("D") + whole)}${measure(3, words("A") + whole)}`,
		);
		expect(r.diagnostics.map((d) => d.message)).toEqual([
			"text that looks like chord symbols in 3 measures: 1, 2, 3; the program exported them as text",
		]);
	});

	test("barmark's own words are what the chart wrote", () => {
		const r = fromChart('| "Cmaj7" C | G |');
		expect(r.bars[0]?.words).toEqual([{ text: "Cmaj7", at: 0 }]);
		expect(r.diagnostics).toEqual([]);
	});
});

// A vamp played a hundred times runs past the played order's own cap
// (`max(4 × measures, 64)`), but the self-check still learns which bars the
// file reaches: only the bar after the D.C. al Fine need not play.
test("past the played order's cap, only the bar the file never reaches is excused", () => {
	const bar = note("C", 4, 4);
	const words = (text: string, sound: string) =>
		`<direction placement="above"><direction-type><words>${text}</words></direction-type><sound ${sound}/></direction>`;
	const { bars, writtenOut } = structureOf(
		xml`${[
			`${attributes("<divisions>1</divisions>")}<barline location="left"><repeat direction="forward"/></barline>${bar}<barline location="right"><repeat direction="backward" times="100"/></barline>`,
			`${bar}${words("Fine", 'fine="yes"')}`,
			`${bar}${words("D.C. al Fine", 'dacapo="yes"')}`,
			bar,
		]
			.map((b, i) => measure(i + 1, b))
			.join("")}`,
	);
	expect(writtenOut).toBe(false);
	expect(pick(bars, "needNotPlay")).toEqual([undefined, undefined, undefined, true]);
});
