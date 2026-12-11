/**
 * A To Coda, Fine or jump that leads an ending's bar line is taken on
 * entering that ending. A file holds such a mark on the measure written
 * before it, and for an ending that is not the measure played before it:
 * a later ending follows the first ending's last measure in the file and
 * the repeat's body in play. The chart then goes in play order.
 */
import { describe, expect, test } from "bun:test";
import { importMusicXml } from "../src/index.js";
import { xmlOf } from "./helpers.js";
import { played } from "./import/played.js";
import { expected, play } from "./play.js";

const plays = (text: string) => {
	const xml = xmlOf(text);
	expect(play(xml)).toEqual(expected(text));
	return xml;
};

describe("a To Coda, Fine or jump leading an ending's bar line", () => {
	test("a To Coda leading a second ending is taken on entering it after the jump", () => {
		const text =
			"|: Segno | C |\n|1 D :|\n|2 To Coda | E |\n| F | D.S. al Coda |\n\n## Coda\n| Coda | G | A |\n";
		plays(text);
		// And our own import of the file plays what the chart plays.
		const r = importMusicXml(xmlOf(text));
		expect(played(r.text)).toEqual(played(text));
	});
	test("a Fine leading a second ending ends play on entering it", () => {
		plays("|: C |\n|1 D :|\n|2 Fine | E |\n| F | D.C. al Fine |\n| G | A |\n");
	});
	test("a jump leading a second ending is taken once the first has played", () => {
		plays("| Segno | C |\n|: D |\n|1 E :|\n|2 D.S. | F |\n| G |\n");
	});
	test("a To Coda leading a first ending is never reached after the jump", () => {
		plays(
			"|: Segno | C |\n|1 To Coda | D :|\n|2 E |\n| F | D.S. al Coda |\n\n## Coda\n| Coda | G |\n",
		);
	});
	test("a third ending's too", () => {
		plays(
			"|: Segno | C |\n|1 D :|\n|2 E :|\n|3 To Coda | F |\n| G | D.S. al Coda |\n\n## Coda\n| Coda | A |\n",
		);
	});
	test("a mark later in an ending stays in the file as written, endings kept", () => {
		const xml = plays(
			"|: Segno | C |\n|1 D :|\n|2 E | To Coda | F |\n| G | D.S. al Coda |\n\n## Coda\n| Coda | A |\n",
		);
		expect(xml).toContain("<ending");
	});
	test("a To Coda leading a bar line that starts no ending stays in the file as written", () => {
		const xml = plays(
			"| Segno | C |\n|: D :|\n| E |\n| To Coda | F |\n| G | D.S. al Coda |\n\n## Coda\n| Coda | A |\n",
		);
		expect(xml).toContain("tocoda=");
		expect(xml).toContain("<repeat");
	});
	test("a jump leading a first ending is taken on the first pass, as the file has it", () => {
		const xml = plays("| Segno | C |\n|: D |\n|1 D.S. | E :|\n|2 F |\n");
		expect(xml).toContain("dalsegno=");
	});
});
