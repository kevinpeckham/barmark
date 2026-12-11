/**
 * The chords the body writes, as `defineLines` needs them (diagrams:
 * "guitar"), kept as they arrive: one entry per name written, its distinct
 * voicings, and the played bars a loss of it could name. A name that is
 * not a gap and is never written with a voicing keeps no bar at all, so a
 * section replayed many times, or a bar copied by `%` many times, does not
 * keep a record per chord written.
 */
import type { ChordRecord, PlayedBar } from "barmark";
import { isGap, spelled } from "./spell.js";
import type { Use } from "./types.js";

/** What the body writes for one name: its chord, its voicings and the bars to report losses at. */
export type Entry = {
	name: string;
	chord: ChordRecord;
	/** Each distinct voicing written, by its canonical text (null: none). */
	voicings: Map<string | null, ChordRecord | null>;
	/** The played bars (`PlayedBar.index`) of the uses with a voicing, a `voicing` loss names them; null until one. */
	voiced: Set<number> | null;
	/** For a gap only (a `chord-names` loss names them): the played bars of all its uses. */
	bars: Set<number> | null;
};

/** The uses grouped by the name written, in the order each name is first written. */
export class ChordUses {
	private readonly entries = new Map<string, Entry>();
	/** Each played bar a loss may name, by its index: one record per bar, not per use. */
	private readonly played = new Map<number, PlayedBar>();

	add(u: Use): void {
		const e = this.entryOf(u.chord);
		e.voicings.set(u.voicing?.canonical ?? null, u.voicing);
		if (!e.bars && !u.voicing) return;
		const at = u.bar.index;
		if (!this.played.has(at)) this.played.set(at, u.bar);
		e.bars?.add(at);
		if (u.voicing) {
			e.voiced ??= new Set();
			e.voiced.add(at);
		}
	}

	/** The name's entry, made at its first use. */
	private entryOf(chord: ChordRecord): Entry {
		const name = spelled(chord);
		const found = this.entries.get(name);
		if (found) return found;
		const bars = isGap(chord) ? new Set<number>() : null;
		const e: Entry = { name, chord, voicings: new Map(), voiced: null, bars };
		this.entries.set(name, e);
		return e;
	}

	list(): Entry[] {
		return [...this.entries.values()];
	}

	/** The played bars at these indices, as `add` was given them. */
	*bars(indices: Iterable<number>): Generator<PlayedBar> {
		for (const at of indices) {
			const bar = this.played.get(at);
			if (bar) yield bar;
		}
	}

	/** How many bar records the names keep: what memory grows with. */
	get kept(): number {
		let n = 0;
		for (const e of this.entries.values()) n += (e.bars?.size ?? 0) + (e.voiced?.size ?? 0);
		return n;
	}
}
