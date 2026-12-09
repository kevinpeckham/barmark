/**
 * The chord reading's chart, and with `readKey` the key read from its
 * chords (spec 5.4). Sync spells no symbol for a key, so the import reads
 * first and names after: the chart is built once with no key, barmark's
 * `keyFromChart` reads it, and when its home key is sure (`KEY_SURE`) that
 * key is the starting key, one at tick 0, and the chords are named and
 * built again under it, as under a key signature. Unsure, the chart is
 * built again as it was. The first build reports into a scratch report,
 * so nothing is said twice.
 */
import { conventionalKey, KEY_SURE, keyFromChart, parseChart, printKey } from "barmark";
import { built, detectionsOf, failed, PLAIN } from "./build.js";
import type { Directives } from "./directives.js";
import type { Grid } from "./grid.js";
import type { SectionAt } from "./markers.js";
import type { Note } from "./notes.js";
import { createReport, type Report } from "./report.js";
import { chordRuns } from "./segments.js";
import type { MidiImportOptions } from "./types.js";

/** What a chord chart is built from, apart from its directives. */
export type ChordSource = {
	harmony: Note[];
	grid: Grid;
	sections: SectionAt[];
	title: string | null;
	options: MidiImportOptions;
};

function build(s: ChordSource, directives: Directives, report: Report): string {
	const runs = chordRuns(s.harmony, s.grid, directives.keys, report);
	const input = detectionsOf(s.grid, runs, directives, s.sections, s.title);
	return built(input, s.grid, s.options, report);
}

/** The home key read from a chart, as `key:` writes it, when it is sure; null otherwise. */
function sureKey(chart: string): string | null {
	const read = keyFromChart(parseChart(chart));
	// Sure at KEY_SURE, a rounding short included (0.09999999999999998 is 0.1), as the CLI's `barmark key` judges it (`sure` in packages/cli/src/key.ts).
	return read.home !== null && read.homeMargin >= KEY_SURE - 1e-9
		? printKey(conventionalKey(read.home))
		: null;
}

/** Sync's chart of the chords named under the directives' keys, or under the key read from them (`readKey`). */
export function chordsBuilt(s: ChordSource, directives: Directives, report: Report): string {
	const given = directives.key !== null || directives.changes.some((c) => c.kind === "key");
	if (s.options.readKey !== true || given) return build(s, directives, report);
	const scratch = createReport();
	const first = build(s, directives, scratch);
	const key = failed(scratch) ? null : sureKey(first);
	// The read stands for the scale: a key read is not weighed against the notes as a signature is.
	const keyed: Directives =
		key === null
			? directives
			: { ...directives, key, keys: [{ tick: 0, name: key, scale: new Set() }] };
	const chart = build(s, keyed, report);
	const code = key === null ? "key-unsure" : "key-read";
	if (!failed(report)) report.add(code, "info", PLAIN[code] as string);
	return chart;
}
