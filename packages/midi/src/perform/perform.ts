/** A chart's play order as timed notes, in exact quarters (spec 4). */
import type { ChartEvent, ChartParse, PlayedBar, PlayedLyrics, SimpleSlot } from "barmark";
import { chargePerformance, type Work } from "./budget.js";
import { applyPushes } from "./figures.js";
import { keysOf } from "./keys.js";
import { lineNotes, type TimedSlot } from "./line.js";
import { lyricsOf } from "./lyrics.js";
import { markersOf, wordsOf } from "./marks.js";
import { pedalEvents } from "./pedal.js";
import { add, barQuarters, cmp, slotQuarters, sub, toNumber, ZERO } from "./quarters.js";
import { swingLine, swingMap } from "./swing.js";
import { type TimedBar, tempoMap } from "./tempo.js";
import { textsOf } from "./texts.js";
import { type Stream, streamBar, type TrackPlan, tracksOf } from "./tracks.js";
import type { MidiLoss, Performance, PerformedTrack, Quarters } from "./types.js";

/** The play order from the events: bars at their onsets, each marked when a fermata follows it, an open repeat's events once. */
export function timeline(events: ChartEvent[]): { bars: TimedBar[]; open: PlayedBar | null } {
	const bars: TimedBar[] = [];
	let at = ZERO;
	let open: PlayedBar | null = null;
	const walk = (list: ChartEvent[]) => {
		for (const e of list) {
			if (e.kind === "bar") {
				bars.push({ bar: e.bar, at });
				at = add(at, barQuarters(e.bar.meter));
			} else if (e.kind === "fermata") {
				const before = bars.at(-1);
				if (before) before.fermata = true;
			} else {
				const first = bars.length;
				walk(e.events);
				open ??= bars[first]?.bar ?? null;
			}
		}
	};
	walk(events);
	return { bars, open };
}

const openLoss = (bar: PlayedBar): MidiLoss => ({
	code: "open-repeat",
	message: "an open repeat (x ...) plays once: MIDI can't repeat as needed",
	bar: bar.index,
	written: bar.written,
});

/** A rest's stand-in: where a line rests or its part is tacet, an N.C. fills the bar, as the parse writes a tacet bar. */
const REST: SimpleSlot = { kind: "nc" };

/** A line's slots in play order at their onsets; an N.C. for each bar where it doesn't play. */
function streamSlots(timed: TimedBar[], stream: Stream): TimedSlot[] {
	return timed.flatMap(({ bar, at }) =>
		slotQuarters(streamBar(bar, stream)?.slots ?? [REST], bar.meter).map((s) => ({
			...s,
			at: add(at, s.at),
		})),
	);
}

/** A line as written and as pushed (3.6), and where each pushed onset moved to. */
type Played = { pushed: TimedSlot[]; moved: (at: Quarters) => Quarters };

function played(line: TimedSlot[]): Played {
	const pushed = applyPushes(line);
	const key = (at: Quarters) => `${at.n}/${at.d}`;
	const moved = new Map<string, Quarters>();
	line.forEach((t, i) => {
		const to = pushed[i]?.at;
		if (to && cmp(to, t.at) !== 0) moved.set(key(t.at), to);
	});
	return { pushed, moved: (at) => moved.get(key(at)) ?? at };
}

/**
 * The track each part's lyrics go to (3.8): its singing line's, else its
 * first track; the first track for lyrics no part sings.
 */
function singerOf(
	parse: ChartParse,
	plans: TrackPlan[],
): (label?: string) => TrackPlan | undefined {
	// Built once: each label's part (the first, as `findIndex` finds it) and each part's tracks.
	const partOf = new Map<string, number>();
	parse.parts.forEach((p, i) => {
		const key = p.label?.toLowerCase();
		if (key !== undefined && !partOf.has(key)) partOf.set(key, i);
	});
	const tracksOfPart = new Map<number, TrackPlan[]>();
	for (const t of plans) {
		if (t.partIndex === null) continue;
		const own = tracksOfPart.get(t.partIndex);
		if (own) own.push(t);
		else tracksOfPart.set(t.partIndex, [t]);
	}
	const find = (label?: string) => {
		if (label === undefined) return plans[0];
		const i = partOf.get(label.toLowerCase()) ?? -1;
		const sings = parse.parts[i]?.sings;
		const own = tracksOfPart.get(i) ?? [];
		const line = own.find((t) => t.role === "line" && (t.streams[0]?.line ?? "") === sings);
		return line ?? own[0] ?? plans[0];
	};
	// Each label resolved once: a chart of many singing parts asks for every row of every bar.
	const known = new Map<string | undefined, TrackPlan | undefined>();
	return (label) => {
		if (!known.has(label)) known.set(label, find(label));
		return known.get(label);
	};
}

/**
 * Each track's lyrics (3.8), unswung: every played bar's rows go to the
 * track that sings them, read once for all tracks, a bar's rows in their
 * order.
 */
