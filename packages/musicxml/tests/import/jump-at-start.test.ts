/**
 * A jump or To Coda written at the very start of a measure, before any note,
 * rest, harmony or forward, as Dorico writes one: in a file Dorico wrote it
 * acts before that measure plays, so at the end of the measure before; after
 * a measure that closes a repeat, on entering its own measure, once the
 * repeat has played.
 * Every other file is read as written: MuseScore, and barmark's own export,
 * write a jump after the notes of the measure it ends, and
 * ireal-musicxml writes one at the start of the measure it ends.
 */
import { describe, expect, test } from "bun:test";
import { parseChart } from "barmark";
import { timeline } from "../../../barmark/tests/chart/fixtures.js";
import { playedOrder } from "../../src/import/order.js";
import { importMusicXml } from "../../src/index.js";
import { attributes, measure, measuresOf, note, xml } from "./helpers.js";

const harmony = (step: string, kind = "major") =>
	`<harmony><root><root-step>${step}</root-step></root><kind>${kind}</kind></harmony>`;
/** A bar of one chord, as Dorico writes a slash bar: the harmony, then a forward. */
const chord = (step: string, kind = "major") =>
	`${harmony(step, kind)}<forward><duration>4</duration></forward>`;
const words = (text: string, bold = false) =>
	`<direction><direction-type><words${bold ? ' font-weight="bold"' : ""}>${text}</words></direction-type></direction>`;
const signs = (sign: "segno" | "coda") =>
	`<direction><direction-type><${sign}/></direction-type></direction>`;

/** The `<identification>` Dorico Elements 6.2 writes, its `<supports>` left out. */
const DORICO =
	"<identification><encoding><software>Dorico 6.2.31.6349</software><encoding-date>2026-12-08</encoding-date></encoding></identification>";
const SCORE_OPEN = '<score-partwise version="4.0">';
/** A file the template helper `xml` wrote, as Dorico would have written it. */
const byDorico = (text: string) => text.replace(SCORE_OPEN, SCORE_OPEN + DORICO);

/**
 * Dorico's shape (Dorico Elements 6.2's export of a D.S. al Coda): the
 * `<sound>` a direct child of the measure, ahead of the direction that
 * draws the mark, both before the bar's harmony; the D.S. at the start of
 * the coda's own first bar, beside the coda sign.
 */
