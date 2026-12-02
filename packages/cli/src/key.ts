/** barmark key: the key read from a chart's chords, beside the key the chart declares. */
import { type ChartKeyRead, KEY_SURE, type Key, keyFromChart, parseChart, printKey } from "barmark";
import { parseFlags } from "./args.js";
import { readCharts } from "./inputs.js";
import type { Io } from "./io.js";
import { onlyChart } from "./output.js";
import { textLine } from "./report.js";

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** A tonic's pitch class: Gb and F# are the same. */
function pitchClass(tonic: string): number {
	const sharps = tonic.split("#").length - 1;
	const flats = tonic.split("b").length - 1;
	return ((LETTERS[tonic[0] ?? "C"] ?? 0) + sharps - flats + 24) % 12;
}

/** Ionian is major and aeolian minor: the same scale under another name. */
const scale = (mode: Key["mode"]) =>
	mode === "ionian" ? "major" : mode === "aeolian" ? "minor" : mode;

/** Whether two keys are one key, however each is spelled; null when either is missing. */
function agree(a: Key | null, b: Key | null): boolean | null {
	if (!a || !b) return null;
	return pitchClass(a.tonic) === pitchClass(b.tonic) && scale(a.mode) === scale(b.mode);
}

/** `G major`, `F# minor`, `A dorian`. */
const words = (k: Key) => `${k.tonic} ${k.mode}`;

/** The plain answer, one fact a line. */
function plain(read: ChartKeyRead, declared: Key | null): string[] {
	const { home, homeRunnerUp } = read;
	if (!home) return ["no key: the chart has no chords"];
	const lines = [
		read.homeMargin >= KEY_SURE || !homeRunnerUp
			? `${words(home)} (a clear read)`
			: `${words(home)}, or ${words(homeRunnerUp)} (unsure)`,
	];
	if (read.keys.length > 1) for (const k of read.keys) lines.push(`bar ${k.bar}: ${words(k.key)}`);
	if (declared)
		lines.push(
			agree(declared, home)
				? `the chart says key: ${printKey(declared)}, as its chords read`
				: `the chart says key: ${printKey(declared)}; its chords read ${words(home)}`,
		);
	return lines;
}

export async function key(args: string[], io: Io): Promise<number> {
	const { values, positionals } = parseFlags(args, {
		json: { type: "boolean", default: false },
	});
	const { path, text } = onlyChart(await readCharts(positionals, io, { folders: false }), "key");
	const parse = parseChart(text);
	// As transpose does: the chart's problems to stderr, the answer printed all the same.
	for (const d of parse.diagnostics) io.stderr(`${textLine(path, d)}\n`);
	const read = keyFromChart(parse);
	const declared = parse.bars[0]?.key ?? null;
	if (values.json)
		io.stdout(
			`${JSON.stringify({ ...read, declared, agrees: agree(declared, read.home) }, null, 2)}\n`,
		);
	else
		io.stdout(
			plain(read, declared)
				.map((line) => `${line}\n`)
				.join(""),
		);
	return parse.diagnostics.some((d) => d.severity === "error") ? 1 : 0;
}
