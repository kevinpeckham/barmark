/** Sharps and flats as the import spells them: a file's alteration is a number of any size. */

/**
 * The most sharps or flats a name is spelled with: MusicXML's own
 * `<accidental>` values stop at a triple sharp and a triple flat. barmark
 * reads one on a chord's root or bass, so a name past that is a chord it
 * can't read; past this one the import builds no name at all.
 */
const MOST_ACCIDENTALS = 3;

/** An alteration as sharps or flats, or null past `MOST_ACCIDENTALS` (or not a number). */
export function accidentals(alter: number): string | null {
	if (!(Math.abs(alter) <= MOST_ACCIDENTALS)) return null;
	return alter > 0 ? "#".repeat(alter) : "b".repeat(-alter);
}

const NATURAL: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const BY_SOUND = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/** A pitch spelled by its letter and alteration, or, when those can't be spelled, by its sound alone (sharps). */
export function pitchName(p: { step: string; alter: number; octave: number }): {
	name: string;
	octave: number;
} {
	const mark = accidentals(p.alter);
	if (mark !== null) return { name: p.step + mark, octave: p.octave };
	const semitones = 12 * p.octave + (NATURAL[p.step] ?? 0) + p.alter;
	const octave = Math.floor(semitones / 12);
	return { name: BY_SOUND[semitones - 12 * octave] ?? "C", octave };
}

/**
 * A key respelled as the one a chart can write (`read.ts`'s `keyOf`): the
 * diatonic step that moves a name twelve fifths (-1 or 1), and the
 * respelled key's signature, its major key's fifths whatever the mode.
 */
export type Respell = { step: number; signature: number };

const LETTER_FIFTHS: Record<string, number> = { F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5 };

/** How far a name lies outside the respelled key's harmonic chromatic scale (♭2 to ♯4: 5 fifths below its signature to 6 above); 0 inside. */
function outside(p: { step: string; alter: number }, r: Respell): number {
	const at = (LETTER_FIFTHS[p.step] ?? 0) + 7 * p.alter;
	return Math.max(0, r.signature - 5 - at, at - r.signature - 6);
}

/**
 * Whether a name moved by the respelling's step (`moved`) spells its sound
 * nearer the respelled key than the name as read (`plain`). The scale is
 * twelve fifths wide, so at most one of the two is in it, and two names
 * twelve fifths apart are never equally far outside it.
 */
export const movedIsNearer = (
	plain: { step: string; alter: number },
	moved: { step: string; alter: number },
	r: Respell,
) => outside(moved, r) < outside(plain, r);

/** A sound's semitones from C0, by its name (`F#`, `Bbb`) and octave. */
export function semitonesOf(name: string, octave: number): number {
	const alter = [...name.slice(1)].reduce((a, c) => a + (c === "#" ? 1 : c === "b" ? -1 : 0), 0);
	return 12 * octave + (NATURAL[name[0] ?? "C"] ?? 0) + alter;
}
