/** Text lines in a score of many parts: each line is read against the parts once, not the parts read again for every line. */
import { expect, test } from "bun:test";
import { growth, TIMING_TIMEOUT } from "../../../../test-support/growth.js";
import { importMusicXml } from "../../src/index.js";

/** `parts` parts of one measure, each with a chord and a line of text below the staff (led by its own label when `labelled`). */
function score(parts: number, labelled = false): string {
	let list = "";
	let body = "";
	for (let p = 0; p < parts; p++) {
		list += `<score-part id="P${p}"><part-name>A${p}</part-name></score-part>`;
		body += `<part id="P${p}"><measure number="1"><attributes><divisions>1</divisions></attributes><direction placement="below"><direction-type><words>${labelled ? `A${p} | ` : ""}line ${p}</words></direction-type></direction><harmony><root><root-step>C</root-step></root><kind>major</kind></harmony><note><pitch><step>B</step><octave>4</octave></pitch><duration>4</duration><notehead>slash</notehead></note></measure></part>`;
	}
	return `<?xml version="1.0"?><score-partwise version="4.0"><part-list>${list}</part-list>${body}</score-partwise>`;
}

test(
	"a text line in every part of many imports in time linear in the parts",
	() => {
		for (const labelled of [false, true]) {
			const [small, large] = [score(40, labelled), score(400, labelled)];
			expect(importMusicXml(large).text).toContain("line 399");
			const ratio = growth(
				() => importMusicXml(small),
				() => importMusicXml(large),
				{ balance: 10, under: 25 },
			);
			// Ten times the parts and lines: about ten times the time, not a hundred.
			expect(ratio).toBeLessThan(25);
		}
	},
	TIMING_TIMEOUT,
);
