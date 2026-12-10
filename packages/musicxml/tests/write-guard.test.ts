/**
 * What the export answers when writing fails: a chart written once can
 * still be too large for a JavaScript string (1,400 bars of 32/2 under two
 * long lyric rows reached `RangeError: Invalid string length` after 18 s
 * and a gigabyte). The guard is tested with writers that throw, so no test
 * builds a gigabyte.
 */
import { describe, expect, test } from "bun:test";
import { TooLarge, TooMuchWork } from "../src/budget.js";
import { guarded } from "../src/score.js";

const written = { ok: true as const, xml: "<score-partwise/>", diagnostics: [] };
const throwing = (e: Error) => () => {
	throw e;
};

describe("the export's guard", () => {
	test("a writer that succeeds: its answer", () => {
		expect(guarded(() => written)).toBe(written);
	});

	test("a RangeError while writing (a string or a stack too large): refused as too large, saying what to do", () => {
		for (const e of [
			new RangeError("Invalid string length"),
			new RangeError("Maximum call stack size exceeded"),
		])
			expect(guarded(throwing(e))).toEqual({
				ok: false,
				tooLarge: true,
				diagnostics: [
					{
						line: 0,
						severity: "error",
						message:
							"the chart is too large to write as MusicXML: export one part, or split the chart",
						token: "",
					},
				],
			});
	});

	test("the work budget and maxLength: refused as before", () => {
		expect(guarded(throwing(new TooMuchWork()))).toMatchObject({ ok: false, tooLarge: true });
		expect(guarded(throwing(new TooLarge()), 100)).toMatchObject({
			ok: false,
			tooLarge: true,
			diagnostics: [{ message: "the MusicXML would be longer than 100 characters" }],
		});
	});

	test("any other error still propagates", () => {
		expect(() => guarded(throwing(new TypeError("a bug")))).toThrow("a bug");
		expect(() => guarded(throwing(new TooLarge()))).toThrow(TooLarge);
	});
});
