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