function lyricsByTrack(
	timed: TimedBar[],
	singer: (label?: string) => TrackPlan | undefined,
): Map<TrackPlan | undefined, PerformedTrack["lyrics"]> {
	const out = new Map<TrackPlan | undefined, PerformedTrack["lyrics"]>();
	for (const { bar, at } of timed) {
		const rows = new Map<TrackPlan | undefined, PlayedLyrics[]>();
		for (const row of bar.lyrics ?? []) {
			const plan = singer(row.part);
			const own = rows.get(plan);
			if (own) own.push(row);
			else rows.set(plan, [row]);
		}
		for (const [plan, own] of rows) {
			const list = out.get(plan) ?? [];
			for (const syllable of lyricsOf(own, at)) list.push(syllable);
			out.set(plan, list);
		}
	}
	return out;
}

/** Everything a track reads: the played bars, each line played, the swing, and who sings. */
type Context = {
	timed: TimedBar[];
	lines: Map<Stream, Played>;
	swing: (at: Quarters) => Quarters;
	lyrics: Map<TrackPlan | undefined, PerformedTrack["lyrics"]>;
	parse: ChartParse;
};

/** A plan performed: its lines' notes, its part's pedal, its lines' words and the lyrics it sings, swung. */
function performTrack(plan: TrackPlan, ctx: Context): PerformedTrack {
	const { timed, lines, swing } = ctx;
	const lineOf = (s: Stream): Played => {
		const line = lines.get(s);
		// `perform` plays every stream a plan names, its words' streams among them.
		if (!line) throw new Error(`perform: track ${plan.name} names a line it never played`);
		return line;
	};
	const swung = <T extends { at: Quarters }>(items: T[], moved: Played["moved"] = (at) => at) =>
		items.map((e) => ({ ...e, at: swing(moved(e.at)) }));
	const words = plan.words.flatMap((s) =>
		swung(
			timed.flatMap(({ bar, at }) => {
				const own = streamBar(bar, s);
				return own ? wordsOf(own, bar.meter, at) : [];
			}),
			lineOf(s).moved,
		),
	);
	// Lyrics move with the singing line's pushed notes.
	const singing = plan.role === "line" ? plan.streams[0] : undefined;
	const lyrics = ctx.lyrics.get(plan) ?? [];
	return {
		name: plan.name,
		part: plan.part,
		line: plan.line,
		role: plan.role,
		program: plan.program,
		notes: plan.streams
			.flatMap((s) => lineNotes(swingLine(lineOf(s).pushed, swing), plan))
			.sort((a, b) => cmp(a.at, b.at) || a.pitch - b.pitch),
		// The first part's bars are the chart's own (`null`), as are a single part's.
		pedal: swung(pedalEvents(ctx.parse, plan.partIndex === 0 ? null : plan.partIndex)),
		lyrics: swung(lyrics, singing && lineOf(singing).moved),
		words,
	};
}

/**
 * The chart's play order performed (spec 3.3, 4): a track per part line in
 * score order, a melodic part's harmony track, the tempo map, keys and
 * markers. Unbounded: a chart from someone else should go through
 * `exportMidi`, which refuses one past its limit (spec 3.10).
 */
export function perform(parse: ChartParse, options: { tempo?: number } = {}): Performance {
	return performWithin(parse, options);
}

/**
 * `perform`, its work charged to `work` when there is one, before any
 * note is built: past it, throws `TooMuchWork` (caught by the export).
 */
export function performWithin(
	parse: ChartParse,
	options: { tempo?: number },
	work?: Work,
): Performance {
	const { bars: timed, open } = timeline(parse.events);
	const bars: Performance["bars"] = timed.map(({ bar, at }) => ({
		index: bar.index,
		written: bar.written,
		at,
		meter: bar.meter,
	}));
	const last = timed.at(-1);
	const end = last ? add(last.at, barQuarters(last.bar.meter)) : ZERO;
	const plans = tracksOf(parse);
	// Charged before the tempo map, the first thing that grows with what is played.
	if (work) chargePerformance(parse, timed, plans, work);
	const tempo = tempoMap(timed, options);
	const keys = keysOf(timed);
	// Pushes land first, then swing moves every point once (3.6), one map for every line.
	const lines = new Map<Stream, Played>();
	for (const s of plans.flatMap((t) => t.streams)) lines.set(s, played(streamSlots(timed, s)));
	const { swing, losses } = swingMap(
		timed,
		[...lines.values()].flatMap((l) => l.pushed),
	);
	const lyrics = lyricsByTrack(timed, singerOf(parse, plans));
	const ctx: Context = { timed, lines, swing, lyrics, parse };
	return {
		title: parse.title,
		credits: parse.credits,
		bars,
		tempos: tempo.tempos,
		keys: keys.keys,
		markers: markersOf(parse, bars),
		texts: textsOf(parse, bars),
		tracks: plans.map((plan) => performTrack(plan, ctx)),
		end,
		losses: [
			...(open === null ? [] : [openLoss(open)]),
			...tempo.losses,
			...keys.losses,
			...losses,
		],
	};
}

/** Seconds from the start at a point, through the tempo map. */
export function secondsAt(p: Performance, at: Quarters): number {
	let seconds = 0;
	for (const [i, t] of p.tempos.entries()) {
		if (cmp(t.at, at) >= 0) break;
		const next = p.tempos[i + 1]?.at;
		const until = next && cmp(next, at) < 0 ? next : at;
		seconds += (toNumber(sub(until, t.at)) * 60) / t.qpm;
	}
	return seconds;
}