const DORICO_SHAPED = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
${DORICO}
<part-list><score-part id="P1"><part-name>Chart</part-name></score-part></part-list>
<part id="P1">
${measure(1, attributes("<divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time>") + chord("C"))}
${measure(2, `<sound segno="1"/>${signs("segno")}${chord("A", "minor")}`)}
${measure(3, `<sound tocoda="1"/>${words("To Coda", true)}${words("To Coda")}${chord("G", "dominant")}`)}
${measure(4, chord("F"))}
${measure(5, `<sound coda="1"/><sound dalsegno="1"/>${signs("coda")}${words("Coda", true)}${words("D.S. al Coda", true)}${words("D.S. al Coda")}${chord("D", "minor")}`)}
</part>
</score-partwise>`;

/** Each played bar's chords, as the round trip's yardstick times them. */
const playedChords = (text: string) =>
	parseChart(text).bars.map((b) => timeline(b.slots).join(" ").replace("0/1:", ""));

describe("a jump written at a measure's start acts before that measure", () => {
	test("Dorico's shape: the D.S. and the To Coda each act at the end of the bar before", () => {
		const r = importMusicXml(DORICO_SHAPED);
		expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
		// C, Am (segno), G7, F, D.S. back to Am, To Coda before G7, the coda's Dm.
		expect(playedChords(r.text)).toEqual(["C", "Am", "G7", "F", "Am", "Dm"]);
		expect(parseChart(r.text).diagnostics).toEqual([]);
		// Each mark's cell, and its words, after the bar before; no "To Coda" heading.
		expect(r.text).toContain("| Segno | Am | To Coda |");
		expect(r.text).toContain("| G7 | F | D.S. al Coda |");
		expect(r.text).not.toContain("## To Coda");
	});
});

describe("a To Coda or Fine at the start of the bar after a :|", () => {
	const forward = '<barline location="left"><repeat direction="forward"/></barline>';
	const backward = '<barline location="right"><repeat direction="backward"/></barline>';
	const first = attributes(
		"<divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time>",
	);
	const file = (bodies: string[]) =>
		`<?xml version="1.0" encoding="UTF-8"?>${SCORE_OPEN}${DORICO}<part-list><score-part id="P1"><part-name>Chart</part-name></score-part></part-list><part id="P1">${bodies
			.map((b, i) => measure(i + 1, (i === 0 ? first : "") + b))
			.join("")}</part></score-partwise>`;

	test("the To Coda is taken before its bar: the chart plays C D D E F, C D, then the coda", () => {
		const r = importMusicXml(
			file([
				`<sound segno="1"/>${signs("segno")}${chord("C")}`,
				forward + chord("D") + backward,
				`<sound tocoda="1"/>${words("To Coda", true)}${chord("E")}`,
				chord("F"),
				`<sound coda="1"/><sound dalsegno="1"/>${signs("coda")}${words("Coda", true)}${words("D.S. al Coda", true)}${chord("G")}`,
			]),
		);
		expect(r.diagnostics).toEqual([]);
		expect(parseChart(r.text).diagnostics).toEqual([]);
		// It played C D D E F, C D E, G: the E a second time, a bar late.
		expect(playedChords(r.text)).toEqual(["C", "D", "D", "E", "F", "C", "D", "G"]);
		expect(r.text).toContain("| D | To Coda | x2");
		expect(r.text).not.toContain("## To Coda");
	});

	test("the Fine ends play before its bar: the chart plays C D D E F, C D", () => {
		const r = importMusicXml(
			file([
				chord("C"),
				forward + chord("D") + backward,
				`<sound fine="yes"/>${words("Fine", true)}${chord("E")}`,
				chord("F"),
				`<sound dacapo="yes"/>${words("D.C. al Fine", true)}${chord("G")}`,
			]),
		);
		expect(r.diagnostics).toEqual([]);
		expect(parseChart(r.text).diagnostics).toEqual([]);
		expect(playedChords(r.text)).toEqual(["C", "D", "D", "E", "F", "C", "D"]);
		expect(r.text).toContain("| D | Fine | x2");
		expect(r.text).not.toContain("## Fine");
	});
});

describe("a jump at the start of the bar after a :| is taken once the repeat has played", () => {
	const forward = '<barline location="left"><repeat direction="forward"/></barline>';
	const backward = '<barline location="right"><repeat direction="backward"/></barline>';
	const ending = (n: number, type: string, side = "left") =>
		`<barline location="${side}"><ending number="${n}" type="${type}"/></barline>`;
	const first = attributes(
		"<divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time>",
	);
	const file = (bodies: string[]) =>
		`<?xml version="1.0" encoding="UTF-8"?>${SCORE_OPEN}${DORICO}<part-list><score-part id="P1"><part-name>Chart</part-name></score-part></part-list><part id="P1">${bodies
			.map((b, i) => measure(i + 1, (i === 0 ? first : "") + b))
			.join("")}</part></score-partwise>`;

	// Dorico's own D.S. al Coda, the section before the coda ending in a repeat.
	test("Dorico's D.S. al Coda on the coda's first bar: C D E E, C, then the coda", () => {
		const r = importMusicXml(
			file([
				`<sound segno="1"/>${signs("segno")}${chord("C")}`,
				`<sound tocoda="1"/>${words("To Coda", true)}${chord("D")}`,
				forward + chord("E") + backward,
				`<sound coda="1"/><sound dalsegno="1"/>${signs("coda")}${words("Coda", true)}${words("D.S. al Coda", true)}${chord("F")}`,
			]),
		);
		expect(r.diagnostics).toEqual([]);
		expect(parseChart(r.text).diagnostics).toEqual([]);
		// It played C D E E F, C, F: the coda's bar once before the jump.
		expect(playedChords(r.text)).toEqual(["C", "D", "E", "E", "C", "F"]);
		// The jump on a bar line of its own after the repeat, before the coda's heading.
		expect(r.text).toContain("| E | x2\n| D.S. al Coda |\n\n## Coda\n| Coda | F |");
		expect(r.text).not.toContain("## D.S.");
	});

	test("a D.C. al Fine there, with no heading: C D E E, C, and the bar after is never played", () => {
		const r = importMusicXml(
			file([
				chord("C"),
				`<sound fine="yes"/>${words("Fine", true)}${chord("D")}`,
				forward + chord("E") + backward,
				`<sound dacapo="yes"/>${words("D.C. al Fine", true)}${chord("F")}`,
			]),
		);
		expect(r.diagnostics).toEqual([]);
		expect(parseChart(r.text).diagnostics).toEqual([]);
		expect(playedChords(r.text)).toEqual(["C", "D", "E", "E", "C"]);
		expect(r.text).toContain("| E | x2\n| D.C. al Fine |\n| F |");
	});

	test("a <sound> alone, with no words, is written the same way", () => {
		const r = importMusicXml(
			file([
				`<sound segno="1"/>${signs("segno")}${chord("C")}`,
				forward + chord("D") + backward,
				`<sound dalsegno="1"/>${chord("E")}`,
			]),
		);
		expect(r.diagnostics).toEqual([]);
		expect(playedChords(r.text)).toEqual(["C", "D", "D", "C", "D", "E"]);
		expect(r.text).toContain("| D | x2\n| D.S. |\n| E |");
	});

	// After the jump only the last ending is played: the To Coda leads its line.
	test("a To Coda at the start of a second ending is taken on entering it", () => {
		const r = importMusicXml(
			file([
				`<sound segno="1"/>${signs("segno")}${chord("C")}`,
				forward + chord("D"),
				ending(1, "start") + chord("E") + ending(1, "stop", "right") + backward,
				`${ending(2, "start")}<sound tocoda="1"/>${words("To Coda", true)}${chord("F")}${ending(2, "discontinue", "right")}`,
				chord("G"),
				`<sound coda="1"/><sound dalsegno="1"/>${signs("coda")}${words("Coda", true)}${words("D.S. al Coda", true)}${chord("A")}`,
			]),
		);
		expect(r.diagnostics).toEqual([]);
		expect(parseChart(r.text).diagnostics).toEqual([]);
		// It played C D E D F G, C D F, A: the second ending again, a bar late.
		expect(playedChords(r.text)).toEqual(["C", "D", "E", "D", "F", "G", "C", "D", "A"]);
		expect(r.text).toContain("|2 To Coda | F |");
		expect(r.text).not.toContain("## To Coda");
	});

	// A section repeated whole is written `## Name x2`: a line of its own under it would be played twice.
	test("after a section repeated whole, the jump is not written inside the repeated section", () => {
		const r = importMusicXml(
			file([
				`${words("Verse", true)}${forward}${chord("C")}`,
				`<sound fine="yes"/>${words("Fine", true)}${chord("D")}`,
				chord("E"),
				chord("F"),
				chord("G") + backward,
				`<sound dacapo="yes"/>${words("Outro", true)}${words("D.C. al Fine", true)}${chord("A")}`,
			]),
		);
		expect(r.diagnostics).toEqual([]);
		expect(parseChart(r.text).diagnostics).toEqual([]);
		expect(playedChords(r.text)).toEqual(["C", "D", "E", "F", "G", "C", "D", "E", "F", "G", "C"]);
		// Not `## Verse x2`: the section keeps its own repeat marks, the jump after them.
		expect(r.text).toContain(
			"## Verse\n|: C | Fine |\n| D | E | F | G :|\n| D.C. al Fine |\n\n## Outro\n| A |",
		);
	});

	// The jump's line is the second chorus's own: it is no replay of the first, which has none.
	test("a section that would be a replay is written out when the jump follows it", () => {
		const r = importMusicXml(
			file([
				`${words("Chorus", true)}${forward}${chord("C")}${backward}`,
				`<sound segno="1"/>${signs("segno")}${words("Verse", true)}${chord("D")}`,
				`<sound tocoda="1"/>${words("To Coda", true)}${chord("E")}`,
				`${words("Chorus", true)}${forward}${chord("C")}${backward}`,
				`<sound coda="1"/><sound dalsegno="1"/>${signs("coda")}${words("Coda", true)}${words("D.S. al Coda", true)}${chord("F")}`,
			]),
		);
		expect(r.diagnostics).toEqual([]);
		expect(parseChart(r.text).diagnostics).toEqual([]);
		expect(playedChords(r.text)).toEqual(["C", "C", "D", "E", "C", "C", "D", "F"]);
		expect(r.text).toContain("## Chorus\n| C | x2\n| D.S. al Coda |\n\n## Coda\n| Coda | F |");
	});

	test("a jump barmark can't place there is reported on the measure it was written in", () => {
		// A D.S. with no segno anywhere.
		const r = importMusicXml(
			file([
				chord("C"),
				forward + chord("D") + backward,
				`<sound dalsegno="1"/>${words("D.S.", true)}${chord("E")}`,
			]),
		);
		expect(r.diagnostics.map((d) => [d.message, d.measure])).toEqual([
			["a D.S. barmark can't place left out in measure 3", "3"],
		]);
		expect(playedChords(r.text)).toEqual(["C", "D", "D", "E"]);
	});

	// Both lead the second ending's line: the D.S. on the first arrival, the To Coda on the next.
	test("a D.S. and a To Coda at the start of a second ending are both taken on entering it", () => {
		const r = importMusicXml(
			file([
				`<sound segno="1"/>${signs("segno")}${forward}${chord("C")}`,
				ending(1, "start") + chord("D") + ending(1, "stop", "right") + backward,
				`${ending(2, "start")}<sound tocoda="1"/><sound dalsegno="1"/>${words("To Coda", true)}${words("D.S. al Coda", true)}${chord("E")}${ending(2, "discontinue", "right")}`,
				`<sound coda="1"/>${signs("coda")}${words("Coda", true)}${chord("F")}`,
			]),
		);
		expect(r.diagnostics).toEqual([]);
		expect(r.text).toContain("|2 To Coda | D.S. al Coda | E |");
		expect(playedChords(r.text)).toEqual(["C", "D", "C", "C", "F"]);
	});

	// The <sound> is what plays: its words go where it goes, wherever in the bar they were drawn.
	test("the jump's words drawn later in the bar still go with a <sound> at its start", () => {
		const late = `<direction><direction-type><words font-weight="bold">D.S. al Coda</words></direction-type><offset>1</offset></direction>`;
		const r = importMusicXml(
			file([
				`<sound segno="1"/>${signs("segno")}${chord("C")}`,
				`<sound tocoda="1"/>${words("To Coda", true)}${chord("D")}`,
				forward + chord("E") + backward,
				`<sound coda="1"/>${signs("coda")}${words("Coda", true)}<sound dalsegno="1"/>${late}${chord("F")}`,
				chord("G"),
			]),
		);
		expect(r.diagnostics).toEqual([]);
		// It played C D E E F, C, F G: the coda's bar once before the jump.
		expect(playedChords(r.text)).toEqual(["C", "D", "E", "E", "C", "F", "G"]);
		expect(r.text).toContain("| E | x2\n| D.S. al Coda |\n\n## Coda\n| Coda | F |");
	});

	// Written out in played order, a chart has no jump left to write: neither line survives.
	test("bars written out in played order carry no jump's bar line", () => {
		const r = importMusicXml(
			file([
				`<sound segno="1"/>${signs("segno")}${chord("C")}`,
				forward + chord("D") + backward,
				`<sound dalsegno="1"/>${words("D.S.", true)}${chord("E")}`,
				forward + chord("F"),
				forward + chord("G") + backward,
				chord("A") + backward,
			]),
		);
		expect(r.diagnostics.map((d) => d.message)).toEqual([
			"repeats, endings or jumps barmark can't hold as written; bars written out in played order",
		]);
		expect(r.text).toBe("| C | D | % | C |\n| D | E | F | G |\n| A |\n");
	});

	test("nor at a section's end, the bar before the jump the last above a heading", () => {
		const r = importMusicXml(
			file([
				`<sound segno="1"/>${signs("segno")}${chord("C")}`,
				forward + chord("D") + backward,
				`<sound dalsegno="1"/>${words("D.S.", true)}${words("Bridge", true)}${chord("E")}`,
				forward + chord("F"),
				forward + chord("G") + backward,
				chord("A") + backward,
			]),
		);
		expect(r.text).not.toContain("D.S.");
		expect(playedChords(r.text)).toEqual(["C", "D", "D", "C", "D", "E", "F", "G", "A"]);
	});

	test("nor a To Coda leading an ending's bar line", () => {
		const r = importMusicXml(
			file([
				`<sound segno="1"/>${signs("segno")}${forward}${chord("C")}`,
				ending(1, "start") + chord("D") + ending(1, "stop", "right") + backward,
				`${ending(2, "start")}<sound tocoda="1"/>${words("To Coda", true)}${chord("E")}${ending(2, "discontinue", "right")}`,
				forward + chord("F"),
				forward + chord("G") + backward,
				`${chord("A")}${backward}<sound dalsegno="1"/>`,
				`<sound coda="1"/>${signs("coda")}${words("Coda", true)}${chord("B")}`,
			]),
		);
		expect(r.text).toBe("| C | D | C | E |\n| F | G | % | A |\n| C |\n\n## Coda\n| B |\n");
	});

	// The jump's bar line closes its system: after the words sung under the bars, before the text below them.
	test("the jump's bar line comes after the system's lyric rows and before its text below", () => {
		const sung = (step: string, word: string) =>
			`${harmony(step)}<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type><lyric number="1"><text>${word}</text></lyric><lyric number="2"><text>${word}h</text></lyric></note>`;
		const below =
			'<direction placement="below"><direction-type><words>softly</words></direction-type></direction>';
		const r = importMusicXml(
			file([
				sung("C", "la"),
				forward + sung("D", "di") + below + backward,
				`<sound dacapo="yes"/>${words("D.C.", true)}${sung("E", "da")}`,
			]),
		);
		expect(r.diagnostics).toEqual([]);
		expect(r.text).toContain(
			"C.Mel     | {C4}:di | x2\nlyrics 2: | dih     |\n| D.C. |\nsoftly\nC         | E       |",
		);
		expect(playedChords(r.text)).toEqual(["C", "D", "D", "C", "D", "E"]);
	});
});

