/**
 * Many singers playing one long bar keep nothing for each singer that
 * grows with the bar. Each voice remembers what a bar's slots give its
 * words (`carriedBy`), and the voices of a parse all live until the last
 * stream has played: when each kept its own reading, a record for every
 * slot, 1,000 singers over one tutti bar of 8,000 chords (65 KB) held
 * eight million records, 744 MB where 124 MB had done. A bar with no
 * note and no syllable now keeps nothing, the voices of one parse share
 * what a bar's slots give, and what is kept of a bar is its slots in one
 * array, with no record each.
 *
 * Nothing here measures the heap: a count of live objects after a
 * collection held in most runs and failed in a third of them. What is
 * kept is looked at (`carriedBy`), and the readings are counted through a
 * proxy on the bar's slots.
 */
import { expect, test } from "bun:test";
import { readDocument } from "../../src/chart/document.js";
import type { BarSource } from "../../src/chart/expand.js";
import { parseChart } from "../../src/chart/parse.js";
import { sharesOf } from "../../src/chart/shares.js";
import type { PlayedBar, Slot } from "../../src/chart/types.js";
import { carriedBy, singersIn, voicesOf } from "../../src/chart/verses.js";

const SINGERS = 20;
const N = 2_000;
const label = (k: number) => `S${k}`;
const row = (slot: string, n: number) => Array(n).fill(slot).join(" ");

/** `SINGERS` voice parts, each with a sung note of its own, then the tutti `bars`. */
const chart = (bars: string) =>
	[
		...Array.from({ length: SINGERS }, (_, k) => `part: ${label(k)} = V, instrument: voice`),
		...Array.from({ length: SINGERS }, (_, k) => `${label(k)} | {C4}:la |`),
		bars,
		"",
	].join("\n");

/** The slots of a chart's last bar line's first bar, and the line. */
function lastBar(text: string): {
	slots: Slot[];
	line: number;
	doc: ReturnType<typeof readDocument>;
} {
	const doc = readDocument(text);
	const line = doc.lines.findLast((l) => l.kind === "bars");
	const cell = line?.kind === "bars" ? line.cells.find((c) => c.kind === "slots") : undefined;
	if (!line || cell?.kind !== "slots") throw new Error("no bar");
	return { slots: cell.slots, line: line.line, doc };
}

const slotsOf = (bar: string) => lastBar(`| ${bar} |\n`).slots;

test("the charts parse cleanly, every singer playing the tutti bars", () => {
	for (const bars of [`| ${row("C", 64)} | % |`, `| ${row("{C4}", 64)} | % |`]) {
		const parse = parseChart(chart(bars));
		expect(parse.diagnostics).toEqual([]);
		expect(parse.parts).toHaveLength(SINGERS);
		expect(parse.bars).toHaveLength(3);
	}
});

test("a bar with no note and no syllable keeps nothing for its words", () => {
	const nothing = carriedBy(slotsOf(row("C", N)));
	expect(nothing.shared.members).toHaveLength(0);
	expect(nothing.syllables).toHaveLength(0);
	// One constant for every such bar, a singer's own copy of a % among them: nothing is made for it.
	for (const bar of ["C", "C_Dm7 G7", "C / -- N.C.", row("G7", 100)])
		expect(carriedBy(slotsOf(bar))).toBe(nothing);
});

test("a bar with a note is read, a note in a group too", () => {
	for (const [bar, notes] of [
		["C {C4} C", 1],
		["C_{C4} C", 1],
		["{C4}:la {D4}", 2],
	] as const) {
		const read = carriedBy(slotsOf(bar));
		expect(read.shared.members.length).toBeGreaterThan(0);
		expect(
			read.shared.members.filter((s) => s.kind === "chord" && s.chord.kind === "notes"),
		).toHaveLength(notes);
	}
	expect(carriedBy(slotsOf("{C4}:la {D4}")).syllables).toHaveLength(1);
});

test("what is kept of a bar is its slots, with no record for each", () => {
	const plain = slotsOf(row("{C4}", 50));
	const kept = sharesOf(plain);
	expect(kept.slots).toBe(50);
	// The very slots, in a new array; and every share a whole slot, so no shares are kept.
	expect(kept.members).not.toBe(plain);
	expect(kept.members.every((m, i) => m === plain[i])).toBe(true);
	expect(kept.shares).toBeUndefined();
});

test("a bar with a group keeps its shares as numbers beside them", () => {
	const kept = sharesOf(slotsOf("C {C4}_{D4}_{E4} G7 {C4}._{D4}"));
	expect(kept.slots).toBe(4);
	expect(kept.members).toHaveLength(7);
	expect(kept.shares).toEqual([1, 1 / 3, 1 / 3, 1 / 3, 1, 0.75, 0.25]);
	// A group first: nothing before it to fill in.
	expect(sharesOf(slotsOf("C_D E")).shares).toEqual([0.5, 0.5, 1]);
});

test("a tutti bar is read once for all its singers, not once for each", () => {
	const { slots, line, doc } = lastBar(chart(`| ${row("{C4}", N)} |`));
	const count = { n: 0 };
	const counted = new Proxy(slots, {
		get(target, key, receiver) {
			if (typeof key === "string" && /^\d+$/.test(key)) count.n++;
			return Reflect.get(target, key, receiver);
		},
	});
	const voices = voicesOf(singersIn(doc.lines, doc.parts));
	expect(voices).toHaveLength(SINGERS);
	const from: BarSource = { line, bar: 0, pass: null, passes: null, replay: null };
	// Each voice asks what the bar would sing, as `expand` asks before it plays it.
	for (const v of voices) expect(v.sing.verses({ slots: counted } as PlayedBar, from)).toBe(0);
	// Looked through for a note, then read: twice its slots, where twenty singers read it forty times.
	expect(count.n).toBeGreaterThan(0);
	expect(count.n).toBeLessThanOrEqual(2 * N);
});
