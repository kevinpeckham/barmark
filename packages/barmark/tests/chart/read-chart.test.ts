/**
 * `readChart`: a chart read once and parsed several ways. Each parse it
 * gives is the one `parseChart` or `extractPart` gives of the same text,
 * whatever was asked of the reading before: nothing one parse does shows
 * in another.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { growth, TIMING_TIMEOUT } from "../../../../test-support/growth.js";
import { extractPart, parseChart, readChart } from "../../src/index.js";
import { ROOT } from "./fixtures.js";

/** Every chart in a folder, by path. */
const chartsIn = (dir: string): [string, string][] =>
	readdirSync(join(ROOT, dir))
		.filter((f) => f.endsWith(".chart.md"))
		.map((f) => [`${dir}/${f}`, readFileSync(join(ROOT, dir, f), "utf8")]);

/** Small charts for what the files don't hold: a choir, a bare line beside named lines, errors, no parts. */
const SMALL: [string, string][] = [
	["no parts", "# Song\n| C | F |\nlyrics: | la | la |\n"],
	["one part", "part: Gtr = Guitar\n| C | F |\n"],
	[
		"a choir",
		[
			"part: S = Soprano, instrument: voice",
			"part: A = Alto",
			"part: Pno = Piano",
			"S |: {E5}:Glo- {D5}:ri- :|",
			"A |: {C5}:Glo- {B4}:a :|",
			"Pno |: C G :|",
			"lyrics: 2. | A- men |",
			"| F | G | D.C. |",
			"",
		].join("\n"),
	],
	[
		"lines and a bare line",
		[
			"part: Pno = Piano",
			"part: Bass = Bass",
			"Pno | C | % |",
			"Pno.RH | {E4 G4} / | {F4 A4} / |",
			"Pno.LH | {C3} / | {F2} / |",
			"Bass | {C2} / | -- |",
			"| G7 |",
			"",
		].join("\n"),
	],
	[
		"errors and warnings on several parts' lines",
		["part: A = Alto", "part: B = Bass", "A | C Z9 |", "B | Q | x0", "C | D |", ""].join("\n"),
	],
	["an unknown label", "part: A = Alto\npart: B = Bass\nA | C |\nB | D |\n"],
];

const CHARTS: [string, string][] = [
	...chartsIn("examples"),
	...chartsIn("packages/musicxml/tests/fixtures"),
	...chartsIn("packages/musicxml/tests/fixtures/import"),
	...chartsIn("packages/lyricsheet/tests/fixtures"),
	...SMALL,
];

/** Every extract a chart has to ask for: each part, each of its lines, and two it doesn't have. */
function asks(text: string): [string, string | undefined][] {
	const out: [string, string | undefined][] = [
		["Nobody", undefined],
		["", undefined],
	];
	for (const p of parseChart(text).parts) {
		const label = p.label ?? "";
		out.push([label, undefined], [label.toUpperCase(), undefined], [label, "No such line"]);
		for (const name of p.lines ?? []) out.push([label, name]);
	}
	return out;
}

describe("a chart read once gives the parses a fresh read gives", () => {
	for (const [name, text] of CHARTS)
		test(name, () => {
			const reading = readChart(text);
			const all = asks(text);
			expect(reading.parse()).toEqual(parseChart(text));
			// Twice round, and backwards the second time: an extract changes nothing a later one reads.
			for (const [label, line] of [...all, ...all.toReversed()])
				expect(reading.part(label, line)).toEqual(extractPart(text, label, line));
			expect(reading.parse()).toEqual(parseChart(text));
		});
});

test("the parses of one reading are separate values: each can be asked again", () => {
	const text = SMALL[2]?.[1] ?? "";
	const reading = readChart(text);
	expect(reading.parse()).not.toBe(reading.parse());
	expect(reading.part("S")).not.toBe(reading.part("S"));
	expect(reading.part("S")?.parts).toEqual([
		{ label: "S", name: "Soprano", instrument: "voice", sings: "" },
	]);
});

/** `n` parts, each with `bars` busy bars of its own, in systems of four bars. */
const band = (n: number, bars: number) => {
	const labels = Array.from({ length: n }, (_, i) => `P${i}`);
	const system = (p: string) => `${p} | {E5}_{E4} {C5} -- ^{C5} | Cmaj7 / F7 / | {D4} / / / | % |`;
	return [
		...labels.map((p) => `part: ${p} = Piano`),
		...Array.from({ length: bars / 4 }, () => labels.map(system).join("\n")),
		"",
	].join("\n\n");
};

test(
	"every part from one reading takes under a third of reading the chart for each",
	() => {
		const text = band(16, 60);
		const labels = parseChart(text).parts.map((p) => p.label ?? "");
		expect(labels).toHaveLength(16);
		const each = () => {
			for (const l of labels) extractPart(text, l);
		};
		const once = () => {
			const reading = readChart(text);
			for (const l of labels) reading.part(l);
		};
		// About a twelfth: reading the text is most of an extract's work.
		expect(growth(once, each)).toBeGreaterThan(3);
	},
	TIMING_TIMEOUT,
);
