import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { extractPart, parseChart } from "../../src/chart/parse.js";
import type { ChartParse, Line, PlayedBar, Slot } from "../../src/chart/types.js";
import { AT_A_GLANCE, ROOT } from "./fixtures.js";

type BarLine = Extract<Line, { kind: "bars" | "invalid" }>;
const isBarLine = (l: Line): l is BarLine => l.kind === "bars" || l.kind === "invalid";
const barCells = (l: BarLine) =>
	l.kind === "bars" ? l.cells.filter((c) => c.kind === "slots" || c.kind === "simile") : [];
/** How many bars a line writes: its bars and `%`, or an excluded line's pipes. */
const writes = (l: BarLine) => (l.kind === "invalid" ? l.written : barCells(l).length);

/** Each bar line's `firstWritten`, by its line number; a line without one is left out. */
const firsts = (p: ChartParse | null) =>
	Object.fromEntries(
		(p?.lines ?? []).flatMap((l) =>
			isBarLine(l) && l.firstWritten !== undefined ? [[l.line, l.firstWritten]] : [],
		),
	);

/** What each line written plays in a bar: the bar itself, or each part's and each line's share. */
type Share = { line: number; slots: Slot[] };
function sharesOf(b: PlayedBar): Share[] {
	if (b.lines) return b.lines;
	if (b.parts) return b.parts.flatMap((p): Share[] => (p ? (p.lines ?? [p]) : []));
	return [{ line: b.line, slots: b.slots }];
}

/** One played bar against its line's `firstWritten`: its own cell's place exactly, a `%` within the line. */
function barProblems(b: PlayedBar, byLine: Map<number, BarLine>): string[] {
	return sharesOf(b).flatMap(({ line, slots }) => {
		const l = byLine.get(line);
		if (l?.kind !== "bars") return [`bar ${b.index} is on line ${line}, no bar line`];
		const first = l.firstWritten;
		if (first === undefined) return [`line ${line} plays bar ${b.written} and has no firstWritten`];
		const cells = barCells(l);
		const k = cells.findIndex((c) => c.kind === "slots" && c.slots === slots);
		if (k >= 0)
			return b.written === first + k
				? []
				: [`line ${line}: bar ${k} is ${b.written}, not ${first + k}`];
		return b.written >= first && b.written < first + cells.length
			? []
			: [`line ${line}: bar ${b.written} outside ${first}..${first + cells.length - 1}`];
	});
}

/** Every line of a system has its system's `firstWritten`, or none when it writes no bar. */
function systemProblems(lines: BarLine[]): string[] {
	const bySystem = new Map<number, Set<number | undefined>>();
	for (const l of lines) {
		if (l.system === undefined || !writes(l)) continue;
		const seen = bySystem.get(l.system) ?? new Set();
		seen.add(l.firstWritten);
		bySystem.set(l.system, seen);
	}
	return [...bySystem]
		.filter(([, seen]) => seen.size > 1)
		.map(([s, seen]) => `system ${s} has firstWritten values ${[...seen].join(", ")}`);
}

/** A chart of one part counts its lines' bars in order, the pickup 0, a line writing none without a number. */
function orderProblems(p: ChartParse, lines: BarLine[]): string[] {
	if (lines.some((l) => l.system !== undefined) || p.parts.length > 1) return [];
	let next = p.pickup ? 0 : 1;
	return lines.flatMap((l) => {
		const n = writes(l);
		const want = n ? next : undefined;
		next += n;
		return l.firstWritten === want
			? []
			: [`line ${l.line}: firstWritten ${l.firstWritten}, want ${want}`];
	});
}

/** The bar lines by system, a line outside one alone, in chart order. */
function units(lines: BarLine[]): BarLine[][] {
	const out: BarLine[][] = [];
	let system: number | undefined;
	for (const l of lines) {
		if (l.system === undefined || l.system !== system) out.push([]);
		out.at(-1)?.push(l);
		system = l.system;
	}
	return out;
}

