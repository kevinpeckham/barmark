import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./fixtures.js";

const walk = (dir: string): string[] =>
	readdirSync(dir).flatMap((f) => {
		const p = join(dir, f);
		if (f === "node_modules" || f === "dist" || f.startsWith(".")) return [];
		return statSync(p).isDirectory() ? walk(p) : [p];
	});

/** Every chart in the repository the tests can reach: the examples and each package's fixtures. */
export const FIXTURES = [
	...walk(join(ROOT, "examples")),
	...readdirSync(join(ROOT, "packages")).flatMap((pkg) => {
		const dir = join(ROOT, "packages", pkg, "tests");
		return statSync(dir, { throwIfNoEntry: false })?.isDirectory() ? walk(dir) : [];
	}),
].filter((p) => p.endsWith(".chart.md"));

/** A seeded chart generator: repeats, endings, jumps, replays, pickups, parts and their errors. */
export function charts(seed0: number) {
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
