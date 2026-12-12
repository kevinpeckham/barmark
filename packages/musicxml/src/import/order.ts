/**
 * The order a notation program plays a part's measures in: repeats with
 * their `times`, endings, and the jumps `<sound>` makes (`dacapo`,
 * `dalsegno`, `tocoda`, `fine`). After the jump every repeat plays once,
 * and a To Coda is taken once, forward only. A `<sound>` acts at the end
 * of its measure; one marked `enter` (`lead.ts`) acts on entering it,
 * before it plays. It is the order the written-out fallback writes bars
 * in.
 */
import { MAX_EXPANDED_BARS } from "barmark";
import type { Losses } from "./losses.js";
import type { ReadMeasure } from "./read.js";

/** The most bars a played order holds: four times the measures, and at least 64. A longer one (a loop in a broken file, a huge `times`) isn't written out. */
const maxPlayed = (measures: number) => Math.max(4 * measures, 64);

/** What a measure says about the order: each `<sound>` attribute play reads, the first that names it, at its end (`sound`) or on entering it (`enter`), and the signs drawn in it. */
type Heard = { sound: Record<string, string>; enter: Record<string, string>; drawn: Set<string> };
const SOUNDS = ["dacapo", "dalsegno", "tocoda", "fine", "segno", "coda"];
const heard = new WeakMap<ReadMeasure, Heard>();

/** A measure's marks read once, however often play passes it or a jump looks through it: a file may hold thousands of marks in one measure. */
function heardIn(m: ReadMeasure): Heard {
	let h = heard.get(m);
	if (h) return h;
	h = { sound: {}, enter: {}, drawn: new Set() };
	for (const k of m.marks) {
		if (k.kind === "segno" || k.kind === "coda") h.drawn.add(k.kind);
		if (k.kind === "sound") hear(k.node.attrs, k.enter ? h.enter : h.sound);
	}
	heard.set(m, h);
	return h;
}

/** A `<sound>`'s attributes that play reads, each kept the first time it is named. */
function hear(attrs: Record<string, string>, into: Record<string, string>): void {
	for (const name of SOUNDS) {
		const value = attrs[name];
		if (value !== undefined && into[name] === undefined) into[name] = value;
	}
}

/** When a measure's `<sound>`s are heard: at its end, or on entering it. */
type When = "sound" | "enter";

const soundOf = (m: ReadMeasure | undefined, name: string, when: When): string | undefined =>
	m ? heardIn(m)[when][name] : undefined;

/** Where each sign is: the first measure whose `<sound>` names it by each value, and the first that draws it. */
type Signs = { named: Map<string, number>; drawn: Map<string, number> };

/** Every sign in the part, found in one pass over its measures. */
function signsOf(ms: ReadMeasure[]): Signs {
	const signs: Signs = { named: new Map(), drawn: new Map() };
	ms.forEach((m, i) => {
		const h = heardIn(m);
		for (const sign of ["segno", "coda"]) {
			const value = h.sound[sign];
			const key = `${sign}\u0000${value}`;
			if (value !== undefined && !signs.named.has(key)) signs.named.set(key, i);
			if (h.drawn.has(sign) && !signs.drawn.has(sign)) signs.drawn.set(sign, i);
		}
	});
	return signs;
}

/** The measure a jump goes to: the one whose `<sound>` names the sign, else the first carrying the sign itself. Looked up, not searched for: a file may name thousands of signs that are not there. */
function signAt(
	ms: ReadMeasure[],
	sign: "segno" | "coda",
	value: string,
	w: Walk,
): number | undefined {
	w.signs ??= signsOf(ms);
	return w.signs.named.get(`${sign}\u0000${value}`) ?? w.signs.drawn.get(sign);
}

/**
 * The walk through the measures: whether the jump is taken, the forward
 * repeats still open (innermost last), the bar after the last repeat
 * completed (where a backward repeat with no forward one goes back to),
 * each repeat's pass by its start, each ending's last measure by its
 * first, and the highest ending number of the endings each ending bar
 * belongs with.
 */