describe("where a jump at a measure's start acts, in play order", () => {
	const bar = note("C", 4, 4);
	const first = (inner: string) => attributes("<divisions>1</divisions>") + inner;
	const orderOf = (...bodies: string[]) =>
		playedOrder(
			measuresOf(
				byDorico(
					xml`${bodies.map((b, i) => measure(i + 1, (i === 0 ? first("") : "") + b)).join("")}`,
				),
			),
		);
	const segno = `${signs("segno")}<sound segno="s1"/>`;
	const forward = '<barline location="left"><repeat direction="forward"/></barline>';
	const backward = '<barline location="right"><repeat direction="backward"/></barline>';
	const ending = (n: number, type: string, side = "left") =>
		`<barline location="${side}"><ending number="${n}" type="${type}"/></barline>`;

	test("after the notes, or in the middle of the bar, it acts at that bar's end, as before", () => {
		expect(orderOf(segno + bar, `${bar}<sound dalsegno="s1"/>`, bar)).toEqual([0, 1, 0, 1, 2]);
		const half = note("C", 4, 2);
		expect(orderOf(segno + bar, `${half}<sound dalsegno="s1"/>${half}`, bar)).toEqual([
			0, 1, 0, 1, 2,
		]);
	});

	test("at offset 0 but after a note (a <backup> back to the start), it acts at that bar's end", () => {
		const back = "<backup><duration>4</duration></backup>";
		expect(orderOf(segno + bar, `${bar}${back}<sound dalsegno="s1"/>`, bar)).toEqual([
			0, 1, 0, 1, 2,
		]);
	});

	test("a direction whose <offset> puts it after the start acts at its bar's end", () => {
		const late =
			'<direction><direction-type><words>D.S.</words></direction-type><offset>2</offset><sound dalsegno="s1"/></direction>';
		expect(orderOf(segno + bar, late + bar, bar)).toEqual([0, 1, 0, 1, 2]);
	});

	test("before the notes, it acts at the end of the bar before", () => {
		expect(orderOf(segno + bar, `<sound dalsegno="s1"/>${bar}`, bar)).toEqual([0, 0, 1, 2]);
		expect(orderOf(bar, bar, `<sound dacapo="yes"/>${bar}`)).toEqual([0, 1, 0, 1, 2]);
		expect(orderOf(bar, `<sound fine="yes"/>${bar}`, `${bar}<sound dacapo="yes"/>`)).toEqual([
			0, 1, 2, 0,
		]);
	});

	test("after a chord symbol, even at offset 0, it acts at that bar's end", () => {
		expect(orderOf(segno + bar, `${harmony("D")}<sound dalsegno="s1"/>${bar}`, bar)).toEqual([
			0, 1, 0, 1, 2,
		]);
	});

	test("in the first measure there is no bar before: it stays, acting at that bar's end", () => {
		expect(orderOf(`<sound dacapo="yes"/>${bar}`, bar)).toEqual([0, 0, 1]);
	});

	test("beside a sign at the start of the same bar: the sign stays, the jump moves", () => {
		const tail = (sound: string) => [
			segno + bar,
			`<sound tocoda="c1"/>${bar}`,
			bar,
			`${signs("coda")}${sound}${bar}`,
		];
		// One <sound> each, as Dorico writes them, and one <sound> saying both.
		const expected = [0, 1, 2, 0, 3];
		expect(orderOf(...tail('<sound coda="c1"/><sound dalsegno="s1"/>'))).toEqual(expected);
		expect(orderOf(...tail('<sound coda="c1" dalsegno="s1"/>'))).toEqual(expected);
	});

	test("at the start of a bar that opens a repeat, it acts before the repeat", () => {
		expect(
			orderOf(segno + bar, bar, `${forward}<sound dalsegno="s1"/>${bar}${backward}`, bar),
		).toEqual([0, 1, 0, 1, 2, 3]);
	});

	// Moved onto the :| bar it would be taken on the repeat's first pass: it
	// stays on its own bar and is taken on entering it, the repeat played.
	test("a D.S. after a bar that closes a repeat is taken on entering its own bar", () => {
		expect(
			orderOf(segno + bar, forward + bar + backward, `<sound dalsegno="s1"/>${bar}`, bar),
		).toEqual([0, 1, 1, 0, 1, 2, 3]);
		// The second ending's first bar, after the first ending's :|.
		expect(
			orderOf(
				segno + forward + bar,
				ending(1, "start") + bar + ending(1, "stop", "right") + backward,
				`${ending(2, "start")}<sound dalsegno="s1"/>${bar}${ending(2, "discontinue", "right")}`,
				bar,
			),
		).toEqual([0, 1, 0, 0, 2, 3]);
	});

	// A To Coda or a Fine does nothing until the jump, and after the jump the
	// repeat plays once: at the end of the :| bar it acts once, before the
	// bar it was written on, as Dorico means it.
	test("a To Coda after a bar that closes a repeat acts before its own bar, not after it", () => {
		const coda = `${signs("coda")}<sound coda="c1"/>`;
		expect(
			orderOf(
				segno + bar,
				forward + bar + backward,
				`<sound tocoda="c1"/>${bar}`,
				`${bar}<sound dalsegno="s1"/>`,
				coda + bar,
			),
		).toEqual([0, 1, 1, 2, 3, 0, 1, 4]);
	});

	test("a Fine after a bar that closes a repeat ends play before its own bar", () => {
		expect(
			orderOf(
				bar,
				forward + bar + backward,
				`<sound fine="yes"/>${bar}`,
				`${bar}<sound dacapo="yes"/>`,
			),
		).toEqual([0, 1, 1, 2, 3, 0, 1]);
	});

	test("there, a To Coda moves and a D.S. beside it is taken on entering, each with its own words", () => {
		const coda = `${signs("coda")}<sound coda="c1"/>`;
		const ms = measuresOf(
			byDorico(
				xml`${[
					first(segno + bar),
					forward + bar + backward,
					`<sound tocoda="c1"/><sound dalsegno="s1"/>${words("To Coda")}${words("D.S. al Coda")}${bar}`,
					coda + bar,
				]
					.map((b, i) => measure(i + 1, b))
					.join("")}`,
			),
		);
		const texts = (i: number) => ms[i]?.marks.filter((k) => k.kind === "words").map((k) => k.text);
		const sounds = (i: number) =>
			ms[i]?.marks.filter((k) => k.kind === "sound").map((k) => Object.keys(k.node.attrs));
		expect(texts(1)).toEqual(["To Coda"]);
		expect(sounds(1)).toEqual([["tocoda"]]);
		expect(texts(2)).toEqual(["D.S. al Coda"]);
		expect(sounds(2)).toEqual([["dalsegno"]]);
		expect(ms[2]?.marks.filter((k) => k.enter).map((k) => k.kind)).toEqual(["sound", "words"]);
		// The D.S. before its own bar; then the To Coda at the end of the bar before.
		expect(playedOrder(ms)).toEqual([0, 1, 1, 0, 1, 3]);
	});

	test("there, a Fine after the same bar's notes stays at that bar's end", () => {
		const ms = measuresOf(
			byDorico(
				xml`${[
					first(bar),
					forward + bar + backward,
					`<sound tocoda="c1"/>${bar}<sound fine="yes"/>`,
					`${bar}<sound dacapo="yes"/>`,
				]
					.map((b, i) => measure(i + 1, b))
					.join("")}`,
			),
		);
		const sounds = (i: number) =>
			ms[i]?.marks.filter((k) => k.kind === "sound").map((k) => Object.keys(k.node.attrs));
		expect(sounds(1)).toEqual([["tocoda"]]);
		expect(sounds(2)).toEqual([["fine"]]);
	});

	// After the jump the first ending is not played, so a mark moved onto it
	// would never be reached: it stays, and is taken on entering its own bar.
	test("a To Coda at the start of a second ending is taken on entering it", () => {
		const coda = `${signs("coda")}<sound coda="c1"/>`;
		expect(
			orderOf(
				segno + forward + bar,
				ending(1, "start") + bar + ending(1, "stop", "right") + backward,
				`${ending(2, "start")}<sound tocoda="c1"/>${bar}${ending(2, "discontinue", "right")}`,
				`${bar}<sound dalsegno="s1"/>`,
				coda + bar,
			),
		).toEqual([0, 1, 0, 2, 3, 0, 4]);
	});

	// An ending runs over every measure under its bracket, not only the one that opens it.
	test("a To Coda after a two-bar first ending is taken on entering the second", () => {
		const coda = `${signs("coda")}<sound coda="c1"/>`;
		expect(
			orderOf(
				segno + forward + bar,
				ending(1, "start") + bar,
				bar + ending(1, "stop", "right") + backward,
				`${ending(2, "start")}<sound tocoda="c1"/>${bar}${ending(2, "discontinue", "right")}`,
				`${bar}<sound dalsegno="s1"/>`,
				coda + bar,
			),
		).toEqual([0, 1, 2, 0, 3, 4, 0, 5]);
	});

	test("a To Coda after a :| that follows a finished pair of endings moves, however the last ending was closed", () => {
		const coda = `${signs("coda")}<sound coda="c1"/>`;
		for (const close of ["discontinue", "stop"])
			expect([
				close,
				orderOf(
					segno + forward + bar,
					ending(1, "start") + bar + ending(1, "stop", "right") + backward,
					ending(2, "start") + bar + ending(2, close, "right"),
					forward + bar + backward,
					`<sound tocoda="c1"/>${bar}`,
					`${bar}<sound dalsegno="s1"/>`,
					coda + bar,
				),
			]).toEqual([close, [0, 1, 0, 2, 3, 3, 4, 5, 0, 2, 3, 6]]);
	});

	test("a To Coda after a plain :|, on a bar that opens a first ending, moves", () => {
		const coda = `${signs("coda")}<sound coda="c1"/>`;
		expect(
			orderOf(
				segno + bar,
				forward + bar + backward,
				`${forward}${ending(1, "start")}<sound tocoda="c1"/>${bar}${ending(1, "stop", "right")}${backward}`,
				ending(2, "start") + bar + ending(2, "discontinue", "right"),
				`${bar}<sound dalsegno="s1"/>`,
				coda + bar,
			),
		).toEqual([0, 1, 1, 2, 3, 4, 0, 1, 5]);
	});

	// On the segno's own bar the return from the D.S. arrives at the sign, not
	// through the bar line before it: the mark stays, acting at its bar's end.
	test("a To Coda after a :|, on the bar that carries the segno, stays on its bar", () => {
		const coda = `${signs("coda")}<sound coda="c1"/>`;
		expect(
			orderOf(
				bar,
				forward + bar + backward,
				`${segno}<sound tocoda="c1"/>${bar}`,
				`${bar}<sound dalsegno="s1"/>`,
				coda + bar,
			),
		).toEqual([0, 1, 1, 2, 3, 2, 4]);
	});

	// The To Coda arrives at the coda sign, not through the bar line before it:
	// what that bar is entered with (here a Fine, leading a second ending) is not met.
	test("a mark a bar is entered with is not met by play that arrives at the bar's sign", () => {
		const coda = `${signs("coda")}<sound coda="c1"/>`;
		expect(
			orderOf(
				`${segno}${forward}${bar}<sound tocoda="c1"/>`,
				ending(1, "start") + bar + ending(1, "stop", "right") + backward,
				`${ending(2, "start")}${coda}<sound fine="yes"/>${bar}${ending(2, "discontinue", "right")}`,
				`${bar}<sound dalsegno="s1"/>`,
				bar,
			),
		).toEqual([0, 1, 0, 2, 3, 0, 2, 3, 4]);
	});

	test("there, To Coda words beside a D.S. <sound> alone stay: no To Coda <sound> moves", () => {
		const ms = measuresOf(
			byDorico(
				xml`${[
					first(segno + bar),
					forward + bar + backward,
					`<sound dalsegno="s1"/>${words("To Coda")}${bar}`,
				]
					.map((b, i) => measure(i + 1, b))
					.join("")}`,
			),
		);
		expect(ms[1]?.marks.filter((k) => k.kind === "words")).toEqual([]);
		expect(ms[2]?.marks.filter((k) => k.kind === "words").map((k) => k.text)).toEqual(["To Coda"]);
	});

	test("after the last ending, with no :|, it acts at that ending's end", () => {
		expect(
			orderOf(
				segno + bar,
				forward + bar,
				ending(1, "start") + bar + ending(1, "stop", "right") + backward,
				ending(2, "start") + bar + ending(2, "discontinue", "right"),
				`<sound dalsegno="s1"/>${bar}`,
				bar,
			),
		).toEqual([0, 1, 2, 1, 3, 0, 1, 3, 4, 5]);
	});

	test("a tempo in the same <sound> as the jump stays on its bar", () => {
		const ms = measuresOf(
			byDorico(
				xml`${measure(1, first(segno + bar))}${measure(2, `<sound tempo="90" dalsegno="s1"/>${bar}`)}`,
			),
		);
		expect(playedOrder(ms)).toEqual([0, 0, 1]);
		expect(ms[1]?.marks.map((k) => k.node.attrs)).toEqual([{ tempo: "90" }]);
	});

	test("words spelling the jump move with it; other words at the start stay", () => {
		const ms = measuresOf(
			byDorico(
				xml`${measure(1, first(segno + bar))}${measure(2, `${words("D.S. al Fine")}${words("Verse")}<sound dalsegno="s1"/>${bar}`)}`,
			),
		);
		expect(ms[0]?.marks.filter((k) => k.kind === "words").map((k) => k.text)).toEqual([
			"D.S. al Fine",
		]);
		expect(ms[1]?.marks.map((k) => k.text)).toEqual(["Verse"]);
	});
});

