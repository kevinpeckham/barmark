import type { ChartDiagnostic, Pedal, PlayedBar, SimpleSlot, Slot } from "./types.js";

const pedalOf = (s: SimpleSlot): Pedal | undefined => (s.kind === "chord" ? s.pedal : undefined);
const membersOf = (s: Slot): SimpleSlot[] => (s.kind === "group" ? s.members : [s]);

/**
 * One slot's effect on the pedal (grammar 2.9): `+` presses or changes it,
 * `*` lifts it, and so does `--`. `onRelease` hears each `*`, with whether
 * the pedal was down.
 */
function step(slot: Slot, down: boolean, onRelease: (wasDown: boolean) => void): boolean {
	let now = down;
	for (const m of membersOf(slot)) {
		const pedal = pedalOf(m);
		if (pedal === "release") onRelease(now);
		if (pedal) now = pedal === "press";
		else if (m.kind === "silence") now = false;
	}
	return now;
}

/** A bar's row of `pedalStates`, and whether the pedal is down at its end. */
type Row = { row: boolean[]; end: boolean };

/** A bar's row from where the pedal is coming in; a tacet bar's row is all up. */
function rowOf(slots: Slot[], from: boolean, tacet: boolean): Row {
	let down = from;
	const row = slots.map((slot) => {
		down = step(slot, down, () => {});
		return down && !tacet;
	});
	return { row, end: down };
}

/**
 * Whether the pedal is down at the end of each slot of each bar, in play
 * order. The chart's end lifts it. A row depends only on the bar's slots,
 * whether it is tacet and whether the pedal is down coming in, so bars
 * that share a slots array (a `%` bar, a repeat's passes, a replay) and
 * come in alike share one row, read once: treat the rows as read-only.
 */
export function pedalStates(bars: PlayedBar[]): boolean[][] {
	// Per slots array: the row from up, from down, and tacet (from up).
	const seen = new WeakMap<Slot[], (Row | undefined)[]>();
	let down = false;
	return bars.map((bar) => {
		// A tacet bar lifts the pedal.
		if (bar.tacet) down = false;
		const key = bar.tacet ? 2 : down ? 1 : 0;
		let rows = seen.get(bar.slots);
		if (!rows) {
			rows = [];
			seen.set(bar.slots, rows);
		}
		let r = rows[key];
		if (!r) {
			r = rowOf(bar.slots, down, bar.tacet === true);
			rows[key] = r;
		}
		down = r.end;
		return r.row;
	});
}

/** What a bar's slots do to the pedal, from up and from down: where it ends, and whether a `*` finds it up. */
type Effect = { end: boolean; idle: boolean };

/** Each written bar's slots walked once from each state: a bar played again shares its walk. */
function effects(): (slots: Slot[], down: boolean) => Effect {
	const seen = new WeakMap<Slot[], [Effect, Effect]>();
	const walk = (slots: Slot[], from: boolean): Effect => {
		let idle = false;
		let down = from;
		for (const slot of slots)
			down = step(slot, down, (was) => {
				if (!was) idle = true;
			});
		return { end: down, idle };
	};
	return (slots, down) => {
		let both = seen.get(slots);
		if (!both) {
			both = [walk(slots, false), walk(slots, true)];
			seen.set(slots, both);
		}
		return both[down ? 1 : 0];
	};
}

/**
 * A warning for each `*` played with the pedal already up, once per line.
 * One pass over the bars with the pedal's state; each written bar's slots
 * are walked at most twice however often it plays.
 */
export function pedalWarnings(bars: PlayedBar[]): ChartDiagnostic[] {
	const lines = new Set<number>();
	const effect = effects();
	let down = false;
	for (const bar of bars) {
		const e = effect(bar.slots, down && !bar.tacet);
		if (e.idle) lines.add(bar.line);
		down = e.end;
	}
	return [...lines].map((line) => ({
		line,
		severity: "warning",
		message: "* lifts the pedal, and it is already up here",
		token: "*",
	}));
}
