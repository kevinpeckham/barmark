/**
 * The key read from the chords (`readKey`, spec §6.5): barmark's
 * `keyFromChords` over the runs as given, in the recording's seconds, its
 * home key written only when it is sure.
 */
import {
	type ChordSpan,
	conventionalKey,
	KEY_SURE,
	type Key,
	type KeyChord,
	keyFromChords,
	parseChord,
	parseHarte,
	printKey,
} from "barmark";
import type { BarChange } from "./input.js";
import type { Report } from "./report.js";
import { givenRuns } from "./runs.js";
import { MAX_SYMBOL_LENGTH } from "./spell.js";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** A run's chord, as `keyFromLabels` reads a label (a symbol through `parseChord`); null for N, X, N.C., ? and what is not read. */
function chordOf(text: string, kind: "label" | "symbol"): KeyChord | null {
	try {
		if (kind === "symbol") {
			const read = parseChord(text);
			return read.ok ? read.value : null;
		}
		const read = parseHarte(text);
		return read && typeof read === "object" ? read : null;
	} catch {
		return null;
	}
}

/** The recording's length when it is a positive number of seconds. */
function durationOf(recording: unknown): number | undefined {
	const s = isRecord(recording) ? recording.duration : undefined;
	return typeof s === "number" && Number.isFinite(s) && s > 0 ? s : undefined;
}

const margin = (m: number) => m.toFixed(2);

/**
 * Sure at `KEY_SURE`, a rounding short of it included (0.09999999999999998
 * is 0.1), as the CLI's `barmark key` judges it (`sure` in
 * packages/cli/src/key.ts), so the same music is sure at any tempo.
 */
const sure = (m: number) => m >= KEY_SURE - 1e-9;

/** The home key read from the runs when it is sure (`key-read`); otherwise null (`key-unsure`). */
function readHome(chords: unknown, recording: unknown, report: Report): Key | null {
	const cache = new Map<string, KeyChord | null>();
	const spans: ChordSpan[] = [];
	for (const run of givenRuns(chords)) {
		// The builder writes such a run `?` and `keyFromLabels` skips it: so does the read, before any work.
		if (run.text.length > MAX_SYMBOL_LENGTH) continue;
		const id = `${run.kind}\u0000${run.text}`;
		if (!cache.has(id)) cache.set(id, chordOf(run.text, run.kind));
		const chord = cache.get(id);
		if (chord) spans.push({ chord, start: run.start, end: run.end });
	}
	const duration = durationOf(recording);
	const read = keyFromChords(spans, duration === undefined ? {} : { duration });
	const where = { path: "chords.runs" };
	if (read.home === null) {
		report.info("key-unsure", "No key could be read from the chords; none written", where);
		return null;
	}
	const home = conventionalKey(read.home);
	if (!sure(read.homeMargin)) {
		const runnerUp = read.homeRunnerUp ? conventionalKey(read.homeRunnerUp) : null;
		const rival = runnerUp ? `, but ${printKey(runnerUp)} fits nearly as well` : "";
		report.info(
			"key-unsure",
			`The chords may be in ${printKey(home)}${rival} (margin ${margin(read.homeMargin)}); no key written`,
			where,
		);
		return null;
	}
	report.info(
		"key-read",
		`The key ${printKey(home)} was read from the chords (margin ${margin(read.homeMargin)})`,
		where,
	);
	return home;
}

/**
 * The starting key: the one the caller gave, or with `readKey`, when there
 * is none and the caller gave no key change, the home key read from the
 * chords when it is sure.
 */
export function startingKey(
	given: Key | null,
	changes: Map<number, BarChange>,
	d: Record<string, unknown>,
	readKey: boolean,
	report: Report,
): Key | null {
	if (!readKey || given !== null) return given;
	for (const c of changes.values()) if (c.key) return given;
	return readHome(d.chords, d.recording, report);
}
