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
 * The most slots, words and syllables the export writes out again, in
 * measures that write a bar already written (a chart in play order, a
 * repeat holding a repeat, a replay), summed over every part and line. Each
 * becomes an event or more, so they are counted before any event is built.
 * The parser plays at most 10,000 bars (`MAX_EXPANDED_BARS`); a hundred
 * slots, words and syllables a bar again on each is beyond any real chart,
 * and a chart that writes itself once is never refused.
 */
export const MAX_WRITTEN_OUT = 1_000_000;

/** Bars written out again past the work budget (`MAX_WRITTEN_OUT`): caught by the export, which refuses. */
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