/**
 * Played or not, each system's (or lone line's) number is the last one's
 * plus the bars one of the last one's lines writes; a unit without a
 * number counts none. Holds where `orderProblems` does not look: charts
 * of parts, and the lines no pass plays in them.
 */
function countProblems(lines: BarLine[]): string[] {
	let can = new Set<number>();
	return units(lines).flatMap((unit) => {
		const first = unit.find((l) => l.firstWritten !== undefined)?.firstWritten;
		if (first === undefined) return [];
		const wrong = can.size > 0 && !can.has(first);
		const was = [...can].join("/");
		can = new Set(unit.map((l) => first + writes(l)));
		return wrong ? [`line ${unit[0]?.line}: firstWritten ${first}, want ${was}`] : [];
	});
}

/** Everything wrong with a parse's `firstWritten`s; none when right. */
function problems(p: ChartParse): string[] {
	const lines = p.lines.filter(isBarLine);
	const byLine = new Map(lines.map((l) => [l.line, l]));
	return [
		...p.bars.flatMap((b) => barProblems(b, byLine)),
		...systemProblems(lines),
		...orderProblems(p, lines),
		...countProblems(lines),
		...lines.flatMap((l) =>
			l.firstWritten !== undefined && !writes(l)
				? [`line ${l.line} writes no bar, has a firstWritten`]
				: [],
		),
	];
}

/**
 * A system with no reference line (every line excluded or dropped): each
 * part's stream counts its own line there, so an extract can number the
 * bars after it apart from the chart.
 */
const unreferenced = (p: ChartParse) => {
	const read = new Map<number, boolean>();
	for (const l of p.lines.filter(isBarLine))
		if (l.system !== undefined)
			read.set(l.system, (read.get(l.system) ?? false) || (l.kind === "bars" && !l.dropped));
	return [...read.values()].includes(false);
};

/** An extract's lines numbered as the chart's: every part's bar 9 is the same bar (grammar 7.4). */
function sameAsChart(extract: ChartParse, chart: ChartParse): string[] {
	const lines = chart.lines.filter(isBarLine);
	const whole = new Map(lines.map((l) => [l.line, l.firstWritten]));
	// Recorded, not endorsed (FINDINGS 2026-11-29, case 4): a dropped line that writes no bar has
	// none in the chart, and its extract's stand-in there has one. A difference of presence only.
	const absent = new Set(
		lines.filter((l) => l.kind === "bars" && l.dropped && !writes(l)).map((l) => l.line),
	);
	return extract.lines
		.filter(isBarLine)
		.filter((l) => whole.has(l.line) && !absent.has(l.line) && l.firstWritten !== whole.get(l.line))
		.map(
			(l) =>
				`extract line ${l.line}: firstWritten ${l.firstWritten}, the chart's ${whole.get(l.line)}`,
		);
}

/** The parse and each declared part's extract, each with its problems. */
function check(text: string): string[] {
	const parse = parseChart(text);
	const extracts = parse.parts.flatMap((part) => {
		const label = part.label ?? "";
		return [
			extractPart(text, label),
			...(part.lines ?? []).map((n) => extractPart(text, label, n)),
		];
	});
	// Recorded, not endorsed (FINDINGS 2026-11-29): an extract can number apart from the chart
	// after a system with no reference line, and when it reads a pickup the chart does not.
	const same = (e: ChartParse) =>
		unreferenced(parse) || e.pickup !== parse.pickup ? [] : sameAsChart(e, parse);
	return [...problems(parse), ...extracts.flatMap((e) => (e ? [...problems(e), ...same(e)] : []))];
}

const walk = (dir: string): string[] =>
	readdirSync(dir).flatMap((f) => {
		const p = join(dir, f);
		if (f === "node_modules" || f === "dist" || f.startsWith(".")) return [];
		return statSync(p).isDirectory() ? walk(p) : [p];
	});

