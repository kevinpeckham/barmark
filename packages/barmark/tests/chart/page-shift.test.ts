import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { extractPart, parseChart } from "../../src/chart/parse.js";
import { printChart, printParsed } from "../../src/chart/print.js";
import type { ChartParse, Line } from "../../src/chart/types.js";
import { AT_A_GLANCE } from "./fixtures.js";
import { charts, FIXTURES } from "./generated.js";

type BarLine = Extract<Line, { kind: "bars" | "invalid" }>;
type SectionLine = Extract<Line, { kind: "section" }>;
const isBarLine = (l: Line): l is BarLine => l.kind === "bars" || l.kind === "invalid";
/** How many bars a line writes: its bars and `%`, or an excluded line's pipes. */
const writes = (l: BarLine) =>
	l.kind === "invalid"
		? l.written
		: l.cells.filter((c) => c.kind === "slots" || c.kind === "simile").length;

/** Each heading's `pageShift`, by its line number; a heading without one is left out. */
const shifts = (p: ChartParse | null) =>
	Object.fromEntries(
		(p?.lines ?? []).flatMap((l) =>
			l.kind === "section" && l.pageShift !== undefined ? [[l.line, l.pageShift]] : [],
		),
	);

/** The heading lines a pass plays as a replay: the first occurrence of each heading line, as a host finds it. */
function replays(p: ChartParse): Map<number, number> {
	const first = new Map<number, number | null>();
	for (const s of p.sections) if (!first.has(s.line)) first.set(s.line, s.replayOf);
	return new Map(
		[...first].flatMap(([line, of]) => (of === null ? [] : [[line, of] as [number, number]])),
	);
}

/** The lines under each heading, by its line number; those before the first heading under 0. */
function groups(p: ChartParse): Map<number, Line[]> {
	const out = new Map<number, Line[]>([[0, []]]);
	let at = 0;
	for (const l of p.lines) {
		if (l.kind !== "section") out.get(at)?.push(l);
		else {
			at = l.line;
			out.set(at, []);
		}
	}
	return out;
}

/** A drawn bar line (a system once): the number on the page of its first bar, and how many it writes. */
type Drawn = { line: number; page: number; writes: number };

/** A block's bar lines, a system once, each numbered `firstWritten + shift`. */
function drawnIn(lines: Line[], shift: number): Drawn[] {
	let system: number | undefined;
	return lines.filter(isBarLine).flatMap((l) => {
		const same = l.system !== undefined && l.system === system;
		system = l.system;
		if (same || l.firstWritten === undefined) return [];
		return [{ line: l.line, page: l.firstWritten + shift, writes: writes(l) }];
	});
}

/**
 * The bar lines as a host draws them down the page, each numbered
 * `firstWritten + pageShift`: a replay heading that a pass plays draws its
 * section's lines, with its own shift.
 */
function drawn(p: ChartParse): Drawn[] {
	const played = replays(p);
	const under = groups(p);
	const headings = p.lines.filter((l): l is SectionLine => l.kind === "section");
	const blocks: [number, number][] = [[0, 0]];
	for (const h of headings) blocks.push([played.get(h.line) ?? h.line, h.pageShift ?? 0]);
	return blocks.flatMap(([from, shift]) => drawnIn(under.get(from) ?? [], shift));
}

/** Numbers that go down or repeat down the page; for a chart of one part without systems, numbers other than a plain count. */
function pageProblems(p: ChartParse): string[] {
	const lines = drawn(p);
	const out: string[] = [];
	for (const [i, d] of lines.entries()) {
		const before = lines[i - 1];
		if (before && d.page <= before.page)
			out.push(`line ${d.line} is ${d.page} on the page, after ${before.page}`);
	}
	if (p.parts.length > 1 || p.lines.some((l) => isBarLine(l) && l.system !== undefined)) return out;
	let next = p.pickup ? 0 : 1;
	for (const d of lines) {
		if (d.page !== next) out.push(`line ${d.line} is ${d.page} on the page, want ${next}`);
		next = d.page + d.writes;
	}
	return out;
}