describe("words move only with their <sound>", () => {
	const segno = `${signs("segno")}<sound segno="s1"/>`;
	/** One part, bars C D E F, in a file Dorico wrote; each body's `@` is where its chord goes. */
	const doricoBars = (bodies: string[]) =>
		byDorico(
			xml`${bodies
				.map((b, i) =>
					measure(
						i + 1,
						(i === 0 ? attributes("<divisions>1</divisions>") : "") +
							b.replace("@", chord("CDEF"[i] as string)),
					),
				)
				.join("")}`,
		);
	const cantPlace = (r: { diagnostics: { message: string }[] }) =>
		r.diagnostics.filter((d) => d.message.includes("can't place"));

	test("D.S. words before the notes, its <sound> after them: read as written", () => {
		const r = importMusicXml(
			doricoBars([`${segno}@`, "@", `${words("D.S.")}@<sound dalsegno="s1"/>`, "@"]),
		);
		expect(r.text).toContain("| Segno | C | D | E | D.S. |");
		expect(playedChords(r.text)).toEqual(["C", "D", "E", "C", "D", "E", "F"]);
		expect(cantPlace(r)).toEqual([]);
	});

	test("Fine words before the notes, its <sound> after them: read as written", () => {
		const r = importMusicXml(
			doricoBars(["@", `${words("Fine")}@<sound fine="yes"/>`, "@", '@<sound dacapo="yes"/>']),
		);
		expect(playedChords(r.text)).toEqual(["C", "D", "E", "F", "C", "D"]);
		expect(cantPlace(r)).toEqual([]);
	});

	test("To Coda words before the notes, its <sound> after them: read as written", () => {
		const r = importMusicXml(
			doricoBars([
				`${segno}@`,
				`${words("To Coda")}@<sound tocoda="c1"/>`,
				'@<sound dalsegno="s1"/>',
				`${signs("coda")}<sound coda="c1"/>@`,
			]),
		);
		expect(playedChords(r.text)).toEqual(["C", "D", "E", "C", "D", "F"]);
		expect(cantPlace(r)).toEqual([]);
	});

	test("D.S. words in one part, its <sound> after the notes in another: read as written", () => {
		const bar = note("C", 4, 4);
		const part = (id: string, bodies: string[]) =>
			`<part id="${id}">${bodies.map((b, i) => measure(i + 1, (i === 0 ? attributes("<divisions>1</divisions>") : "") + b)).join("")}</part>`;
		const r = importMusicXml(
			`<?xml version="1.0" encoding="UTF-8"?>${SCORE_OPEN}${DORICO}<part-list><score-part id="P1"><part-name>A</part-name></score-part><score-part id="P2"><part-name>B</part-name></score-part></part-list>${part(
				"P1",
				[chord("C"), chord("D"), words("D.S.") + chord("E"), chord("F")],
			)}${part("P2", [segno + bar, bar, `${bar}<sound dalsegno="s1"/>`, bar])}</score-partwise>`,
		);
		expect(playedChords(r.text).map((b) => b.split(" ")[0])).toEqual([
			"C",
			"D",
			"E",
			"C",
			"D",
			"E",
			"F",
		]);
		expect(cantPlace(r)).toEqual([]);
	});
});

