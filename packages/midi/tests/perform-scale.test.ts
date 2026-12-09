/**
 * Loops in the performance that once grew as a product of two sizes the
 * export's charge counts only as a sum (the review of the export's limit):
 * fermatas against tempo points, singing parts against played bars, holds
 * against the notes they hold, and a melodic line's note-set scan against
 * the plays of a repeat.
 */
import { describe, expect, test } from "bun:test";
import { parseChart } from "barmark";
import { growth, TIMING_TIMEOUT } from "../../../test-support/growth.js";
import { perform } from "../src/perform/perform.js";
import { tracksOf } from "../src/perform/tracks.js";

const rep = (s: string, n: number, sep = " ") => Array.from({ length: n }, () => s).join(sep);

describe("the performance's loops are linear", () => {
	test(
		"fermatas times tempo points: twice the plays of a fermata'd ramp, about twice the time",
		() => {
			// Each play: a [32/2] bar under the rit. (256 tempo points) and a fermata.
			const ramp = (n: number) =>
				parseChart(`time: 1/16, tempo: 120\n| C |\ntempo: rit. to 60\n| [32/2] C | ... | x${n}\n`);
			const [small, large] = [ramp(100), ramp(400)];
			const ratio = growth(
				() => perform(small),
				() => perform(large),
				{ balance: 4, under: 8 },
			);
			// Quadratic would be about 16.
			expect(ratio).toBeLessThan(8);
		},
		TIMING_TIMEOUT,
	);

	test(
		"singing parts: as many parts with as many fewer bars take about the same time",
		() => {
			const choir = (parts: number, bars: number) => {
				let text = "";
				for (let i = 0; i < parts; i++) text += `part: P${i} = Voice ${i}, instrument: voice\n`;
				for (let i = 0; i < parts; i++) text += `P${i} | {G4}:la | x${bars}\n`;
				return parseChart(text);
			};
			const [few, many] = [choir(10, 400), choir(80, 50)];
			const ratio = growth(
				() => perform(few),
				() => perform(many),
				{ under: 4 },
			);
			// Growing with parts × bars × parts would be about 8.
			expect(ratio).toBeLessThan(4);
		},
		TIMING_TIMEOUT,
	);

	test(
		"singing parts of one bar each: four times the parts, about four times the time",
		() => {
			const choir = (parts: number) => {
				let text = "";
				for (let i = 0; i < parts; i++) text += `part: P${i} = Voice ${i}, instrument: voice\n`;
				for (let i = 0; i < parts; i++) text += `P${i} | {G4}:la |\n`;
				return parseChart(text);
			};
			const [small, large] = [choir(600), choir(2400)];
			const ratio = growth(
				() => perform(small),
				() => perform(large),
				{ balance: 4, under: 8 },
			);
			// Each label resolved over every part and track would be about 16.
			expect(ratio).toBeLessThan(8);
		},
		TIMING_TIMEOUT,
	);

	test(
		"holds times notes: eight times the notes under the same holds, far less than eight times the time",
		() => {
			const held = (notes: number) => parseChart(`| {${rep("C", notes)}} ${rep("/", 4000)} |\n`);
			const [small, large] = [held(50), held(400)];
			const ratio = growth(
				() => perform(small),
				() => perform(large),
				{ under: 3 },
			);
			expect(ratio).toBeLessThan(3);
		},
		TIMING_TIMEOUT,
	);

	test(
		"a melodic part's note-set scan reads each written bar once, however often it plays",
		() => {
			const melodic = (plays: number) =>
				parseChart(`part: V = Voice, instrument: voice\n| ${rep("C", 20_000)} | x${plays}\n`);
			const [small, large] = [melodic(1000), melodic(10_000)];
			const ratio = growth(
				() => tracksOf(small),
				() => tracksOf(large),
				{ under: 4 },
			);
			// Scanning every play would be about 10.
			expect(ratio).toBeLessThan(4);
		},
		TIMING_TIMEOUT,
	);
});
