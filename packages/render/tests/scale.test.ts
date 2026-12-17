/** Long charts: nothing in the layout may grow faster than the chart. */
import { expect, test } from "bun:test";
import { growth, TIMING_TIMEOUT } from "../../../test-support/growth.js";
import { layoutChart, renderChart } from "../src/index.js";

/**
 * The limit of every test here: ten times the input may cost at most 20 times as long. Linear
 * measures about 10 and a quadratic path about 100, so 20 tells them apart with room on both sides.
 */
const LINEAR = 20;

/**
 * How much longer `large`, ten times `small`, takes: alternated, balanced best-of-three runs,
 * measured again when it comes out at the limit (`growth`'s `under`), since the "melody off"
 * test once read 20.04 on a busy machine where it measures 7 to 15 alone.
 */
const tenfold = (small: () => unknown, large: () => unknown) =>
	growth(small, large, { balance: 10, under: LINEAR });

const layoutGrowth = (small: string, large: string) =>
	tenfold(
		() => layoutChart(small),
		() => layoutChart(large),
	);

const lines = (count: number) => "| D | G |\n".repeat(count);

test(
	"a long chart with no parts lays out in linear time: each line doesn't read every bar",
	() => {
		expect(layoutGrowth(lines(200), lines(2000))).toBeLessThan(LINEAR);
	},
	TIMING_TIMEOUT,
);

/** A lead sheet with a guitar: a voice line with syllables, a guitar line and a verse 2 row, `count` systems of them. */
const systems = (count: number) =>
	`part: V = Voice, instrument: voice\npart: G = Guitar\n${"V | {C4}:la {D4}:li | {E4}:lo |\nG | C | G |\nlyrics 2: | ha he | ho |\n---\n".repeat(count)}`;

test(
	"a long chart of parts and lyric rows lays out in linear time: each line finds its own bars",
	() => {
		expect(layoutGrowth(systems(200), systems(2000))).toBeLessThan(LINEAR);
	},
	TIMING_TIMEOUT,
);

/** Ten times the written slots or syllables and ten times the plays: linear is ten times as long, the product a hundred. */
const played = {
	"a lyric row's syllables": (n: number) => `| C | x${n}\nlyrics: | ${"la ".repeat(n)}|\n`,
	"a melody's syllables": (n: number) => `| ${"{C4}:la ".repeat(n)}| x${n}\n`,
	"slots with the pedal": (n: number) => `| +C ${"C ".repeat(n - 2)}*C | x${n}\n`,
};

for (const [shape, chart] of Object.entries(played))
	test(
		`one bar of many ${shape} played many times lays out in time linear in the two, not their product`,
		() => {
			expect(layoutGrowth(chart(500), chart(5000))).toBeLessThan(LINEAR);
		},
		TIMING_TIMEOUT,
	);

/** A lead-sheet section of one long melody bar, replayed `n` times; with the melody off each replay draws one chord bar. */
const replayed = (n: number) =>
	`part: V = Voice, instrument: voice\ntime: 4/4\n\n## A\nV | C |\nV.Mel | ${"{C4} ".repeat(n)}|\n\n${"## A\n\n".repeat(n)}`;

test(
	"melody off: a long melody replayed many times is read once, not once a replay",
	() => {
		const off = (text: string) => () => layoutChart(text, { melody: false });
		// Back at 200 and 2,000 since a replay finds its own bars by search (2026-12-12): at
		// 100 and 1,000 for two days while each replay walked every bar of its line.
		expect(tenfold(off(replayed(200)), off(replayed(2000)))).toBeLessThan(LINEAR);
	},
	TIMING_TIMEOUT,
);

/** One chord bar over a melody bar of `n` melismas (`la_/`): with the melody off, the words draw by beat, held places dropped. */
const melismas = (n: number) =>
	`part: V = Voice, instrument: voice\ntime: 4/4\n\nV | C |\nV.Mel | ${"{C4}_{C4} ".repeat(n)}|\nlyrics 1: | ${"la_/ ".repeat(n)}|\n`;