describe("files the rule leaves alone, and several parts", () => {
	const bar = note("C", 4, 4);
	const twoParts = (top: string[], bottom: string[], software = "") => {
		const encoding = software
			? `<identification><encoding><software>${software}</software></encoding></identification>`
			: "";
		const part = (id: string, bodies: string[]) =>
			`<part id="${id}">${bodies.map((b, i) => measure(i + 1, (i === 0 ? attributes("<divisions>1</divisions>") : "") + b)).join("")}</part>`;
		return `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0">${encoding}<part-list><score-part id="P1"><part-name>A</part-name></score-part><score-part id="P2"><part-name>B</part-name></score-part></part-list>${part("P1", top)}${part("P2", bottom)}</score-partwise>`;
	};

	test("a jump at the start of a measure in the second part acts at the end of the bar before", () => {
		const r = importMusicXml(
			twoParts(
				[harmony("C") + bar, harmony("F") + bar, harmony("G") + bar],
				[`${signs("segno")}<sound segno="s1"/>${bar}`, bar, `<sound dalsegno="s1"/>${bar}`],
				"Dorico 6.2.31.6349",
			),
		);
		expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
		expect(playedChords(r.text).map((b) => b.split(" ")[0])).toEqual(["C", "F", "C", "F", "G"]);
	});

	test("only Dorico's files: any other writer, or none named, is read as written", () => {
		const order = (software: string) =>
			playedOrder(
				measuresOf(
					twoParts(
						[`${signs("segno")}<sound segno="s1"/>${bar}`, bar, `<sound dalsegno="s1"/>${bar}`],
						[bar, bar, bar],
						software,
					),
				),
			);
		expect(order("Dorico 6.2.31.6349")).toEqual([0, 1, 0, 1, 2]);
		for (const software of ["@barmark/musicxml 0.11.0", "MuseScore 4.6.0", ""])
			expect(order(software)).toEqual([0, 1, 2, 0, 1, 2]);
	});

	test("ireal-musicxml's shape, a jump at the start of the bar it ends, plays as written", () => {
		const below = (text: string, sound: string) =>
			`<direction placement="below"><direction-type><words>${text}</words></direction-type><sound ${sound}/></direction>`;
		const bodies = [
			chord("C"),
			below("Fine", 'fine="yes"') + chord("D"),
			chord("E"),
			below("D.C. al Fine", 'dacapo="yes"') + chord("F"),
		];
		const r = importMusicXml(
			`<?xml version="1.0" encoding="UTF-8"?>${SCORE_OPEN}<identification><encoding><software>@infojunkie/ireal-musicxml 2.1.1</software></encoding></identification><part-list><score-part id="P1"><part-name>Lead</part-name></score-part></part-list><part id="P1">${bodies
				.map((b, i) => measure(i + 1, (i === 0 ? attributes("<divisions>1</divisions>") : "") + b))
				.join("")}</part></score-partwise>`,
		);
		expect(playedChords(r.text)).toEqual(["C", "D", "E", "F", "C", "D"]);
	});
});