type Walk = {
	jumped: boolean;
	/** Whether the To Coda has been taken: only once. */
	coda: boolean;
	open: number[];
	after: number;
	pass: Map<number, number>;
	spans: Map<number, number>;
	endings: Map<number, number>;
	/** Where each sign is, once one is looked for. */
	signs?: Signs;
};

/** Where the repeat being played starts. */
const startOf = (w: Walk) => w.open.at(-1) ?? w.after;

/** A repeat has played all its passes: play goes on from `next`. */
function complete(w: Walk, start: number, next: number): void {
	if (w.open.at(-1) === start) w.open.pop();
	w.pass.delete(start);
	w.after = next;
}

/** After the jump, To Coda (once, and only to a coda ahead) and Fine: where play goes, null to stop, undefined for neither. */
function afterJump(ms: ReadMeasure[], i: number, w: Walk, when: When): number | null | undefined {
	const m = ms[i] as ReadMeasure;
	const toCoda = soundOf(m, "tocoda", when);
	const coda = toCoda === undefined || w.coda ? undefined : signAt(ms, "coda", toCoda, w);
	if (coda !== undefined && coda > i) {
		w.coda = true;
		return coda;
	}
	return soundOf(m, "fine", when) !== undefined ? null : undefined;
}

/** Where a measure's jump goes: the start, or the segno; undefined for no jump, or no sign to go to. */
function jumpTarget(ms: ReadMeasure[], m: ReadMeasure, w: Walk, when: When): number | undefined {
	if (soundOf(m, "dacapo", when) !== undefined) return 0;
	const segno = soundOf(m, "dalsegno", when);
	return segno === undefined ? undefined : signAt(ms, "segno", segno, w);
}

/** The jump itself, taken once; after it, To Coda and Fine: those at measure `i`'s end, or those met on entering it. */
function jump(ms: ReadMeasure[], i: number, w: Walk, when: When): number | null | undefined {
	if (w.jumped) return afterJump(ms, i, w, when);
	const to = jumpTarget(ms, ms[i] as ReadMeasure, w, when);
	if (to !== undefined) w.jumped = true;
	return to;
}

/** A backward repeat goes back until its passes are played (its `times`, or its endings' highest number); after the jump it plays once. */
function repeatFrom(m: ReadMeasure, i: number, w: Walk): number {
	if (!m.repeatEnd || w.jumped) return i + 1;
	const start = startOf(w);
	const pass = w.pass.get(start) ?? 1;
	if (pass < Math.max(m.repeatEnd.times, w.endings.get(i) ?? 0)) {
		w.pass.set(start, pass + 1);
		return start;
	}
	complete(w, start, i + 1);
	return i + 1;
}

/** Each ending's last measure, by its first; an ending never stopped runs to the last measure. */
function endingSpans(ms: ReadMeasure[]): Map<number, number> {
	const spans = new Map<number, number>();
	let open: number | null = null;
	ms.forEach((m, i) => {
		if (m.ending?.start && open === null) open = i;
		if (open !== null && (m.ending?.stop || m.ending?.discontinue)) {
			spans.set(open, i);
			open = null;
		}
	});
	if (open !== null) spans.set(open, ms.length - 1);
	return spans;
}

/** The endings in a row from `i`, as [first, last] measures. */
function chain(spans: Map<number, number>, i: number): [number, number][] {
	const out: [number, number][] = [];
	for (let at = i; spans.has(at); at = (spans.get(at) as number) + 1)
		out.push([at, spans.get(at) as number]);
	return out;
}

/** The highest number among the endings in a row from `i`; a loop, since a row's numbers spread into `Math.max` can overflow the stack. */
function highest(ms: ReadMeasure[], row: [number, number][]): number {
	let most = 0;
	for (const [first] of row)
		for (const n of ms[first]?.ending?.numbers ?? []) most = Math.max(most, n);
	return most;
}

