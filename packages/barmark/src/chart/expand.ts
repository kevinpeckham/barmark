import { type JumpPlan, planJump } from "./direction.js";
import { beatsOf } from "./directives.js";
import { append } from "./many.js";
import { pedalWarnings } from "./pedal.js";
import { type Entry, type Item, pairRepeats } from "./repeats.js";
import { perWritten, sharesOf } from "./shares.js";
import type {
	ChartDiagnostic,
	ChartEvent,
	Direction,
	Directives,
	Feel,
	Key,
	Line,
	Meter,
	PlayedBar,
	Push,
	Repeat,
	SectionOccurrence,
	SimpleSlot,
	Slot,
	TempoChange,
	Words,
} from "./types.js";

/**
 * Where a played bar comes from, for its words (grammar 7.7): its bar
 * line, its place among that line's bars (from 0), the pass of the repeat
 * it plays in (null outside one, and in an open repeat, whose passes are
 * unknown) and how many passes that repeat plays here, and the line of
 * the replay heading it plays under, if any.
 */
export type BarSource = {
	line: number;
	bar: number;
	pass: number | null;
	passes: number | null;
	replay: number | null;
};
/** Charge the syllable budget for `n` syllables about to be placed: false, charging nothing, when it has no room. */
export type Charge = (n: number) => boolean;
/**
 * The words a played bar sings, given where it comes from: it places what
 * no earlier play placed, charging each placing before making it, and
 * returns the singing, which gives the words (undefined when none); null,
 * with nothing sung, when the budget refuses a placing. `verses` says how
 * many it would sing, with no other effect, so that budget is checked
 * before a bar is sung.
 */
export type Sing = {
	(bar: PlayedBar, from: BarSource, charge: Charge): (() => PlayedBar["lyrics"]) | null;
	verses(bar: PlayedBar, from: BarSource): number;
};

/** Nested repeats multiply; expansion stops here rather than run away. */
export const MAX_EXPANDED_BARS = 10_000;

/** The bars one of `share` parts may play: its share of the cap. */
const barsFor = (share: number) => Math.max(1, Math.floor(MAX_EXPANDED_BARS / share));
/**
 * The work one of `share` parts may do: ten times its bars. A part of a
 * chart of several also reads at most this many lines, so the parts
 * times the lines never multiply.
 */
export const workFor = (share: number) => barsFor(share) * 10;
/**
 * The directive lines one of `share` streams may apply: ten times its
 * work. A stream is a part, or one line of a part that writes lines, so a
 * chart's two-line part has two and each applies 500,000; `extractPart`
 * plays a part of no lines, or one named line, as one stream. Every
 * repetition of a section applies its directive lines again, so N
 * repetitions of N lines would cost N squared with no bound but the
 * file's size. An application costs about 30 ns, so a million bound it at
 * tens of milliseconds; real charts apply a handful (the examples and
 * fixtures at most 10, the owner's songs at most 2).
 */
export const directivesFor = (share: number) => workFor(share) * 10;

/**
 * The syllables a chart's words may place. A verse is placed again in
 * each meter and hold state its bar plays in, since each syllable's onset
 * differs, and the parse keeps every placing (plays that place it alike,
 * a repeat or a replay in the same meter, share one): 128 meters of a
 * 100,000-syllable verse kept 12.9 million syllables in 1.3 GB. Real
 * charts place at most 66 (the examples and fixtures); a long musical
 * number of ten singing parts, 5,000 syllables each in two meters, places
 * 100,000.
 */
export const MAX_PLACED_SYLLABLES = 1_000_000;

/** The syllables one of `share` streams may place: its share of the cap. */
const syllablesFor = (share: number) => Math.max(1, Math.floor(MAX_PLACED_SYLLABLES / share));

/**
 * The lines one of several parts reads: its share of the work, since the
 * parts times the lines would otherwise multiply; and the first it
 * doesn't read, if any. A chart of one part reads every line.
 */
function shareOf(lines: Line[], share: number, most: number): { readable: Line[]; unread?: Line } {
	const unread = share > 1 ? lines[most] : undefined;
	return unread ? { readable: lines.slice(0, most), unread } : { readable: lines };
}

type BarsLine = Extract<Line, { kind: "bars" }>;

/** A slot without its syllable: `%` copies a bar's notes, not its words (grammar 4.3). */
const unsungSimple = (s: SimpleSlot): SimpleSlot => {
	if (s.kind !== "chord" || !s.syllable) return s;
	const { syllable: _, ...rest } = s;
	return rest;
};
const unsung = (s: Slot): Slot =>
	s.kind === "group" ? { ...s, members: s.members.map(unsungSimple) } : unsungSimple(s);
