/**
 * A verse no pass sings is not read again, nor kept, for each meter its bar
 * is replayed in: a chart's cost is its written size plus its plays (Vercel
 * finding 31). With a voice part every row is still checked against the
 * voice's notes, and a row the pass sings is read once for both.
 */
import { expect, test } from "bun:test";
import { growth, TIMING_TIMEOUT } from "../../../../test-support/growth.js";
import { parseChart } from "../../src/chart/parse.js";

const VOICE = "part: V = Voice, instrument: voice";

/** The `i`th of `count` different legal meters: 1/4 to 32/4, then 1/8 on. */
const meter = (i: number) => `${(i % 32) + 1}/${i < 32 ? 4 : 8}`;
const replays = (count: number) =>
	Array.from({ length: count }, (_, i) => `\ntime: ${meter(i)}\n## A`);
const syllables = (n: number) => Array(n).fill("a").join("_");

/** A repeated bar under verse 1 and a verse 3 of `n` syllables no pass sings, its section replayed in `meters` meters. */
const unsung = (n: number, meters: number) =>
	["## A", "|: C :|", "lyrics 1: | la |", `lyrics 3: | ${syllables(n)} |`, ...replays(meters)].join(
		"\n",
	);

/** One bar singing `n` syllables, replayed in `meters` meters: sung by a voice part's note, or under a plain chord. */
const sung = (n: number, meters: number, voice: boolean) =>
	[
		...(voice ? [VOICE] : []),
		"## A",
		voice ? "V | {C4} |" : "| C |",
		`lyrics: | ${syllables(n)} |`,
		...replays(meters),
	].join("\n");

const errors = (text: string) => parseChart(text).diagnostics.filter((d) => d.severity === "error");

test(
	"an unsung verse costs its length once, not once per replay meter",
	() => {
		const [few, many] = [unsung(50_000, 2), unsung(50_000, 40)];
		expect(errors(many)).toEqual([]);
		const p = parseChart(many);
		expect(p.bars).toHaveLength(82);
		expect(
			p.bars.every((b) => b.lyrics === undefined || b.lyrics.every((l) => l.verse === 1)),
		).toBe(true);
		expect(p.diagnostics.map((d) => d.message)).toContain(
			"verse 3 is never sung: no pass of its repeat is pass 3",
		);
		// Twenty times the meters, the same written size: the old read of the verse per meter took several times as long.
		expect(
			growth(
				() => parseChart(few),
				() => parseChart(many),
				{ runs: 3, repeat: 4, under: 2.5 },
			),
		).toBeLessThan(2.5);
	},
	TIMING_TIMEOUT,
);

test("a verse no pass sings is still checked against the voice's notes", () => {
	expect(
		parseChart(`${VOICE}\nV |: {C4} / :|\nlyrics 3: | a b |\n`).diagnostics.map(
			(d) => `${d.line} ${d.message}`,
		),
	).toEqual([
		"2 passes 1 and 2 of this repeat sing nothing: its bars have verse 3",
		'3 "b" falls where the voice starts no note',
		"3 verse 3 is never sung: no pass of its repeat is pass 3",
	]);
});

test(
	"a verse a voice sings is read once in each meter, for its check and its singing",
	() => {
		const [plain, voiced] = [sung(20_000, 32, false), sung(20_000, 32, true)];
		expect(errors(voiced)).toEqual([]);
		expect(parseChart(voiced).bars).toHaveLength(33);
		// The same syllables sung in the same meters; reading them twice for the voice took nearly twice as long.
		expect(
			growth(
				() => parseChart(plain),
				() => parseChart(voiced),
				{ runs: 3, under: 1.4 },
			),
		).toBeLessThan(1.4);
	},
	TIMING_TIMEOUT,
);
