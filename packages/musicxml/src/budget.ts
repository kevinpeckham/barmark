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
 * The most the export writes beyond what it writes once, over every part
 * and line: in measures that write a bar already written (a chart in play
 * order, a repeat holding a repeat, a replay), a bar a `%` copies, or a
 * tutti bar a part before wrote (free only in the first part to write it).
 * Each such measure counts one, one for each beat, and for each slot or
 * group member one, its chord symbol's notes, and a note for each of its
 * notes (a note set's, a voicing's, what a hold sounds again; one for a
 * slash or rest) in each value it is written in; each word, heading,
 * rehearsal mark and syllable (every one `withLyrics` builds) one and its
 * length. A lyric staff pays its syllables again (a row with no melody is
 * counted twice) and one for each segment of its rhythm, and one for each
 * value the segment is written in. A hold pays for the notes it sounds
 * again even where its bar is written once. Counted in `charge.ts`, before
 * any event is built. The examples charge at most 912, the longest fixture
 * 168, a 15-part big-band chart of 500 bars with tutti bars 63,331. At the
 * limit, an export takes about 2 s and 380 MB (MusicXML of up to 76 MB),
 * with the chart's own bars written once on top, which are free: at most
 * about 60 MB, 2 s and 300 MB more (10,000 bars of 32/2; with a chart at
 * the limit, 115 MB, 3 s and 480 MB in all). A chart of very many parts
 * takes time in proportion to its parts times its length before anything
 * is counted (each part is read first): 1,500 parts and one bar of 4,000
 * notes take about 40 s to be refused.
 */
export const MAX_WRITTEN_OUT = 250_000;

/** Bars written again or copied past the work budget (`MAX_WRITTEN_OUT`): caught by the export, which refuses. */
export class TooMuchWork extends Error {}

/**
 * What is left of the work budget; one is shared by every part and line of
 * an export. `tutti`: the source lines of the bars every part writes (a bar
 * line with no part's label, in a chart of parts), free only in the first
 * part's first line to write them (`streams` counts those that have).
 */
export type Work = { left: number; tutti?: Set<number>; streams?: number };

/** Charges `xml` to the budget, if there is one, and gives it back; past the limit, throws `TooLarge` (caught by the export). */
export function spend(budget: Budget | undefined, xml: string): string {
	if (!budget) return xml;
	budget.left -= xml.length;
	if (budget.left < 0) throw new TooLarge();
	return xml;
}