type SectionLine = Extract<Line, { kind: "section" }>;
/** A heading and the lines under it; `key` is its name normalized, once ("" before the first heading). */
type Section = { heading: SectionLine | null; key: string; lines: Line[] };
/** A cell with `%` already resolved to the slots it copies. */
type Played =
	| {
			kind: "bar";
			meter: Meter | null;
			slots: Slot[];
			own: boolean;
			written: number;
			/** Its place among its line's bars, from 0. */
			bar: number;
			rehearsal?: string;
			words?: Words[];
			tacet?: true;
	  }
	| { kind: "fermata" }
	| { kind: "direction"; direction: Direction };
/**
 * Where play is: the main pass, which stops at the jump; seeking the segno
 * or the coda, playing nothing; the return after the jump; or done.
 */
type Phase = "main" | "jumped" | "seek segno" | "seek coda" | "return" | "done";
/**
 * How each mark moves play along. A mark the jump does not use is an error
 * that drops the jump, so with a jump planned every mark here applies.
 */
const NEXT: Partial<Record<Phase, Partial<Record<Direction["kind"], Phase>>>> = {
	main: { jump: "jumped" },
	"seek segno": { segno: "return" },
	"seek coda": { coda: "return" },
	return: { fine: "done", "to coda": "seek coda" },
};

/** The warning for a cell whose slots divide its beats unevenly (grammar 2.1). */
function uneven(slots: number, meter: Meter, line: number): ChartDiagnostic | null {
	const b = beatsOf(meter);
	if (b % slots === 0 || slots % b === 0) return null;
	return {
		line,
		severity: "warning",
		message: `${slots} slots divide ${b} beats unevenly`,
		token: `${slots}`,
	};
}

const PUSH_MARKS = { eighth: "<", sixteenth: "<<" } as const;
const PUSH_LENGTH = { eighth: 1 / 8, sixteenth: 1 / 16 } as const;

/** Why a push can't take its time from a slot this long; null when it can. */
function pushProblem(push: Push, before: number | null): string | null {
	if (before === null)
		return "a push takes its time from the slot before it, and nothing plays before this one; write a pickup bar";
	return PUSH_LENGTH[push] > before + 1e-9
		? `${push === "eighth" ? "an eighth" : "a sixteenth"} push is longer than the slot before it`
		: null;
}

/**
 * A bar's pushes as its slots time them: the first slot (whose push takes
 * its time from the bar before), the problems of the others, each once in
 * order, and the last slot's length; null when the bar has no slots.
 */
type Pushes = {
	first: { push?: Push } | null;
	inner: [Push, string][];
	last: number | null;
};

/**
 * What a bar's pushes need of its slots, read once however many meters it
 * plays in: its first slot, each later push with the share of its slot
 * taken by the slot before it, and the last slot's share. A slot's length
 * in a meter is its share times the meter's length over the slots, as
 * `slotTimes` reckons it, so a meter costs only the bar's pushes.
 */
type PushPlan = {
	first: { push?: Push } | null;
	pushed: { push: Push; prior: number }[];
	last: number | null;
	slots: number;
};

function pushPlan(slots: Slot[]): PushPlan {
	const shared = sharesOf<SimpleSlot & { push?: Push }>(slots);
	const plan: PushPlan = {
		first: shared.members[0]?.slot ?? null,
		pushed: [],
		last: null,
		slots: shared.slots,
	};
	for (const { slot, share } of shared.members) {
		if (plan.last !== null && slot.push) plan.pushed.push({ push: slot.push, prior: plan.last });
		plan.last = share;
	}
	return plan;
}

function pushesIn(plan: PushPlan, meter: Meter): Pushes {
	const each = meter.n / meter.d / plan.slots;
	const inner = new Map<string, Push>();
	for (const { push, prior } of plan.pushed) {
		const problem = pushProblem(push, each * prior);
		if (problem && !inner.has(problem)) inner.set(problem, push);
	}
	return {
		first: plan.first,
		inner: [...inner].map(([problem, push]) => [push, problem]),
		last: plan.last === null ? null : each * plan.last,
	};
}

const normalize = (name: string) => name.toLowerCase().replace(/\s+/g, " ").trim();

const isWritten = (s: Section) => s.lines.some((l) => l.kind === "bars" || l.kind === "invalid");

