/**
 * The chords the body writes, as `defineLines` needs them (diagrams:
 * "guitar"), kept as they arrive: one entry per name written, its distinct
 * voicings, and the bars its losses would be reported at. A chord written
 * again in a bar number already kept costs nothing more, so a section
 * replayed many times does not keep a record per slot per replay.
 */
import type { ChordRecord, PlayedBar } from "barmark";
import { spelled } from "./spell.js";
import type { Use } from "./types.js";

/**
 * Bars as `Losses` reports them: for each written number, the lowest played
 * bar. Adding every use's bar to a loss, or only these, reports the same.
 */
type Bars = Map<number, PlayedBar>;

function keep(bars: Bars, bar: PlayedBar): void {
	const seen = bars.get(bar.written);
	if (!seen || bar.index < seen.index) bars.set(bar.written, bar);
}

/** What the body writes for one name: its chord, its voicings and the bars to report losses at. */
export type Entry = {
	name: string;
	chord: ChordRecord;
	/** Each distinct voicing written, by its canonical text (null: none). */
	voicings: Map<string | null, ChordRecord | null>;
	/** The bars of the uses with a voicing, and (for a gap) all of them. */
	voiced: Bars;
	bars: Bars;
};

/** The uses grouped by the name written, in the order each name is first written. */
export class ChordUses {
	private readonly entries = new Map<string, Entry>();

	add(u: Use): void {
		const name = spelled(u.chord);
		let e = this.entries.get(name);
		if (!e) {
			e = { name, chord: u.chord, voicings: new Map(), voiced: new Map(), bars: new Map() };
			this.entries.set(name, e);
		}
		e.voicings.set(u.voicing?.canonical ?? null, u.voicing);
		keep(e.bars, u.bar);
		if (u.voicing) keep(e.voiced, u.bar);
	}

	list(): Entry[] {
		return [...this.entries.values()];
	}

	/** How many bar records are kept, over every name: what memory grows with. */
	get kept(): number {
		let n = 0;
		for (const e of this.entries.values()) n += e.bars.size + e.voiced.size;
		return n;
	}
}