/** Every chart in the repository the tests can reach: the examples and each package's fixtures. */
const FIXTURES = [
	...walk(join(ROOT, "examples")),
	...readdirSync(join(ROOT, "packages")).flatMap((pkg) => {
		const dir = join(ROOT, "packages", pkg, "tests");
		return statSync(dir, { throwIfNoEntry: false })?.isDirectory() ? walk(dir) : [];
	}),
].filter((p) => p.endsWith(".chart.md"));

/** A seeded chart generator: repeats, endings, jumps, replays, pickups, parts and their errors. */
function charts(seed0: number) {
	let seed = seed0 | 0;
	const rnd = (n: number) => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) % n;
	};
	const pick = <T>(a: T[]): T => a[rnd(a.length)] as T;
	const ROOTS = ["C", "D", "E", "F", "G", "A", "B", "Bb", "F#"];
	let n = 0;
	const chord = () => `${ROOTS[n++ % ROOTS.length]}${pick(["", "m", "7", "maj7"])}`;
	const note = () => `{${pick(["C", "D", "E", "G"])}${pick(["3", "4"])}}`;
	const bar = (c: () => string, first: boolean) =>
		first
			? c()
			: pick([c(), c(), c(), `${c()} ${c()}`, "%", `[3/4] ${c()}`, `"w" ${c()}`, `/ ${c()}`]);
	/** A row: its cells, `BAR` for each bar, with the marks between them; and its repeat shape. */
	type Row = { cells: string[]; shape: number; first: boolean; pickup?: true };
	const row = (count: number, first: boolean): Row => {
		const cells: string[] = [];
		for (let i = 0; i < count; i++) {
			if (rnd(12) === 0) cells.push(`@${pick(["A", "B"])}`);
			cells.push("BAR");
			if (rnd(14) === 0) cells.push("...");
		}
		return { cells, shape: rnd(8), first };
	};
	const SHAPES: ((cells: string) => string[])[] = [
		(c) => [`|: ${c} :|`],
		(c) => [`| ${c} | x2`],
		(c) => [`| ${c} | x ...`],
		(c) => [`|: ${c} |`, "|1 BAR :|", "|2 BAR |"],
	];
	const shaped = (r: Row, cells: string[]) =>
		(SHAPES[r.shape] ?? ((c: string) => [`| ${c} |`]))(cells.join(" | "));
	/** One part's line of a row: each `BAR` its own bar. */
	const lineOf = (r: Row, label: string, c: () => string) => {
		let first = r.first;
		let pickup = r.pickup;
		const own = () => {
			const b = pickup ? `[1/4] ${c()}` : bar(c, first);
			first = false;
			pickup = undefined;
			return b;
		};
		return shaped(r, r.cells).map((l) => `${label}${l.replace(/BAR/g, own)}`);
	};
	type Kind = "one" | "two" | "lined" | "alone";
	const LABELS: Record<Kind, [string, () => string][]> = {
		one: [["", chord]],
		two: [
			["Gtr ", chord],
			["Bs ", note],
		],
		lined: [
			["Pno.RH ", chord],
			["Pno.LH ", note],
		],
		alone: [
			["Pno.RH ", chord],
			["Pno.LH ", note],
		],
	};
	const HEADER: Record<Kind, string[]> = {
		one: [],
		two: ["part: Gtr = Guitar", "part: Bs = Bass"],
		lined: ["part: Pno = Piano", "part: Bs = Bass"],
		alone: ["part: Pno = Piano"],
	};
	/** Now and then one line wrong: a bar too many, a stray `:|`, a break, or a dropped line of `...`. */
	const spoil = (kind: Kind, parts: [string, () => string][], lines: string[]) => {
		const at = rnd(lines.length);
		const wrong = rnd(12);
		if (wrong === 0) lines[at] = `${lines[at]} D |`;
		if (wrong === 1) lines[at] = (lines[at] ?? "").replace(/\| ([^|]*)\|/, "| $1:| ");
		if (wrong === 2 && kind !== "one") lines.push("---");
		// A part's dropped line that writes no bar, under a reference that writes bars.
		const [, second] = parts;
		if (wrong === 3 && second && lines.length === 2) lines[1] = `${second[0]}| ... |`;
		return lines;
	};
	/** A row as a system's lines, or a tutti line; now and then a part tacet, or one line wrong. */
	const system = (kind: Kind, r: Row) => {
		const tutti = kind !== "one" && rnd(4) === 0;
		const parts = tutti ? [] : LABELS[kind].filter(() => kind === "one" || rnd(3) > 0);
		const lines = (parts.length ? parts : [["", chord] as [string, () => string]]).flatMap(
			([label, c]) => lineOf(r, label, c),
		);
		return spoil(kind, parts, lines);
	};
	const JUMPS = [
		["D.S.", "Segno"],
		["D.C."],
		["D.S. al Fine", "Segno", "Fine"],
		["D.C. al Fine", "Fine"],
		["D.C. al Coda", "To Coda"],
		["D.S. al Coda", "Segno", "To Coda"],
	];
	const insert = (r: Row, mark: string) => r.cells.splice(rnd(r.cells.length + 1), 0, mark);
	/** A jump in one row, its marks in rows up to it, and a coda after it. */
	const jump = (rows: Row[]) => {
		const j = rnd(rows.length);
		const [mark = "D.C.", ...marks] = pick(JUMPS);
		for (const m of marks) insert(rows[rnd(j + 1)] as Row, m);
		const at = rows[j] as Row;
		insert(at, mark);
		if (!mark.endsWith("Coda")) return;
		const later = rows.slice(j + 1);
		if (later.length && rnd(3) > 0) insert(pick(later), "Coda");
		else at.cells.push("Coda", "BAR");
	};
	/** Now and then a pickup: on a tutti line, or a row of the parts' lines (its second bar now and then a `%`). */
	const pickupLines = (): (string | Row)[] => {
		if (rnd(5) !== 0) return [];
		if (rnd(2) === 0) return ["time: 4/4", `| [1/4] ${chord()} | ${chord()} |`];
		return ["time: 4/4", { ...row(2, false), shape: 7, pickup: true }];
	};
	return (): string => {
		const kind = pick<Kind>(["one", "one", "two", "lined", "alone"]);
		const lead = pickupLines();
		const out: (string | Row)[] = [...HEADER[kind], "key: C", ...lead];
		const pickup = lead.length > 0;
		const rows: Row[] = [];
		const add = (count: number) => {
			const r = row(count, !pickup && !rows.length);
			rows.push(r);
			out.push(r);
		};
		if (rnd(3) === 0) add(1 + rnd(3));
		const names: string[] = [];
		for (let s = 0; s < 1 + rnd(4); s++) {
			out.push(`## S${s}${pick(["", "", " x2"])}`);
			names.push(`S${s}`);
			for (let r = 0; r < 1 + rnd(3); r++) add(1 + rnd(4));
			if (rnd(3) === 0) out.push(`## ${pick(names)}${pick(["", " ->"])}`);
			if (rnd(6) === 0) out.push(pick(["tempo: 90", "time: 3/4", "Some words"]));
		}
		if (rnd(3) > 0) jump(rows);
		return out.flatMap((l) => (typeof l === "string" ? [l] : system(kind, l))).join("\n");
	};
}

