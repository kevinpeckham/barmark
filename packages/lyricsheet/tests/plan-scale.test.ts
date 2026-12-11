/**
 * Planning stacked verses costs the bars and the words, not the verses
 * times the bars: a verse is planned from the bars it sings on.
 */
import { expect, test } from "bun:test";
import { parseChart } from "barmark";
import { growth, TIMING_TIMEOUT } from "../../../test-support/growth.js";
import { occurrences } from "../src/export/plan.js";

/** A section of `bars` bars with `verses` verses stacked on its first bar only. */
function stacked(verses: number, bars: number) {
	const sung = Array.from({ length: verses }, (_, i) => `lyrics ${i + 1}: | w${i} |\n`).join("");
	const rest = Array.from(
		{ length: Math.ceil((bars - 1) / 100) },
		(_, r) => `|${" C |".repeat(Math.min(100, bars - 1 - r * 100))}`,
	).join("\n");
	const parse = parseChart(`# T\n## V\n| C |\n${sung}${rest}\n`);
	if (parse.bars.length !== bars) throw new Error(`${parse.bars.length} bars`);
	return parse;
}

test(
	"3,200 verses stacked on one bar of a 2,000-bar section plan in about the time of a 200-bar one's",
	() => {
		const small = stacked(3200, 200);
		const large = stacked(3200, 2000);
		expect(occurrences(large)).toHaveLength(3200);
		// Bars plus words is 5,200 against 3,400: about 1.5. A bar array per verse is ten times the bars: 10.
		const ratio = growth(
			() => occurrences(small),
			() => occurrences(large),
			{ under: 3, repeat: 5 },
		);
		expect(ratio).toBeLessThan(3);
	},
	TIMING_TIMEOUT,
);