/**
 * For each section, the first written section after it with its name, when
 * there is one: one pass from the end, so an empty heading's message costs
 * constant time, not a scan of the chart.
 */
function writtenLater(sections: Section[]): Map<Section, SectionLine | undefined> {
	const next = new Map<string, SectionLine>();
	const later = new Map<Section, SectionLine | undefined>();
	for (let i = sections.length - 1; i >= 0; i--) {
		const s = sections[i] as Section;
		if (!s.heading) continue;
		later.set(s, next.get(s.key));
		if (isWritten(s)) next.set(s.key, s.heading);
	}
	return later;
}

/** Grammar §6: an empty section that matches nothing, and how to fix it; `later` is where it is written, if it is. */
function unmatchedReplay(heading: SectionLine, later: SectionLine | undefined): string {
	const fix = later
		? `replays use only earlier sections (it is written at line ${later.line})`
		: "write its bars under it, or remove the heading";
	return `"${heading.name}" has no bars and no earlier section has that name; ${fix}`;
}

/** Every played bar in order, with an open repeat's pass included once. */
export function flattenBars(events: ChartEvent[]): PlayedBar[] {
	return events.flatMap((e) =>
		e.kind === "bar" ? [e.bar] : e.kind === "open" ? flattenBars(e.events) : [],
	);
}

/** Remove the last bar, looking inside a final open pass and past a final fermata; the bar removed, or null. */
function removeLastBar(events: ChartEvent[]): PlayedBar | null {
	for (let i = events.length - 1; i >= 0; i--) {
		const e = events[i];
		if (e?.kind === "bar") {
			events.splice(i, 1);
			return e.bar;
		}
		const inner = e?.kind === "open" ? removeLastBar(e.events) : null;
		if (inner) return inner;
	}
	return null;
}

/**
 * Turn the written chart into the bars in play order: sections and their
 * replays, repeats, directive changes, `%` and elision. Its bars count
 * `written` from 1, a pickup included; `parseChart` and `extractPart`
 * renumber a pickup to 0 (grammar 2.4).
 */
/** The lines of a repeat's ending for `pass` (grammar 5.1), or none. */
const endingOn = (it: Extract<Item, { kind: "bracket" }>, pass: number): Entry[] =>
	it.endings.find((x) => x.passes.includes(pass))?.entries ?? [];

/**
 * `label` names the part a projected chart is (grammar 7.4), for its
 * messages; `share` is how many parts split the expansion budget.
 */