describe("an offset inside the <sound>, and marks across parts", () => {
	const bar = note("C", 4, 4);
	const segno = `${signs("segno")}<sound segno="s1"/>`;
	const forward = '<barline location="left"><repeat direction="forward"/></barline>';
	const backward = '<barline location="right"><repeat direction="backward"/></barline>';
	const firstOf = (bodies: string[]) =>
		bodies
			.map((b, i) => measure(i + 1, (i === 0 ? attributes("<divisions>1</divisions>") : "") + b))
			.join("");
	/** Two parts in a file Dorico wrote; part 1's bars carry chords C D E F. */
	const doricoParts = (top: string[], bottom: string[]) =>
		`<?xml version="1.0" encoding="UTF-8"?>${SCORE_OPEN}${DORICO}<part-list><score-part id="P1"><part-name>A</part-name></score-part><score-part id="P2"><part-name>B</part-name></score-part></part-list><part id="P1">${firstOf(
			top.map((b, i) => b.replace("@", harmony("CDEF"[i] as string) + bar)),
		)}</part><part id="P2">${firstOf(bottom)}</part></score-partwise>`;
	const firstChords = (text: string) => playedChords(text).map((b) => b.split(" ")[0]);
	const cantPlace = (r: { diagnostics: { message: string }[] }) =>
		r.diagnostics.filter((d) => d.message.includes("can't place"));

	test("a <sound> whose own <offset> puts it after the start acts at its bar's end", () => {
		const late = '<sound dalsegno="s1"><offset>2</offset></sound>';
		const ms = measuresOf(byDorico(xml`${firstOf([segno + bar, late + bar, bar])}`));
		expect(playedOrder(ms)).toEqual([0, 1, 0, 1, 2]);
		const inDirection = `<direction><direction-type><words>D.S.</words></direction-type>${late}</direction>`;
		const ms2 = measuresOf(byDorico(xml`${firstOf([segno + bar, inDirection + bar, bar])}`));
		expect(playedOrder(ms2)).toEqual([0, 1, 0, 1, 2]);
	});

	test("a <sound>'s own <offset> replaces its direction's (MusicXML 4.0's <sound>)", () => {
		const order = (direction: number, sound: number | null) => {
			const own = sound === null ? "" : `<offset>${sound}</offset>`;
			const d = `<direction><direction-type><words>D.S.</words></direction-type><offset>${direction}</offset><sound dalsegno="s1">${own}</sound></direction>`;
			return playedOrder(measuresOf(byDorico(xml`${firstOf([segno + bar, d + bar, bar])}`)));
		};
		// Direction 2, sound -2: the sound sits at -2, not at the start.
		expect(order(2, -2)).toEqual([0, 1, 0, 1, 2]);
		// Direction 2, sound 0: the sound sits at the start, so the jump moves to bar 1's end.
		expect(order(2, 0)).toEqual([0, 0, 1, 2]);
		// Direction 0, sound 2; direction 2, no offset of its own: neither at the start.
		expect(order(0, 2)).toEqual([0, 1, 0, 1, 2]);
		expect(order(2, null)).toEqual([0, 1, 0, 1, 2]);
	});

	test("a repeat closed in one part makes a jump in another part wait for it", () => {
		const r = importMusicXml(
			doricoParts(
				[`${segno}@`, `${forward}@${backward}`, "@", "@"],
				[bar, bar, `<sound dalsegno="s1"/>${bar}`, bar],
			),
		);
		expect(cantPlace(r)).toEqual([]);
		expect(firstChords(r.text)).toEqual(["C", "D", "D", "C", "D", "E", "F"]);
	});

	test("with several parts, the jump after a repeat is one bar line for them all", () => {
		const r = importMusicXml(
			doricoParts(
				[`${segno}@`, `${forward}@${backward}`, `<sound dalsegno="s1"/>${words("D.S.")}@`, "@"],
				[
					segno + harmony("A") + bar,
					forward + harmony("B") + bar + backward,
					`<sound dalsegno="s1"/>${words("D.S.")}${harmony("G")}${bar}`,
					harmony("F") + bar,
				],
			),
		);
		expect(cantPlace(r)).toEqual([]);
		expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
		expect(parseChart(r.text).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
		expect(firstChords(r.text)).toEqual(["C", "D", "D", "C", "D", "E", "F"]);
		expect(r.text).toMatch(/\| x2\n\| D\.S\. \|\n/);
	});

	test("words in one part go with the jump <sound> another part moves, with no warning", () => {
		const r = importMusicXml(
			doricoParts(
				[`${segno}@`, "@", `<sound dalsegno="s1"/>@`, "@"],
				[bar, bar, words("D.S.") + bar, bar],
			),
		);
		expect(firstChords(r.text)).toEqual(["C", "D", "C", "D", "E", "F"]);
		expect(cantPlace(r)).toEqual([]);
	});
});
