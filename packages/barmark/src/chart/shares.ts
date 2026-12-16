import type { Meter } from "./types.js";

/** A slot that may be dotted: a bar line's (grammar 2.2) or a lyric row's, which never is. */
type Member = { kind: string; dotted?: true };

/**
 * How a group divides its slot (grammar 2.2), as fractions summing to 1:
 * equally, or 3:1 (1:3) when one member of a pair is dotted.
 */
export function memberShares(members: Member[]): number[] {
	const dotted = members.findIndex((m) => m.dotted);
	if (members.length === 2 && dotted >= 0) return dotted === 0 ? [0.75, 0.25] : [0.25, 0.75];
	return members.map(() => 1 / members.length);
}

/** A simple slot with its onset from the bar's start and its length, both in whole notes. */
export type Timed<T> = { slot: T; at: number; length: number };

/** A bar's simple slots in order, each with its share of its slot: what timing them needs that no meter changes. */
export type Shared<T> = { slots: number; members: { slot: T; share: number }[] };

/** A bar's simple slots and their shares (`Shared`), read once for every meter the bar plays in. */
export function sharesOf<T extends Member>(
	slots: (T | { kind: "group"; members: T[] })[],
): Shared<T> {
	const members: Shared<T>["members"] = [];
	for (const s of slots) {
		const each: T[] = "members" in s ? s.members : [s];
		const shares = memberShares(each);
		each.forEach((slot, i) => {
			members.push({ slot, share: shares[i] ?? 0 });
		});
	}
	return { slots: slots.length, members };
}

/** The length of one slot of a bar in a meter, in whole notes, before a group divides it. */
const slotLength = (shared: Shared<unknown>, meter: Meter) => meter.n / meter.d / shared.slots;

/** `slotTimes` of a bar whose shares are read (`sharesOf`). */
function timesIn<T>(shared: Shared<T>, meter: Meter): Timed<T>[] {
	const each = slotLength(shared, meter);
	let at = 0;
	return shared.members.map(({ slot, share }) => {
		const length = each * share;
		const timed = { slot, at, length };
		at += length;
		return timed;
	});
}

/** The onsets of the simple slots that pass `test`, as `slotTimes` times them, with nothing else made. */
export function onsetsIn<T>(shared: Shared<T>, meter: Meter, test: (slot: T) => boolean): number[] {
	const each = slotLength(shared, meter);
	const out: number[] = [];
	let at = 0;
	for (const { slot, share } of shared.members) {
		if (test(slot)) out.push(at);
		at += each * share;
	}
	return out;
}

/**
 * Each simple slot of a bar in order, with its onset and length in whole
 * notes: the bar split evenly among its slots (grammar 2.1), and a group's
 * slot among its members (2.2). A lyric row's slots are timed as a bar
 * line's (7.7).
 */
export function slotTimes<T extends Member>(
	slots: (T | { kind: "group"; members: T[] })[],
	meter: Meter,
): Timed<T>[] {
	return timesIn(sharesOf(slots), meter);
}

/** `make` remembered by its argument, compared by identity: made once for each. */
export function remembered<K extends object, T>(make: (key: K) => T): (key: K) => T {
	const seen = new WeakMap<K, T>();
	return (key) => {
		let made = seen.get(key);
		if (made === undefined) {
			made = make(key);
			seen.set(key, made);
		}
		return made;
	};
}

/**
 * `make` remembered by its written data (compared by identity) and the
 * meter it plays in: a bar played again shares what its first play made,
 * so a chart's cost is its written size plus its plays, never their
 * product. Callers never mutate what it returns.
 */
export function perWritten<K extends object, T>(
	make: (written: K, meter: Meter) => T,
): (written: K, meter: Meter) => T {
	const seen = new WeakMap<K, Map<string, T>>();
	return (written, meter) => {
		let byMeter = seen.get(written);
		if (!byMeter) {
			byMeter = new Map();
			seen.set(written, byMeter);
		}
		const key = `${meter.n}/${meter.d}`;
		if (!byMeter.has(key)) byMeter.set(key, make(written, meter));
		return byMeter.get(key) as T;
	};
}