/** The parse and each declared part's extract, each with its problems; an extract's shifts are the chart's. */
function check(text: string): string[] {
	const parse = parseChart(text);
	const extracts = parse.parts.map((part) => extractPart(text, part.label ?? ""));
	const same = (e: ChartParse) =>
		e.pickup === parse.pickup && JSON.stringify(shifts(e)) !== JSON.stringify(shifts(parse))
			? [
					`an extract's shifts ${JSON.stringify(shifts(e))}, the chart's ${JSON.stringify(shifts(parse))}`,
				]
			: [];
	return [
		...pageProblems(parse),
		...extracts.flatMap((e) => (e ? [...pageProblems(e), ...same(e)] : [])),
	];
}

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

describe("a section heading's page shift (grammar A.7)", () => {
	test("Kevin's chart: the replays go on counting down the page", () => {
		const p = parseChart(EAT_ALL_THE_CLOCKS);
		// Written: Part 1 is bar 1, Part 2 2 to 9, Verse 10 and 11, Chorus 12 to 15, Bridge 16 to 23, Outro 24.
		// On the page: the Verse again is 24 and 25 (+14), the Chorus 26 to 29 (+14) and 30 to 33 (+18),
		// so the Outro is 34 (+10).
		expect(shifts(p)).toEqual({ 22: 14, 23: 14, 24: 18, 27: 10 });
		expect(drawn(p).map((d) => d.page)).toEqual([1, 2, 6, 10, 12, 16, 20, 24, 26, 30, 34]);
		expect(pageProblems(p)).toEqual([]);
	});
	test("a chart with no replay a pass plays has no shift at all", () => {
		const p = parseChart("## A\n| C | D |\n## B\n| E |");
		expect(shifts(p)).toEqual({});
		for (const l of p.lines) expect(l).not.toHaveProperty("pageShift");
	});
	test("a replay before a written section", () => {
		const p = parseChart("## A\n| C | D |\n## A\n## B\n| E |");
		expect(shifts(p)).toEqual({ 3: 2, 4: 2 });
		expect(drawn(p).map((d) => d.page)).toEqual([1, 3, 5]);
	});
	test("two replays of one section", () => {
		const p = parseChart("## A\n| C | D |\n## A\n## A\n## B\n| E |");
		expect(shifts(p)).toEqual({ 3: 2, 4: 4, 5: 4 });
		expect(drawn(p).map((d) => d.page)).toEqual([1, 3, 5, 7]);
	});
	test("a replay of the last section written counts on from the last bar", () => {
		const p = parseChart("## A\n| C | D |\n## B\n| E | F | G |\n## B");
		expect(shifts(p)).toEqual({ 5: 3 });
		expect(drawn(p).map((d) => d.page)).toEqual([1, 3, 6]);
	});
	test("a replayed section that opens with the pickup: its pickup row goes on from the count", () => {
		const bars = Array.from({ length: 12 }, (_, i) => `| C${i} |`).join("\n");
		const p = parseChart(`time: 4/4\n## A\n| [1/4] G |\n## B\n${bars}\n## A`);
		expect(p.pickup).toBe(true);
		expect(shifts(p)).toEqual({ 17: 13 });
		expect(drawn(p).at(-1)).toMatchObject({ line: 3, page: 13 });
		expect(pageProblems(p)).toEqual([]);
	});
	test("a replay of a section written after an earlier replay: the shifts add up", () => {
		const p = parseChart("## A\n| C |\n## A\n## B\n| D | E |\n## B\n## C\n| F |");
		// A 1, A again 2, B 3 and 4, B again 5 and 6, C 7.
		expect(shifts(p)).toEqual({ 3: 1, 4: 1, 6: 3, 7: 3 });
		expect(drawn(p).map((d) => d.page)).toEqual([1, 2, 3, 5, 7]);
	});
	test("an elided replay counts its section whole, as the grid draws it", () => {
		const p = parseChart("## A\n| C | D |\n## A ->\n## B\n| E |");
		expect(p.sections.find((s) => s.line === 3)?.elided).toBe(true);
		expect(shifts(p)).toEqual({ 3: 2, 4: 2 });
	});
	test("a replay under a heading with xN counts its section once", () => {
		const p = parseChart("## A\n| C | D |\n## A x2\n## B\n| E |");
		expect(shifts(p)).toEqual({ 3: 2, 4: 2 });
	});
	test("a replay with its own lyric rows", () => {
		const p = parseChart("## A\n| C | D |\n## A\nlyrics: la | la |\n## B\n| E |");
		expect(shifts(p)).toEqual({ 3: 2, 5: 2 });
	});
	test("a replay heading with an error that a pass still plays is redrawn, and counted", () => {
		const p = parseChart("## A\n| C | D |\n## A x0\n## B\n| E |");
		expect(p.diagnostics.map((d) => d.line)).toContain(3);
		expect(shifts(p)).toEqual({ 3: 2, 4: 2 });
	});
	test("a written heading with an error still draws its bars, shifted", () => {
		const p = parseChart("## A\n| C |\n## A\n## B ->\n| D |");
		expect(p.diagnostics.map((d) => d.line)).toContain(4);
		expect(shifts(p)).toEqual({ 3: 1, 4: 1 });
	});
	test("a replay heading no pass plays (after a Fine) has no shift and adds nothing", () => {
		const p = parseChart(
			"## A\n| C | D |\n## B\n| E | Fine | F |\n| G | D.C. al Fine |\n## A\n## C\n| H |",
		);
		expect(p.sections.some((s) => s.line === 6)).toBe(false);
		expect(shifts(p)).toEqual({});
	});
	test("a replay heading a jump passes over has no shift; the section the jump passes over keeps its own", () => {
		const p = parseChart(
			"## A\n| C | To Coda | D |\n## A\n## B\n| E | D.C. al Coda |\n## A\n## Coda\n| Coda | F |",
		);
		// A again (line 3) plays; line 6's replay comes after the jump and the return goes to the Coda.
		expect(p.sections.some((s) => s.line === 6)).toBe(false);
		expect(shifts(p)).toEqual({ 3: 2, 4: 2, 7: 2 });
		expect(pageProblems(p)).toEqual([]);
	});
	test("a written section a jump returns to is not a replay where it is written", () => {
		const p = parseChart("## A\n| C | D |\n## B\n| E | D.C. |");
		expect(p.sections.some((s) => s.replayOf === 1)).toBe(true);
		expect(shifts(p)).toEqual({});
	});
	test("a replay of a system: the system counts once, and an extract has the same shifts", () => {
		const text =
			"part: Gtr = Guitar\npart: Bs = Bass\n## A\nGtr | C | D |\nBs | {C2} | {D2} |\n## A\n## B\n| E |";
		const p = parseChart(text);
		expect(shifts(p)).toEqual({ 6: 2, 7: 2 });
		expect(shifts(extractPart(text, "Gtr"))).toEqual({ 6: 2, 7: 2 });
		expect(shifts(extractPart(text, "Bs"))).toEqual({ 6: 2, 7: 2 });
		expect(check(text)).toEqual([]);
	});
	test("the printer prints the same text, the shift or none", () => {
		const p = parseChart(EAT_ALL_THE_CLOCKS);
		const bare = p.lines.map((l) => {
			if (l.kind !== "section") return l;
			const { pageShift: _, ...rest } = l;
			return rest;
		});
		expect(printParsed(EAT_ALL_THE_CLOCKS, p)).toBe(
			printParsed(EAT_ALL_THE_CLOCKS, { ...p, lines: bare }),
		);
		expect(printChart(EAT_ALL_THE_CLOCKS)).toBe(printParsed(EAT_ALL_THE_CLOCKS, p));
	});
	test("numbers down the page never go down or repeat, over the repository's charts", () => {
		const texts = [
			AT_A_GLANCE,
			EAT_ALL_THE_CLOCKS,
			...FIXTURES.map((f) => readFileSync(f, "utf8")),
		];
		for (const text of texts) expect(check(text)).toEqual([]);
	});
	test("and over generated charts", () => {
		const next = charts(20261130);
		let replayed = 0;
		for (let i = 0; i < 1000; i++) {
			const text = next();
			if (replays(parseChart(text)).size) replayed++;
			const found = check(text);
			if (found.length) throw new Error(`${found.join("; ")}\n${text}`);
		}
		expect(replayed).toBeGreaterThan(100);
	}, 30_000);
});
