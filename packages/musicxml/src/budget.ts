/**
 * The export's running budget (`MusicXmlOptions.maxLength`): each measure is
 * charged as it is written, and the export stops at the first one past the
 * limit, so a short chart whose repeats would write gigabytes never builds
 * more than the limit. An estimate made beforehand chases the writer; this
 * bounds the writer itself.
 */
export class TooLarge extends Error {}

export type Budget = { left: number };

/**
 * The most the export writes again, over every part and line: in measures
 * that write a bar already written (a chart in play order, a repeat holding
 * a repeat, a replay) or a bar a `%` copies. Each such measure counts one,
 * one for each beat, and for each slot or group member one, its chord
 * symbol's notes, and a note for each of its notes (a note set's, a
 * voicing's, what a hold sounds again; one for a slash or rest) in each
 * value it is written in; each word, heading, rehearsal mark and syllable
 * sung on a note one and its length; a lyric staff every syllable so, and
 * one more for each onset its rows give the bar. Text lines are written
 * once. A hold pays for the notes it sounds again even where
 * its bar is written once. Counted in `charge.ts`, before any event is
 * built. The first writing of a bar's own slots is free, so a chart that
 * writes itself once, holding no large note set over, is never refused.
 * The examples charge at most 912, the longest fixture 168, and a
 * 1,000-bar chart of two parts with `%` in half its bars 15,250; at the
 * limit, what this counts takes up to about 3 s and 330 MB to export
 * (MusicXML of 15 to 66 MB).
 */
export const MAX_WRITTEN_OUT = 250_000;

/** Bars written again or copied past the work budget (`MAX_WRITTEN_OUT`): caught by the export, which refuses. */
export class TooMuchWork extends Error {}

/** What is left of the work budget; one is shared by every part and line of an export. */
export type Work = { left: number };

/** Charges `xml` to the budget, if there is one, and gives it back; past the limit, throws `TooLarge` (caught by the export). */
export function spend(budget: Budget | undefined, xml: string): string {
	if (!budget) return xml;
	budget.left -= xml.length;
	if (budget.left < 0) throw new TooLarge();
	return xml;
}
