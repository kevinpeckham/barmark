/** The tempo map (spec 3.7): steady tempos in the `time:` meter's beat, rit. and accel. ramps, fermatas. */
import { beatsOf, type Meter } from "barmark";
import { add, type BarAt, barQuarters, cmp, mul, q, sub, toNumber, ZERO } from "./quarters.js";
import type { MidiLoss, Performance, Quarters } from "./types.js";

/** A played bar at its onset; `fermata` when a `...` follows it. */
export type TimedBar = BarAt & { fermata?: true };
type Tempo = Performance["tempos"][number];

/** One beat of a meter in quarters: a dotted quarter in 6/8, 9/8 and 12/8. */
const beatQuarters = (meter: Meter) => mul(barQuarters(meter), q(1, beatsOf(meter)));
const qpmOf = (bpm: number, meter: Meter) => bpm * toNumber(beatQuarters(meter));

/** Consecutive bars carrying the same rit. or accel. (one object, from barmark's parse) form a run; a steady bar is a run alone. */
function runsOf(bars: TimedBar[]): TimedBar[][] {
	const runs: TimedBar[][] = [];
	for (const timed of bars) {
		const run = runs.at(-1);
		const change = timed.bar.tempoChange;
		if (run && change && run[0]?.bar.tempoChange === change) run.push(timed);
		else runs.push([timed]);
	}
	return runs;
}

/**
 * The meter whose beat `tempo:` counts in a bar: the `time:` in force,
 * also in a bar of a one-bar meter, so a short or odd bar never changes
 * speed (grammar 2.4).
 */
const tempoMeter = (bar: TimedBar["bar"]): Meter => bar.time ?? bar.meter;

/** How many beats `tempo:` counts in a bar: a [3/4] bar in 6/8 has two, a [2/8] bar one. */
function beatCount(bar: TimedBar["bar"]): number {
	const beat = beatQuarters(tempoMeter(bar));
	const beats = mul(barQuarters(bar.meter), q(beat.d, beat.n));
	return Math.ceil(beats.n / beats.d);
}

/** The most tempo points a bar under a rit. or accel. adds to the map, a beat each: what the export's budget charges. */
export const tempoPointsIn = ({ bar }: TimedBar): number => beatCount(bar);

/** The beats `tempo:` counts in a bar, each at its onset. */
function beatsIn({ bar, at }: TimedBar): { at: Quarters; meter: Meter }[] {
	const meter = tempoMeter(bar);
	const beat = beatQuarters(meter);
	return Array.from({ length: beatCount(bar) }, (_, i) => ({
		at: add(at, mul(beat, q(i))),
		meter,
	}));
}

/**
 * A run's tempo points: a steady bar's at its downbeat; a ramp's a beat
 * over its first n − 1 bars, linear in beats a minute from the steady
 * tempo, then the target at the last bar's downbeat, held (spec 3.7).
 * With no target, rit. ends at 80% and accel. at 120%.
 */
function runTempos(run: TimedBar[], assumed: number): Tempo[] {
	const first = run[0] as TimedBar;
	const last = run.at(-1) as TimedBar;
	const change = first.bar.tempoChange;
	if (!change)
		return [{ at: first.at, qpm: qpmOf(first.bar.tempo ?? assumed, tempoMeter(first.bar)) }];
	const from = change.from ?? assumed;
	const to = change.to ?? from * (change.kind === "rit" ? 0.8 : 1.2);
	const beats = run.slice(0, -1).flatMap(beatsIn);
	const ramp = beats.map(({ at, meter }, k) => ({
		at,
		qpm: qpmOf(from + ((to - from) * (k + 1)) / (beats.length + 1), meter),
	}));
	return [...ramp, { at: last.at, qpm: qpmOf(to, tempoMeter(last.bar)) }];
}

/** Where a fermata's held beat falls in its bar: the bar's last beat, never before the bar's start. */
function heldBeat({ bar, at }: TimedBar): Quarters {
	const end = add(at, barQuarters(bar.meter));
	const last = sub(end, beatQuarters(tempoMeter(bar)));
	return cmp(last, at) < 0 ? at : last;
}

/**
 * A fermata's last beat (the beat `tempo:` counts, never before the
 * bar's start) at a third of the tempo in force there; the bar
 * after it has its own point, so the tempo returns there (spec 3.7).
 * The points and the fermatas are both in time order, so one pass merges
 * them: a held beat replaces a point at its own time, else goes before the
 * first point after it.
 */
function withFermatas(tempos: Tempo[], bars: TimedBar[], assumed: number): Tempo[] {
	const out: Tempo[] = [];
	let i = 0;
	let qpm = tempos[0]?.qpm ?? assumed;
	/** The point at `k`, when it is at `beat` (0) or before it (-1); undefined past the end. */
	const order = (k: number, beat: Quarters) => {
		const t = tempos[k];
		return t && cmp(t.at, beat);
	};
	/** The tempo in force at `beat`: the last point at or before it. */
	const force = (beat: Quarters) => {
		let found = qpm;
		for (let j = i; order(j, beat) === 0; j++) found = (tempos[j] as Tempo).qpm;
		return found;
	};
	for (const timed of bars) {
		if (!timed.fermata) continue;
		const beat = heldBeat(timed);
		for (; order(i, beat) === -1; i++) {
			qpm = (tempos[i] as Tempo).qpm;
			out.push(tempos[i] as Tempo);
		}
		out.push({ at: beat, qpm: force(beat) / 3 });
		// The point it replaces still sets the tempo in force for the next fermata.
		if (order(i, beat) === 0) qpm = (tempos[i++] as Tempo).qpm;
	}
	for (; i < tempos.length; i++) out.push(tempos[i] as Tempo);
	return out;
}

/** The chart's tempo map: a point wherever the qpm differs from the one before; the first at 0. */
export function tempoMap(
	bars: TimedBar[],
	options: { tempo?: number },
): { tempos: Performance["tempos"]; losses: MidiLoss[] } {
	const assumed = options.tempo ?? 120;
	const points = withFermatas(
		runsOf(bars).flatMap((run) => runTempos(run, assumed)),
		bars,
		assumed,
	);
	const steady = points.filter((t, i) => i === 0 || t.qpm !== points[i - 1]?.qpm);
	const tempos = steady.length > 0 ? steady : [{ at: ZERO, qpm: assumed }];
	const unknown = bars.find(({ bar }) => bar.tempo === null);
	const losses: MidiLoss[] = unknown
		? [
				{
					code: "tempo-assumed",
					message: `the chart has no tempo here; it plays at ${assumed} beats a minute`,
					bar: unknown.bar.index,
					written: unknown.bar.written,
				},
			]
		: [];
	return { tempos, losses };
}
