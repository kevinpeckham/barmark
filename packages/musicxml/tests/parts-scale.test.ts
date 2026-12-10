/**
 * A chart of several parts is read once, however many parts it has: the
 * export once read the whole text again for every part and line, so a
 * 15-part, 500-bar big-band chart (100 KB) took 8 seconds, and four times
 * the parts took sixteen times as long.
 */
import { expect, test } from "bun:test";
import { parseChart } from "barmark";
import { growth, TIMING_TIMEOUT } from "../../../test-support/growth.js";
import { exportMusicXml } from "../src/index.js";

/** `n` parts, each with `bars` bars of its own, in systems of four bars. */
const band = (n: number, bars: number) => {
	const labels = Array.from({ length: n }, (_, i) => `P${i}`);
	const system = (p: string) =>
		`${p} | {E5}_{E4} {C5} -- ^{C5} | {D4} / / / | {F4} {A4} / {E5} | % |`;
	return [
		...labels.map((p) => `part: ${p} = Piano`),
		"",
		...Array.from({ length: bars / 4 }, () => `${labels.map(system).join("\n")}\n`),
	].join("\n");
};

/** A piano's two hands on named lines, `bars` bars each, beside `n - 1` other parts. */
const hands = (n: number, bars: number) => {
	const others = Array.from({ length: n - 1 }, (_, i) => `P${i}`);
	const cells = "| {E4 G4} / / / | {F4 A4} / / / | {C3} / {G3} / | % |";
	return [
		"part: Pno = Piano",
		...others.map((p) => `part: ${p} = Flute`),
		"",
		...Array.from({ length: bars / 4 }, () =>
			[`Pno.RH ${cells}`, `Pno.LH ${cells}`, ...others.map((p) => `${p} ${cells}`), ""].join("\n"),
		),
	].join("\n");
};

/** Exports `text`, failing the test if the export does. */
const exported = (text: string) => () => {
	const r = exportMusicXml(text);
	if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("; "));
};

for (const [name, chart] of [
	["parts", band],
	["parts beside a part of two lines", hands],
] as const)
	test(
		`four times the ${name}, each as long, export in under ten times the time`,
		() => {
			// Four times the parts write four times the music: about 3.5 now, 11 to 14 when each part read the text again.
			expect(
				growth(exported(chart(10, 40)), exported(chart(40, 40)), { balance: 4, under: 10 }),
			).toBeLessThan(10);
		},
		TIMING_TIMEOUT,
	);

/** `n` parts of one plain bar each, in one system (more bars and the parser stops a chart of so many parts). */
const crowd = (n: number) => {
	const labels = Array.from({ length: n }, (_, i) => `P${i}`);
	return [
		...labels.map((p) => `part: ${p} = Piano`),
		"",
		...labels.map((p) => `${p} | C |`),
		"",
	].join("\n");
};

test(
	"one part exported alone is the only part extracted: it takes under two and a half parses of the chart",
	() => {
		const text = crowd(2400);
		const alone = () => {
			const r = exportMusicXml(text, { part: "P0" });
			if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("; "));
		};
		// About 1: the chart parsed, one part of it extracted and written. Extracting all 2,400 to keep one made it 4.
		expect(growth(() => parseChart(text), alone, { under: 2.5 })).toBeLessThan(2.5);
	},
	TIMING_TIMEOUT,
);