/** Each ending bar's highest ending number among the endings in its row: the passes its repeat plays. */
function endingPasses(ms: ReadMeasure[], spans: Map<number, number>): Map<number, number> {
	const out = new Map<number, number>();
	const lasts = new Set(spans.values());
	for (const first of spans.keys()) {
		if (lasts.has(first - 1)) continue;
		const row = chain(spans, first);
		const max = highest(ms, row);
		for (const [from, to] of row) for (let j = from; j <= to; j++) out.set(j, max);
	}
	return out;
}

/** The pass an ending at `i` is reached on; after the jump, its row's last, as `endingPasses` counted them. */
const passAt = (i: number, start: number, w: Walk) =>
	w.jumped ? (w.endings.get(i) ?? 0) : (w.pass.get(start) ?? 1);

/** Where play goes from measure `i`: on to it, or past an ending this pass doesn't take. A forward repeat opens a repeat; the last ending taken completes it. */
function landing(ms: ReadMeasure[], i: number, w: Walk): number {
	if (ms[i]?.repeatStart && w.open.at(-1) !== i) w.open.push(i);
	const last = w.spans.get(i);
	if (last === undefined) return i;
	const start = startOf(w);
	const pass = passAt(i, start, w);
	if (!ms[i]?.ending?.numbers.includes(pass)) return landing(ms, last + 1, w);
	if (!ms.slice(i, last + 1).some((m) => m.repeatEnd)) complete(w, start, last + 1);
	return i;
}

const TOO_LONG = (n: number) =>
	`play order runs past ${n} bars; bars written once each, in written order`;

/** The indexes of `measures` in the order they play; null, with a loss, when that runs past the cap. */
export function playedOrder(measures: ReadMeasure[], losses?: Losses): number[] | null {
	const out: number[] = [];
	const cap = maxPlayed(measures.length);
	if (walk(measures, cap, (i) => out.push(i))) return out;
	losses?.note({ severity: "warning", message: TOO_LONG(cap) });
	return null;
}

/**
 * The measures play reaches, for the self-check: walked as far as barmark
 * plays a chart (`MAX_EXPANDED_BARS`), past `playedOrder`'s cap, keeping
 * only which; null past that, when which is unknown.
 */
export function reachedBars(measures: ReadMeasure[]): Set<number> | null {
	const out = new Set<number>();
	return walk(measures, MAX_EXPANDED_BARS, (i) => out.add(i)) ? out : null;
}

/**
 * How many times play reaches each measure, walked as far as barmark
 * plays a chart (`MAX_EXPANDED_BARS`): what a chart written with the
 * file's repeats and jumps plays each bar; null past that.
 */
export function playCounts(measures: ReadMeasure[]): Map<number, number> | null {
	const out = new Map<number, number>();
	return walk(measures, MAX_EXPANDED_BARS, (i) => out.set(i, (out.get(i) ?? 0) + 1)) ? out : null;
}

/** Plays the measures, `visit`ing each in order; false when play runs past `cap` measures. */
function walk(measures: ReadMeasure[], cap: number, visit: (i: number) => void): boolean {
	const spans = endingSpans(measures);
	const w: Walk = {
		jumped: false,
		coda: false,
		open: [],
		after: 0,
		pass: new Map(),
		spans,
		endings: endingPasses(measures, spans),
	};
	let count = 0;
	let i: number | null = 0;
	// Whether play came to `i` through the bar line before it: a jump or a To Coda arrives at the sign instead.
	let through = false;
	while (i !== null && i < measures.length) {
		if (count === cap) return false;
		i = landing(measures, i, w);
		const m = measures[i];
		if (!m) break;
		// Each is taken once (the jump, the To Coda) or ends play, so no walk stays here.
		const away: number | null | undefined = through ? jump(measures, i, w, "enter") : undefined;
		through = away === undefined;
		if (away !== undefined) {
			i = away;
			continue;
		}
		visit(i);
		count++;
		const to = jump(measures, i, w, "sound");
		through = to === undefined;
		i = to === undefined ? repeatFrom(m, i, w) : to;
	}
	return true;
}