describe("each bar line's first written bar number (grammar 2.4, A.7)", () => {
	test("a bar a jump skips: the line's first bar keeps its number", () => {
		const text = "| Segno | A | To Coda | B | D.S. al Coda |\n| E | Coda | F |";
		expect(parseChart(text).bars.map((b) => b.written)).toEqual([1, 2, 1, 4]);
		expect(firsts(parseChart(text))).toEqual({ 1: 1, 2: 3 });
		expect(problems(parseChart(text))).toEqual([]);
	});
	test("bars after a Fine and its jump: numbered as written, though no pass plays them", () => {
		const text = "| A | Fine | B |\n| C | D.C. al Fine |\n| E | F |";
		const p = parseChart(text);
		expect(p.bars.map((b) => b.written)).toEqual([1, 2, 3, 1]);
		expect(firsts(p)).toEqual({ 1: 1, 2: 3, 3: 4 });
	});
	test("a line after an excluded line: the excluded line counts its pipes", () => {
		const text = "| C |\n| D :| F |\n| E |";
		const p = parseChart(text);
		expect(p.lines[1]).toMatchObject({ kind: "invalid", written: 2, firstWritten: 2 });
		expect(firsts(p)).toEqual({ 1: 1, 2: 2, 3: 4 });
		expect(p.bars.map((b) => b.written)).toEqual([1, 4]);
	});
	test("a system with a dropped line that writes more bars than its reference", () => {
		const text =
			"part: Gtr = Guitar\npart: Pno = Piano\npart: Bs = Bass\n| A |\nGtr | G | C | D |\nPno | Em | C |\nBs | E | C |\n| F |";
		const p = parseChart(text);
		expect(p.lines[4]).toMatchObject({ dropped: true });
		expect(firsts(p)).toEqual({ 4: 1, 5: 2, 6: 2, 7: 2, 8: 4 });
		expect(problems(p)).toEqual([]);
	});
	test("a one-line system whose only line is dropped writes no bar the parse counts", () => {
		const text =
			"part: Pno = Piano\npart: Bs = Bass\n| A |\nPno.A | {G4} |\nPno.B | {G4} |\nPno.C | {G4} |\nPno.D | {G4} |\n---\nPno.E | {C4} | {D4} |\n| B |";
		const p = parseChart(text);
		expect(p.lines[8]).toMatchObject({ dropped: true });
		expect(firsts(p)).toEqual({ 3: 1, 4: 2, 5: 2, 6: 2, 7: 2, 10: 3 });
		expect(p.bars.map((b) => `${b.written}@${b.line}`)).toEqual(["1@3", "2@4", "3@10"]);
	});
	test("a system of excluded lines, a later part written first: the parse's own numbers", () => {
		// The parse numbers by its first part (Gtr), whose line writes 2; Bs's writes 4.
		const text =
			"part: Gtr = Guitar\npart: Bs = Bass\n| A |\nBs | C | D :| E | F |\nGtr | F :| G |\n| H | I |";
		const p = parseChart(text);
		expect(p.lines.slice(3, 5)).toMatchObject([
			{ kind: "invalid", written: 4, firstWritten: 2 },
			{ kind: "invalid", written: 2, firstWritten: 2 },
		]);
		expect(firsts(p)).toEqual({ 3: 1, 4: 2, 5: 2, 6: 4 });
		expect(p.bars.map((b) => `${b.written}@${b.line}`)).toEqual(["1@3", "4@6", "5@6"]);
		expect(problems(p)).toEqual([]);
	});
	test("a pickup alone on its line is 0, and the next line starts at 1", () => {
		const p = parseChart("time: 4/4\n| [1/4] G |\n| C | F |");
		expect(p.pickup).toBe(true);
		expect(firsts(p)).toEqual({ 2: 0, 3: 1 });
	});
	test("a pickup sharing its line: the line is 0", () => {
		const p = parseChart("time: 4/4\n| [1/4] G | C | F |\n| G |");
		expect(firsts(p)).toEqual({ 2: 0, 3: 3 });
		expect(problems(p)).toEqual([]);
	});
	test("a line of only fermatas, marks and directions writes no bar and has none", () => {
		const p = parseChart("| C |\n| ... | @A |\n| G |");
		expect(firsts(p)).toEqual({ 1: 1, 3: 2 });
		expect(p.lines[1]).not.toHaveProperty("firstWritten");
	});
	test("a dropped line that writes bars, in a system whose reference writes none: none", () => {
		// Gtr, the reference, writes no bar, so the numbering counts none for the system.
		const p = parseChart(
			"part: Gtr = Guitar\npart: Bs = Bass\n| A |\nGtr | ... |\nBs | {C2} | {D2} |\n| B |",
		);
		expect(p.lines[4]).toMatchObject({ dropped: true });
		expect(p.lines[4]).not.toHaveProperty("firstWritten");
		expect(firsts(p)).toEqual({ 3: 1, 6: 2 });
	});
	test("a line that writes no bar, in a system whose reference writes bars: none", () => {
		// The `writesBar` guard: Bs's line has no bar or `%` cell, so it has none, though its system has 2.
		const p = parseChart(
			"part: Gtr = Guitar\npart: Bs = Bass\n| A |\nGtr | C | D |\nBs | ... |\n| B |",
		);
		expect(p.lines[4]).not.toHaveProperty("firstWritten");
		expect(firsts(p)).toEqual({ 3: 1, 4: 2, 6: 4 });
	});
	test("a system with no reference whose counted line is a dropped bar line: none", () => {
		// Gtr, the parse's part, has no line; the system's first, Pno's fifth line, is dropped.
		const text =
			"part: Gtr = Guitar\npart: Pno = Piano\npart: Bs = Bass\n| A |\nPno.A | {C4} |\nPno.B | {C3} |\nPno.C | {C2} |\nPno.D | {C1} |\n---\nPno.E | {C4} | {D4} |\nBs | E :| F |\n| G |";
		const p = parseChart(text);
		expect(p.lines.slice(9, 11)).toMatchObject([
			{ dropped: true },
			{ kind: "invalid", written: 2 },
		]);
		expect(p.lines[9]).not.toHaveProperty("firstWritten");
		expect(p.lines[10]).not.toHaveProperty("firstWritten");
		expect(firsts(p)).toEqual({ 4: 1, 5: 2, 6: 2, 7: 2, 8: 2, 12: 3 });
	});
	test("a line past a part's share of the lines: none", () => {
		// 1,000 parts each read at most 100 lines; the bar line is the 151st.
		const chart = `${Array.from({ length: 1000 }, (_, i) => `part: P${i} = Piano`).join("\n")}\n| C |\n${"words\n".repeat(150)}| D |`;
		const p = parseChart(chart);
		expect(firsts(p)).toEqual({ 1001: 1 });
		expect(p.lines.at(-1)).toMatchObject({ kind: "bars" });
		expect(p.lines.at(-1)).not.toHaveProperty("firstWritten");
		// Recorded, not endorsed (FINDINGS 2026-11-29, case 3): an extract, one part, reads on.
		expect(firsts(extractPart(chart, "P0"))).toEqual({ 1001: 1, 1152: 2 });
	});
	test("a system counts its reference line, though the part's own line there is excluded", () => {
		// Gtr's line is excluded (`written` 3); the system counts Bs's, its reference: 2, so B is 4.
		const p = parseChart(
			"part: Gtr = Guitar\npart: Bs = Bass\n| A |\nGtr | C :| D | E |\nBs | {C2} | {D2} |\n| B |",
		);
		expect(p.lines[3]).toMatchObject({ kind: "invalid", written: 3, firstWritten: 2 });
		expect(firsts(p)).toEqual({ 3: 1, 4: 2, 5: 2, 6: 4 });
	});
	test("a part's dropped line that writes no bar: none in the chart, its extract's stand-in has one", () => {
		// Recorded, not endorsed (FINDINGS 2026-11-29, case 4): a difference of presence, not of count.
		const text = "part: Gtr = Guitar\npart: Bs = Bass\n| A |\nGtr | C | D |\nBs | ... |\n| B |";
		expect(parseChart(text).lines[4]).not.toHaveProperty("firstWritten");
		expect(firsts(parseChart(text))).toEqual({ 3: 1, 4: 2, 6: 4 });
		expect(firsts(extractPart(text, "Bs"))).toEqual({ 3: 1, 5: 2, 6: 4 });
		expect(check(text)).toEqual([]);
	});
	test("the first part's dropped line that writes no bar: its played tacet bars' line has none", () => {
		// Recorded, not endorsed (FINDINGS 2026-11-29): a played bar's line can lack a firstWritten;
		// the bar's number is its own `written`.
		const p = parseChart(
			"part: Gtr = Guitar\npart: Bs = Bass\n| A |\nBs | {C2} | {D2} |\nGtr | ... |\n| B |",
		);
		expect(p.lines[4]).toMatchObject({ kind: "bars", dropped: true });
		expect(p.lines[4]).not.toHaveProperty("firstWritten");
		expect(p.bars.map((b) => `${b.written}@${b.line}`)).toEqual(["1@3", "2@5", "3@5", "4@6"]);
	});
	test("an empty chart has no bar lines", () => {
		expect(parseChart("").lines.filter(isBarLine)).toEqual([]);
	});
	test("a replay heading has no lines: its bars carry the section's numbers", () => {
		const p = parseChart("## A\n| C | D |\n## B\n| E |\n## A");
		expect(firsts(p)).toEqual({ 2: 1, 4: 3 });
		expect(p.bars.map((b) => b.written)).toEqual([1, 2, 3, 1, 2]);
	});
	test("an extracted part's lines carry the same numbers", () => {
		const text =
			"part: Gtr = Guitar\npart: Pno = Piano\n| A | B |\nGtr | C | D | E |\nPno | F | G | A |\n| B |\nPno | C |\n| D |";
		const whole = firsts(parseChart(text));
		expect(whole).toEqual({ 3: 1, 4: 3, 5: 3, 6: 6, 7: 7, 8: 8 });
		expect(firsts(extractPart(text, "Pno"))).toEqual({ 3: 1, 5: 3, 6: 6, 7: 7, 8: 8 });
		// Gtr rests where Pno alone plays: its stand-in sits on Pno's line.
		expect(firsts(extractPart(text, "Gtr"))).toEqual({ 3: 1, 4: 3, 6: 6, 7: 7, 8: 8 });
	});

	test("a % straight after a pickup in one line: the chart and that line's extract disagree on the pickup", () => {
		// Recorded, not endorsed (FINDINGS 2026-11-29, an open question for Kevin): RH's `%` copies
		// its short first bar, so the chart (numbered by RH) has no pickup and counts 1, 2, 3, 4;
		// LH alone reads `[1/4] Fm` then a full bar, a pickup, and counts 0, 1, 2, 3.
		const text =
			"part: Pno = Piano\ntime: 4/4\nPno.RH | [1/4] Fm |\n| % | Gm |\nPno.RH | Am |\nPno.LH | {C3} |";
		const chart = parseChart(text);
		expect(chart.pickup).toBe(false);
		expect(chart.bars.map((b) => b.written)).toEqual([1, 2, 3, 4]);
		const lh = extractPart(text, "Pno", "LH");
		expect(lh?.pickup).toBe(true);
		expect(lh?.bars.map((b) => b.written)).toEqual([0, 1, 2, 3]);
		expect(firsts(lh)).toEqual({ 3: 0, 4: 1, 6: 3 });
	});

	test("every played bar is its line's firstWritten plus its place, over the repository's charts", () => {
		expect(FIXTURES.length).toBeGreaterThan(40);
		const texts = [AT_A_GLANCE, ...FIXTURES.map((p) => readFileSync(p, "utf8"))];
		for (const text of texts) expect(check(text)).toEqual([]);
	});
	test("and over generated charts", () => {
		const next = charts(20261129);
		for (let i = 0; i < 1000; i++) {
			const text = next();
			const found = check(text);
			if (found.length) throw new Error(`${found.join("; ")}\n${text}`);
		}
	}, 30_000);
});
