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
 * tutti bar another stream wrote: free only in the export's first stream
 * (its first part's first line), paid by every other part and line, a
 * first part's bare line beside its named lines too. Each such measure
 * counts one, one for each beat, and for each slot or group member one,
 * its chord symbol's notes, and a note for each of its notes (a note
 * set's, a voicing's, what a hold sounds again; one for a slash or rest)
 * in each value it is written in; each word, heading, rehearsal mark and
 * syllable (every one `withLyrics` builds) one and its length. A lyric
 * staff pays its syllables again (a row with no melody is counted twice),
 * one for each token (syllable, hold or breath) of every verse it reads,
 * and one for each segment of its rhythm, and one for each value the
 * segment is written in. A hold pays for the notes it sounds again even
 * where its bar is written once. Counted in `charge.ts`, each stream before
 * its events are built; the streams before it are built and written first.
 * The examples charge at most 912, the longest fixture 168, a 15-part
 * big-band chart of 500 bars with tutti bars 63,331. At the limit, an
 * export takes about 2 s and 450 MB under Bun (380 MB under Node), writing
 * up to 76 MB. The chart's own bars written once are free and come on top,
 * growing with the chart's own length: 10,000 bare bars of 32/2 (41 KB)
 * about 60 MB, 3 s and 370 MB more; with a chart at the limit, 115 MB, 4 s
 * and 590 MB in all. Every part is extracted before anything is counted,
 * from one reading of the chart (`readChart`): 1,500 parts and one bar of
 * 4,000 notes take 0.2 to 1.5 s and 160 MB, accepted or refused (30 to
 * 40 s and up to 720 MB when each part read the text again).
 */
export const MAX_WRITTEN_OUT = 250_000;

/** Bars written again or copied past the work budget (`MAX_WRITTEN_OUT`): caught by the export, which refuses. */
export class TooMuchWork extends Error {}

/**
 * What is left of the work budget; one is shared by every part and line of
 * an export. `tutti`: the source lines of the bars every part writes (a bar
 * line with no part's label, in a chart of parts), free only in the export's
 * first stream, its first part's first line (`streams` counts the streams).
 */
export type Work = { left: number; tutti?: Set<number>; streams?: number };

/** Charges `xml` to the budget, if there is one, and gives it back; past the limit, throws `TooLarge` (caught by the export). */
export function spend(budget: Budget | undefined, xml: string): string {
	if (!budget) return xml;
	budget.left -= xml.length;
	if (budget.left < 0) throw new TooLarge();
	return xml;
}
