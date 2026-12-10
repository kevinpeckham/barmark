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
	// What a voice remembers shows here: a row that opens on a hold reads what the bar before sang.
	// A voice shared by two parses of a reading would carry the first one's last note into the second.
	[
		"a row that holds over from the bar before",
		[
			"part: V = Vox, instrument: voice",
			"part: B = Bass",
			"V | {C4} {D4} | {E4} {F4} |",
			"B | C | F |",
			"lyrics: | / la | la / |",
			"",
		].join("\n"),
	],
	[
		"verses in a repeat, with a hold across its passes",
		[
			"part: V = Vox, instrument: voice",
			"part: B = Bass",
			"V |: {C4}:la {D4}:/ | {E4} {F4} :|",
			"B |: C | F :|",
			"lyrics 2: | / lo | lo / |",
			"lyrics 3: | li / | / li |",
			"",
		].join("\n"),
	],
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

test("a label that is no string names no part, from a reading or from the text: neither throws", () => {
	// Only a caller without types gets here; a chart with no parts answered null before, one with parts threw.
	const none = undefined as unknown as string;
	for (const text of ["| C |\n", "part: A = Alto\npart: B = Bass\nA | C |\nB | D |\n"]) {
		expect(extractPart(text, none)).toBeNull();
		expect(readChart(text).part(none)).toBeNull();
		expect(readChart(text).part(none, "RH")).toBeNull();
	}
});

test("an extract's part and the one in its parts are equal and separate when it sings, as two reads gave them", () => {
	const part = readChart(
		"part: S = Soprano, instrument: voice\npart: B = Bass\nS | {C4}:la |\nB | C |\n",
	).part("S");
	const soprano = { label: "S", name: "Soprano", instrument: "voice" as const, sings: "" };
	expect(part?.part).toEqual(soprano);
	expect(part?.parts).toEqual([soprano]);
	expect(part?.parts[0]).not.toBe(part?.part);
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

/** `n` parts that each sing one bar of their own. */
const choir = (n: number) => {
	const labels = Array.from({ length: n }, (_, i) => `P${i}`);
	return [
		...labels.map((p) => `part: ${p} = Voice`),
		...labels.map((p) => `${p} | {C4}:la |`),
		"",
	].join("\n");
};

test(
	"a choir's extracts each make their own voice: four times the singers, under ten times as long",
	() => {
		const all = (n: number) => {
			const text = choir(n);
			return () => {
				const reading = readChart(text);
				for (let i = 0; i < n; i++) reading.part(`P${i}`);
			};
		};
		expect(readChart(choir(3)).part("P2")?.parts[0]?.sings).toBe("");
		// Each extract walks the chart's lines, so four times the parts is more than four times
		// the work: about 6. A voice for every singer at every extract made it 16.
		expect(growth(all(300), all(1200), { balance: 4, under: 10 })).toBeLessThan(10);
	},
	TIMING_TIMEOUT,
);
