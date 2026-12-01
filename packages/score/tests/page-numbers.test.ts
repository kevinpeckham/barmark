/**
 * The Score view prints the bar grid's numbers (grammar A.7): every number the
 * grid gives a row is a measure's number in what Verovio reads, in every part,
 * and where the score writes nothing out but replays, the measures count the
 * bars on the page one by one, as the grid does.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { exportMusicXml } from "@barmark/musicxml";
import { type BlockItem, layoutChart } from "@barmark/render";
import { forVerovio } from "../src/engrave.js";

const read = (dir: string) =>
	readdirSync(dir)
		.filter((f) => f.endsWith(".chart.md"))
		.sort()
		.map((f) => [f, readFileSync(join(dir, f), "utf8")] as const);

const root = join(import.meta.dir, "../../..");
const EXAMPLES = read(join(root, "examples"));
const CONFORMANCE = read(join(root, "packages/barmark/tests/conformance/fixtures"));

/** Kevin's chart (2026-11-30), as `@barmark/render`'s page-number tests read it. */
const EAT_ALL_THE_CLOCKS = `# Eat All the Clocks
key: Em, time: 4/4, tempo:120

## Part 1
|: Em Am :| x14

## Part 2
| D5 | A7 | Em7 | % |
| C | D | A | A |

## Verse
|: E5(7) | Am7 Am7 Am7  G5(7) :| x3

## Chorus
| D5 | A7 | E5(7) | E5(7) | x2

## Bridge
| E5(7) | % | A5(7) | % | x2
| N.C. | N.C. | A5(7) | % |

## Verse
## Chorus
## Chorus

## Outro
| Em | ... |`;

/** Charts whose score writes out nothing but replays: its measures count the page's bars. */
const COUNTING: [string, string][] = [
	["a replay, then more bars", "## A\n| C | D |\n## B\n| E |\n## A\n## C\n| F |"],
	[
		"a pickup, replayed",
		"time: 4/4\n## A\n| [1/4] G | C |\n| D | E |\n## B\n| F | G |\n## A\n## C\n| A |",
	],
	[
		"a replay in a chart of two parts",
		"part: Gtr = Guitar\npart: Bs = Bass\n## A\nGtr | C | F |\nBs | C | F |\n## B\n| G |\n## A\n## A\n## End\n| C |",
	],
	["repeats, then a replay", "## A x2\n| C | D |\n## B\n|: E :|\n## A\n## C\n| F |"],
	["a jump after a replay", "## A\n| C | D |\n## B\n| Segno | E |\n## A\n## C\n| F | D.S. |"],
];

type Row = Extract<BlockItem, { kind: "row" | "system" }>;

/** The numbers the grid gives its rows, down the page. */
const gridNumbers = (text: string) =>
	layoutChart(text)
		.blocks.flatMap((b) => b.items)
		.filter((i): i is Row => i.kind === "row" || i.kind === "system")
		.flatMap((r) => (r.barNumber === null ? [] : [r.barNumber]));

/** Each part's measure numbers as Verovio reads them. */
function scoreNumbers(text: string): number[][] {
	const r = exportMusicXml(text);
	if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("; "));
	return forVerovio(r.xml)
		.split(/<part id="[^"]*">/)
		.slice(1)
		.map((part) => [...part.matchAll(/<measure [^>]*number="(\d+)"/g)].map((m) => Number(m[1])));
}

const ALL = [
	...EXAMPLES,
	...CONFORMANCE,
	["Eat All the Clocks (render's)", EAT_ALL_THE_CLOCKS] as const,
	...COUNTING,
];

describe("the score's measure numbers are the grid's", () => {
	test.each(ALL)("%s: every number the grid shows is a measure's, in every part", (_, text) => {
		const grid = gridNumbers(text);
		expect(grid.length).toBeGreaterThan(0);
		for (const part of scoreNumbers(text)) {
			const shown = new Set(part);
			expect(grid.filter((n) => !shown.has(n))).toEqual([]);
		}
	});

	test.each(COUNTING)("%s: the measures count the bars on the page", (_, text) => {
		for (const part of scoreNumbers(text)) {
			const first = part[0] ?? 0;
			expect(part).toEqual(part.map((_, i) => first + i));
		}
	});

	test("Peaceful Dreams, whose replays are all the score writes out, counts on to 129", () => {
		const text = EXAMPLES.find(([f]) => f === "peaceful-dreams.chart.md")?.[1] ?? "";
		const [part = []] = scoreNumbers(text);
		expect(part).toEqual(part.map((_, i) => i + 1));
		expect(part.at(-1)).toBe(129);
	});
});