export function expand(
	lines: Line[],
	label?: string,
	share = 1,
	/** False for one line of a part (grammar 7.6): the pedal is the part's, warned of once its lines are folded. */
	pedal = true,
	/** The words each bar sings, for the line that sings them (grammar 7.7). */
	sing?: Sing,
): {
	events: ChartEvent[];
	sections: SectionOccurrence[];
	diagnostics: ChartDiagnostic[];
	/** Whether play stopped at a limit: what follows from that alone goes unreported. */
	stopped: boolean;
	/**
	 * The first written number of each line this expansion reads that writes
	 * a bar, by its line number: counting from 1 with no pickup shift, over
	 * the lines given (one stream's, in a chart of parts: no system sharing),
	 * played or not. None for a line that writes no bar, and for a line past
	 * a part's share of lines. `withFirstWritten` makes the bar lines' field.
	 */
	firsts: Map<number, number>;
	/**
	 * Each heading's section as `firsts` counts it, by the heading's line: how
	 * many bars were written before it, and before the next heading.
	 */
	spans: Map<number, number[]>;
} {
	const diagnostics: ChartDiagnostic[] = [];
	const maxBars = barsFor(share);
	// Repeats of bodies that play no bars (fermatas only) are bounded too.
	const maxWork = workFor(share);
	const maxApplied = directivesFor(share);
	const maxPlaced = syllablesFor(share);
	const { readable, unread } = shareOf(lines, share, maxWork);
	// The return after a jump plays sections again: it reports only what the first pass did not.
	const reported = new Set<string>();
	let again = false;
	const error = (line: number, message: string, token: string) => {
		const key = `${line}\u0000${message}`;
		if (again && reported.has(key)) return;
		reported.add(key);
		diagnostics.push({ line, severity: "error", message, token });
	};

	const sections: Section[] = [{ heading: null, key: "", lines: [] }];
	for (const l of readable) {
		if (l.kind === "section") sections.push({ heading: l, key: normalize(l.name), lines: [] });
		else if (l.kind !== "title") sections.at(-1)?.lines.push(l);
	}

	// % copies the bar written before it, one-bar meter included, so a section plays the same wherever it is replayed.
	const resolved = new Map<BarsLine, Played[]>();
	/**
	 * The bar a `%` copies, and its copy once one is made: every `%` after one
	 * written bar shares it, so the plays that read slots (pushes, the pedal,
	 * the words) read it once, as for a bar played again. Nothing changes
	 * played slots in place.
	 */
	let previous: { meter: Meter | null; slots: Slot[]; tacet?: true; copy?: Slot[] } | null = null;
	const tacetBefore = (line: number, what: string) =>
		error(line, `${label ?? "this part"} was tacet in the bar before; ${what}`, what.slice(0, 1));
	let written = 0;
	/** A rehearsal mark waiting for the bar after it (grammar 2.5). */
	const pending: { mark: { label: string; line: number } | null } = { mark: null };
	/** The bar as written, with the mark before it and its own words. */
	const marked = (bar: Extract<Played, { kind: "bar" }>, words: Words[] | undefined): Played => {
		const out: Extract<Played, { kind: "bar" }> = { ...bar };
		if (pending.mark) out.rehearsal = pending.mark.label;
		if (words) out.words = words;
		pending.mark = null;
		return out;
	};
	type WrittenCell = BarsLine["cells"][number];
	const markBar = (c: Extract<WrittenCell, { kind: "rehearsal" }>, line: number): null => {
		if (pending.mark) error(line, "two rehearsal marks on one bar", `@${c.label}`);
		pending.mark = { label: c.label, line };
		return null;
	};
	const simile = (c: Extract<WrittenCell, { kind: "simile" }>, line: number): Played => {
		if (!previous) error(line, "% has no bar before it to repeat", "%");
		else if (previous.tacet) tacetBefore(line, "% has nothing to copy");
		const meter = previous?.meter ?? null;
		if (previous) previous.copy ??= previous.slots.map(unsung);
		const slots: Slot[] = previous?.copy ?? [{ kind: "hold" }];
		return marked({ kind: "bar", meter, slots, own: false, written: ++written, bar: 0 }, c.words);
	};
	/** A bar that opens with `/` holds what was sounding before it. */
	const checkHold = (c: Extract<WrittenCell, { kind: "slots" }>, line: number) => {
		const first = c.slots[0];
		const head = first?.kind === "group" ? first.members[0] : first;
		if (head?.kind !== "hold") return;
		if (!previous) error(line, "/ has nothing before it to hold", "/");
		else if (previous.tacet) tacetBefore(line, "/ has nothing to hold");
	};
	const ownBar = (c: Extract<WrittenCell, { kind: "slots" }>, line: number): Played => {
		checkHold(c, line);
		previous = { meter: c.meter, slots: c.slots, ...(c.tacet && { tacet: c.tacet }) };
		const bar = {
			kind: "bar",
			meter: c.meter,
			slots: c.slots,
			own: true,
			written: ++written,
			bar: 0,
			...(c.tacet && { tacet: c.tacet }),
		} as const;
		return marked(bar, c.words);
	};
	const resolveCell = (c: WrittenCell, line: number): Played | null => {
		if (c.kind === "fermata") return { kind: "fermata" };
		if (c.kind === "direction") return c;
		if (c.kind === "rehearsal") return markBar(c, line);
		return c.kind === "simile" ? simile(c, line) : ownBar(c, line);
	};
	/** Each bar line's first written number, by its line number; none for a line that writes no bar. */
	const firsts = new Map<number, number>();
	const resolveLine = (l: BarsLine): Played[] => {
		let bar = 0;
		return l.cells
			.map((c) => resolveCell(c, l.line))
			.filter((p): p is Played => p !== null)
			.map((p) => (p.kind === "bar" ? { ...p, bar: bar++ } : p));
	};
	/** A line's bars take the numbers after those written before it; an excluded line's too. */
	const readLine = (l: Line) => {
		const first = written + 1;
		if (l.kind === "invalid") written += l.written;
		if (l.kind === "bars") resolved.set(l, resolveLine(l));
		if (written >= first) firsts.set(l.line, first);
	};
	const spans = new Map<number, number[]>();
	for (const s of sections) {
		const from = written;
		for (const l of s.lines) readLine(l);
		if (s.heading) spans.set(s.heading.line, [from, written]);
	}
	const unused = pending.mark;
	if (unused)
		error(unused.line, "a rehearsal mark marks the bar after it; none follows", `@${unused.label}`);

	// Pair |: and :| within each section, with any endings. A line that is neither bars nor a
	// directive plays nothing, so it is left out, at the top and inside a repeat (an ending holds
	// only bar lines): each pass and each replay walks only what it plays.
	const plays = (e: Entry) => e.line.kind === "bars" || e.line.kind === "directive";
	const playing = (items: Item[]) =>
		items.flatMap((it): Item[] => {
			if (it.kind === "line") return plays(it) ? [it] : [];
			return [{ ...it, entries: it.entries.filter(plays) }];
		});
	const itemsOf = new Map(sections.map((s) => [s, playing(pairRepeats(s.lines, error))]));
	const plan: JumpPlan | null = planJump(readable, error);

	const start = (): {
		key: Key | null;
		time: Meter;
		tempo: number | null;
		change: PlayedBar["tempoChange"];
		feel: Feel;
		swingPercent: number | undefined;
	} => ({
		key: null,
		time: { n: 4, d: 4 },
		tempo: null,
		change: null,
		feel: "straight",
		swingPercent: undefined,
	});
	const state = start();
	const warned = new Set<number>();
	const warn = (line: number, message: string, token: string) => {
		if (warned.has(line)) return;
		warned.add(line);
		diagnostics.push({ line, severity: "warning", message, token });
	};
	/** A rit. or accel. runs from the next bar to the next `tempo:`; `a tempo` ends it. */
	const changeTempo = (c: TempoChange, line: number) => {
		if (c.kind === "a tempo") {
			if (!state.change) warn(line, "a tempo, but no rit. or accel. is in force", "a tempo");
			state.change = null;
			return;
		}
		const from = state.tempo;
		const wrongWay =
			c.kind === "rit" ? (to: number, f: number) => to >= f : (to: number, f: number) => to <= f;
		if (c.to !== null && from !== null && wrongWay(c.to, from))
			warn(
				line,
				`${c.kind}. to ${c.to} is not ${c.kind === "rit" ? "slower" : "faster"} than ${from}`,
				`${c.kind}. to ${c.to}`,
			);
		state.change = { kind: c.kind, from, to: c.to };
	};
	const apply = (set: Directives, line: number) => {
		if (set.key) state.key = set.key;
		if (set.time) state.time = set.time;
		if (set.tempo) {
			state.tempo = set.tempo;
			state.change = null;
		}
		if (set.tempoChange) changeTempo(set.tempoChange, line);
		if (set.feel) {
			state.feel = set.feel;
			state.swingPercent = set.swingPercent;
		}
	};
	let count = 0;
	let work = 0;
	let applied = 0;
	let placed = 0;
	let capped = false;
	let openDepth = 0;
	const nestedOpen = new Set<number>();
	const checked = new Set<Played>();
	/** Verses sung by bars playing again: work, counted for the message. */
	let againSung = 0;
	/** Bars a replay's `->` cut after they played: `count` counts them, the output doesn't. */
	let cutBars = 0;
	/** Why play stopped, after the bars it played: each limit but the bar cap's. */
	const reasons = {
		verses: () =>
			`the bars played again sing too many verses (${againSung.toLocaleString("en-US")})`,
		lines: () => `each of ${share} parts reads at most ${maxWork} lines`,
		work: () => "its repeats play too many times",
		directives: () =>
			`its directive lines are applied too many times (${maxApplied.toLocaleString("en-US")})`,
		syllables: () =>
			`its sung words place too many syllables (${maxPlaced.toLocaleString("en-US")})`,
	};
	/** Stop playing, saying why: the bar cap, the verses sung again, repeats that play too much, directive lines applied too often, or a part's lines. */
	const stop = (line: number, why: "bars" | keyof typeof reasons = "work") => {
		capped = true;
		const what =
			why === "bars"
				? `expansion stopped at ${maxBars} bars`
				: `expansion stopped after ${count - cutBars} bars: ${reasons[why]()}`;
		error(line, what, "x");
	};
	/** A part that stopped reading its lines before play stopped says so. */
	const readAll = (next: Line | undefined) => {
		// Play that ended (at Fine, after the jump) never reaches the lines past the share.
		if (next && !capped && phase !== "done") stop(next.line, "lines");
	};
	let sectionName: string | null = null;
	/** The pass of the repeat being played, and the replay heading being played, for the words (grammar 7.7). */
	const where: Pick<BarSource, "pass" | "passes" | "replay"> = {
		pass: null,
		passes: null,
		replay: null,
	};
	let phase: Phase = "main";
	const stopped = () => capped || phase === "jumped" || phase === "done";
	const jumped = () => phase === "jumped";
	const seeking = () => phase === "seek segno" || phase === "seek coda";
	/** The jump is taken once; after it, `To Coda` and `Fine` take effect. */
	const direct = (d: Direction) => {
		if (plan) phase = NEXT[phase]?.[d.kind] ?? phase;
	};

	/** A written bar's slot count, checked the first time it plays. */
	const checkSlots = (p: Extract<Played, { kind: "bar" }>, meter: Meter, line: number) => {
		if (!p.own || checked.has(p)) return;
		checked.add(p);
		const warning = uneven(p.slots.length, meter, line);
		if (warning) diagnostics.push(warning);
	};
	/** A bar as played now; in a one-bar meter it also carries the `time:` in force (grammar 2.4). */
	const barOf = (p: Extract<Played, { kind: "bar" }>, line: number): PlayedBar => {
		const meter = p.meter ?? state.time;
		const { key, tempo, change: tempoChange, feel, swingPercent } = state;
		return {
			index: 0,
			written: p.written,
			line,
			section: sectionName,
			meter,
			...(p.meter && { time: state.time }),
			key,
			tempo,
			tempoChange,
			feel,
			...(swingPercent === undefined ? {} : { swingPercent }),
			slots: p.slots,
			...(p.rehearsal === undefined ? {} : { rehearsal: p.rehearsal }),
			...(p.words === undefined ? {} : { words: p.words }),
			...(p.tacet && { tacet: p.tacet }),
		};
	};
	/** Where a played bar comes from, for its words (grammar 7.7). */
	const sourceOf = (p: Extract<Played, { kind: "bar" }>, line: number): BarSource => ({
		line,
		bar: p.bar,
		...where,
	});
	/** The syllable budget, charged as each placing is made. */
	const charge: Charge = (n) => {
		if (placed + n > maxPlaced) return false;
		placed += n;
		return true;
	};
	/** How long the slot played just before is, in whole notes; null after a fermata or at the start. */
	const before: { length: number | null } = { length: null };
	const pushReported = new Set<string>();
	const report = (line: number, problem: string | null | undefined, push: Push | undefined) => {
		const key = `${line}\u0000${problem}`;
		if (!problem || pushReported.has(key)) return;
		pushReported.add(key);
		error(line, problem, PUSH_MARKS[push ?? "eighth"]);
	};
	const plans = new WeakMap<Slot[], PushPlan>();
	const planOf = (slots: Slot[]) => {
		let plan = plans.get(slots);
		if (!plan) {
			plan = pushPlan(slots);
			plans.set(slots, plan);
		}
		return plan;
	};
	const pushesOf = perWritten((slots: Slot[], meter: Meter) => pushesIn(planOf(slots), meter));
	/** Each push takes its time from the slot played just before it (grammar 2.8). */
	const checkPushes = (bar: PlayedBar) => {
		const { first, inner, last } = pushesOf(bar.slots, bar.meter);
		if (first?.push) report(bar.line, pushProblem(first.push, before.length), first.push);
		for (const [push, problem] of inner) report(bar.line, problem, push);
		if (last !== null) before.length = last;
	};
	/**
	 * The verses a written bar would sing playing again here: work, since
	 * many verses replayed many times would otherwise multiply. Its first
	 * play's are as many as are written, so they cost nothing more. Asked
	 * before the bar is sung, so a bar the budget stops sings nothing.
	 */
	const sungBefore = new Set<Played>();
	const replayedVerses = (p: Extract<Played, { kind: "bar" }>, bar: PlayedBar, line: number) =>
		sungBefore.has(p) ? (sing?.verses(bar, sourceOf(p, line)) ?? 0) : 0;
	/** Each output bar's charge for its verses, so a bar `->` cuts gives its charge back to the message. */
	const charged = new WeakMap<PlayedBar, number>();
	/** A bar as played and sung: its checks and its words, once the budgets have room for it; else the budget it would pass. */
	const playBar = (
		p: Extract<Played, { kind: "bar" }>,
		line: number,
	): PlayedBar | "verses" | "syllables" => {
		const bar = barOf(p, line);
		const again = replayedVerses(p, bar, line);
		if (work + again > maxWork) return "verses";
		// The words are placed first: a bar whose placing the budget refuses sings nothing and does not play.
		const words = sing?.(bar, sourceOf(p, line), charge);
		if (words === null) return "syllables";
		work += again;
		againSung += again;
		sungBefore.add(p);
		checkSlots(p, bar.meter, line);
		checkPushes(bar);
		const lyrics = words?.();
		const played = lyrics ? { ...bar, lyrics } : bar;
		if (again) charged.set(played, again);
		return played;
	};
	const emit = (p: Played, line: number, out: ChartEvent[]) => {
		if (stopped()) return;
		if (p.kind === "direction") return direct(p.direction);
		if (seeking()) return;
		if (++work > maxWork) return stop(line);
		if (p.kind === "fermata") {
			before.length = null;
			return void out.push({ kind: "fermata", line });
		}
		if (count >= maxBars) return stop(line, "bars");
		const played = playBar(p, line);
		if (typeof played === "string") return stop(line, played);
		count++;
		out.push({ kind: "bar", bar: played });
	};
	/**
	 * Play `body` `repeat` times into `out`; an open repeat plays one pass
	 * inside an open event. Its pass is work, as a counted pass is: a pass
	 * that plays nothing would otherwise repeat for free.
	 */
	const times = (
		repeat: Repeat,
		line: number,
		out: ChartEvent[],
		body: (into: ChartEvent[]) => void,
	) => {
		if (repeat === "open") {
			// Not once play has stopped: the stop is the only report of what it cut short.
			if (!capped && ++work > maxWork) return stop(line);
			if (openDepth > 0) {
				if (!nestedOpen.has(line))
					error(line, "an open repeat inside another open repeat", "x ...");
				nestedOpen.add(line);
				body(out);
				return;
			}
			const inner: ChartEvent[] = [];
			openDepth++;
			body(inner);
			openDepth--;
			out.push({ kind: "open", line, events: inner });
			return;
		}
		// After the jump every repeat plays once.
		passes(phase === "main" ? (repeat ?? 1) : 1, repeat !== null, line, () => body(out));
	};
	/** Play `n` passes; a repeat's are numbered for the words (grammar 7.7), a plain line's are not. */
	const passes = (n: number, counted: boolean, line: number, play: () => void) => {
		const outer = { ...where };
		if (counted) where.passes = n;
		for (let i = 0; i < n && !stopped(); i++) {
			if (++work > maxWork) return stop(line);
			if (counted) where.pass = i + 1;
			play();
		}
		Object.assign(where, { pass: outer.pass, passes: outer.passes });
	};

	/** A directive line applied as play reaches it, once the budget has room for it. */
	const applyLine = (l: Extract<Line, { kind: "directive" }>) => {
		if (++applied > maxApplied) return stop(l.line, "directives");
		apply(l.set, l.line);
	};
	const playLine = ({ line: l, repeat }: Entry, out: ChartEvent[]) => {
		if (stopped()) return;
		if (l.kind === "directive") return applyLine(l);
		if (l.kind !== "bars") return;
		times(repeat, l.line, out, (into) => {
			for (const c of resolved.get(l) ?? []) emit(c, l.line, into);
		});
	};
	const playItems = (items: Item[], out: ChartEvent[]) => {
		for (const it of items) {
			if (it.kind === "line") playLine(it, out);
			else if (it.endings.length) playEndings(it, out);
			else
				times(it.repeat, it.line, out, (into) => {
					for (const e of it.entries) playLine(e, into);
				});
		}
	};
	/** Each pass plays the body, then its ending; after the jump, only the last pass. */
	const playEndings = (it: Extract<Item, { kind: "bracket" }>, out: ChartEvent[]) => {
		const highest = typeof it.repeat === "number" ? it.repeat : 1;
		const first = phase === "main" ? 1 : highest;
		const outer = { ...where };
		// After the jump only the last pass plays.
		where.passes = highest - first + 1;
		for (let pass = first; pass <= highest && !stopped(); pass++) {
			if (++work > maxWork) return stop(it.line);
			// The return after a jump is no new pass: it plays pass 1's words (grammar 7.7).
			where.pass = phase === "main" ? pass : 1;
			for (const e of it.entries) playLine(e, out);
			for (const e of endingOn(it, pass)) playLine(e, out);
		}
		Object.assign(where, { pass: outer.pass, passes: outer.passes });
	};

	const events: ChartEvent[] = [];
	const occurrences: [Omit<SectionOccurrence, "form">, ChartEvent[]][] = [];
	const definitions = new Map<string, Section>();
	const later = writtenLater(sections);
	/** Headings already played, so a written section played again by the jump is a replay. */
	const heard = new Set<number>();
	const playSections = () => {
		for (const s of sections) {
			if (stopped()) return;
			playSection(s);
		}
	};
	type Heading = { replayOf: number | null; elided: boolean };
	/** A written section's bars into `out`. */
	const playWritten = (s: Section, h: SectionLine, out: ChartEvent[]): Heading => {
		definitions.set(s.key, s);
		if (h.elided) error(h.line, "-> is only for a replay; leave the bar out instead", "->");
		times(h.repeat, h.line, out, (into) => playItems(itemsOf.get(s) ?? [], into));
		return { replayOf: null, elided: false };
	};
	/** The written number of the last bar written in each section, found once: every `->` replay asks. */
	const lastWritten = new Map<Section, number | undefined>();
	const lastIn = (s: Section) => {
		if (lastWritten.has(s)) return lastWritten.get(s);
		const bars = s.lines.flatMap((l) => (l.kind === "bars" ? (resolved.get(l) ?? []) : []));
		const last = bars.findLast((p) => p.kind === "bar");
		lastWritten.set(s, last?.kind === "bar" ? last.written : undefined);
		return lastWritten.get(s);
	};
	/** Whether `out` ends with the last bar written in `s` (grammar 6: what `->` cuts). */
	const reachesEnd = (s: Section, out: ChartEvent[]) => {
		const last = lastIn(s);
		return last !== undefined && flattenBars(out).at(-1)?.written === last;
	};
	/** A replay's bars into `out`, then its own lines; null when it replays nothing. */
	const playReplay = (s: Section, h: SectionLine, out: ChartEvent[]): Heading | null => {
		// A nameless heading is already an error; it has nothing to replay.
		if (!h.name) return null;
		const source = definitions.get(s.key);
		if (!source?.heading) {
			error(h.line, unmatchedReplay(h, later.get(s)), h.name);
			return null;
		}
		where.replay = h.line;
		times(h.repeat, h.line, out, (into) => playItems(itemsOf.get(source) ?? [], into));
		where.replay = null;
		// It cuts the last bar as written; play stopped before it (a Fine, a To Coda) never reaches it.
		const cut = h.elided && reachesEnd(source, out) ? removeLastBar(out) : null;
		if (cut) {
			// The message counts what is output: the cut bar and its verses are not.
			cutBars++;
			againSung -= charged.get(cut) ?? 0;
		}
		const elided = cut !== null;
		// A replay heading stands for its bars: its own lines (directives) come after them.
		playItems(itemsOf.get(s) ?? [], out);
		return { replayOf: source.heading.line, elided };
	};
	/** A section occurrence; one the jump plays again is a replay of itself. */
	const record = (h: SectionLine, out: ChartEvent[], replayOf: number | null, elided: boolean) => {
		// Sections the return passes over while seeking play nothing and are not occurrences.
		if (phase !== "main" && phase !== "jumped" && !out.length) return;
		const of = replayOf ?? (heard.has(h.line) ? h.line : null);
		heard.add(h.line);
		occurrences.push([
			{ name: h.name, line: h.line, replayOf: of, firstBar: null, lastBar: null, elided },
			out,
		]);
	};
	const playSection = (s: Section) => {
		const h = s.heading;
		sectionName = h?.name ?? null;
		if (!h) return playItems(itemsOf.get(s) ?? [], events);
		const out: ChartEvent[] = [];
		const played = isWritten(s) ? playWritten(s, h, out) : playReplay(s, h, out);
		if (!played) return;
		append(events, out);
		record(h, out, played.replayOf, played.elided);
	};
	playSections();
	if (jumped() && plan) {
		// The return reads the chart again from the top, so the directives in force are the written ones.
		Object.assign(state, start());
		again = true;
		phase = plan.to === "start" ? "return" : "seek segno";
		playSections();
	}
	readAll(unread);

	flattenBars(events).forEach((b, i) => {
		b.index = i + 1;
	});
	const forms = new Map<number, number>();
	const sectionsOut = occurrences.map(([occ, out]): SectionOccurrence => {
		const bars = flattenBars(out);
		const written = occ.replayOf ?? occ.line;
		if (!forms.has(written)) forms.set(written, forms.size);
		return {
			...occ,
			firstBar: bars[0]?.index ?? null,
			lastBar: bars.at(-1)?.index ?? null,
			form: forms.get(written) ?? 0,
		};
	});
	if (pedal) append(diagnostics, pedalWarnings(flattenBars(events)));
	return { events, sections: sectionsOut, diagnostics, stopped: capped, firsts, spans };
}