test(
	"melody off: a long row of melismas under a left-out melody lays out in linear time",
	() => {
		const off = (text: string) => () => layoutChart(text, { melody: false });
		expect(tenfold(off(melismas(100)), off(melismas(1000)))).toBeLessThan(LINEAR);
	},
	TIMING_TIMEOUT,
);

/** A section of two bars with words, replayed `n` times: each replay's rows find their own bars. */
const replays = (n: number) => `## A\n| C | D |\nlyrics: | la | lo |\n\n${"## A\n\n".repeat(n)}`;

test(
	"a section replayed many times lays out in linear time, played numbers and words included",
	() => {
		const numbered = (text: string) => () => layoutChart(text, { barNumbers: "played" });
		expect(tenfold(numbered(replays(300)), numbered(replays(3000)))).toBeLessThan(LINEAR);
	},
	TIMING_TIMEOUT,
);

/** `n` sections (a bar played `n` times, its replays' headings cheap to read), then `n` rows under one last heading. */
const sectionsThenRows = (n: number) =>
	`## A\n| C |\n${"## A\n".repeat(n)}## Last\n${"| C |\n".repeat(n)}`;

test(
	"played numbers: many sections and many rows lay out in linear time, each row not reading every section",
	() => {
		const numbered = (text: string) => () => layoutChart(text, { barNumbers: "played" });
		expect(tenfold(numbered(sectionsThenRows(400)), numbered(sectionsThenRows(4000)))).toBeLessThan(
			LINEAR,
		);
	},
	TIMING_TIMEOUT,
);

/** A bar of `n` chords, replayed `n` times: one diagram, its chords read once. */
const chordsReplayed = (n: number) => `## A\n| ${"C ".repeat(n)}|\n\n${"## A\n\n".repeat(n)}`;

test(
	"guitar diagrams: a long bar replayed many times reads its chords once, not once a replay",
	() => {
		const guitar = (text: string) => () => layoutChart(text, { chordDiagrams: "guitar" });
		expect(tenfold(guitar(chordsReplayed(100)), guitar(chordsReplayed(1000)))).toBeLessThan(LINEAR);
	},
	TIMING_TIMEOUT,
);

/** Two unreadable tokens of `50n` characters each in a bar its section's `n` replays draw again. */
const twoTokens = (n: number) =>
	`## A\n| Q${"z".repeat(50 * n)} H${"z".repeat(50 * n)} |\n\n${"## A\n".repeat(n)}`;

test(
	"long unreadable tokens replayed many times render in linear time: no replay reads their messages again",
	() => {
		expect(
			tenfold(
				() => renderChart(twoTokens(200)),
				() => renderChart(twoTokens(2000)),
			),
		).toBeLessThan(LINEAR);
	},
	TIMING_TIMEOUT,
);

/**
 * How many elements `Array.prototype.find` and `filter` read, during `run`, in
 * arrays whose first element `kind` accepts: a count that a search per row or
 * per replay would multiply, where a timing test can't see it beside the parse.
 */
function elementsRead(kind: (x: unknown) => boolean, run: () => unknown): number {
	const { find, filter } = Array.prototype;
	let read = 0;
	const counted = <F extends (...a: never[]) => unknown>(f: F) =>
		function (this: unknown[], ...args: Parameters<F>) {
			if (kind(this[0])) read += this.length;
			return f.apply(this, args);
		};
	Array.prototype.find = counted(find) as typeof find;
	Array.prototype.filter = counted(filter) as typeof filter;
	try {
		run();
	} finally {
		Array.prototype.find = find;
		Array.prototype.filter = filter;
	}
	return read;
}

const has = (key: string) => (x: unknown) => typeof x === "object" && x !== null && key in x;

test("a chart of many replays reads no section list and no line's bars once a replay", () => {
	const n = 2000;
	const read = (kind: (x: unknown) => boolean) =>
		elementsRead(kind, () => layoutChart(replays(n), { barNumbers: "played" }));
	// Section occurrences have `replayOf`, played bars `written`: a search per replay reads about
	// n * n (4,000,000 and 16,000,000 here). The layout reads the bars about eight times over
	// (16,010), so the limit leaves room for more whole passes and none for a pass per replay.
	expect(read(has("replayOf"))).toBeLessThan(100 * n);
	expect(read(has("written"))).toBeLessThan(100 * n);
});
