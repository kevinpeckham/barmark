/** barmark key: the key read from a chart's chords, beside the key the chart declares. */
import {
	type ChartKeyRead,
	type ChartParse,
	KEY_SURE,
	type Key,
	keyFromChart,
	parseChart,
	printKey,
} from "barmark";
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

/** Whether two keys are one key, however each is spelled. */
const agree = (a: Key, b: Key) =>
	pitchClass(a.tonic) === pitchClass(b.tonic) && scale(a.mode) === scale(b.mode);

/** Clear at KEY_SURE, a rounding short of it included: 0.09999999999999998 is 0.1. */
const sure = (margin: number) => margin >= KEY_SURE - 1e-9;

/** A key the chart declares, from the played bar its `key:` line first applies to. */
type Declared = { bar: number; key: Key };

/** Every key the chart declares, in play order, each change once. */
function declaredKeys(parse: ChartParse): Declared[] {
	const found: Declared[] = [];
	for (const { index, key } of parse.bars) {
		const last = found.at(-1)?.key;
		if (key && !(last && last.tonic === key.tonic && last.mode === key.mode))
			found.push({ bar: index, key });
	}
	return found;
}

/**
 * The read against the declared keys. Every read key matching one: agrees.
 * A clear read key matching none: differs. Unsure misses alone: unsettled.
 * A mode other than major or minor declared: modal, which the read cannot
 * confirm. Nothing declared, or nothing read: unread.
 */
type Verdict = "agrees" | "differs" | "unsettled" | "modal" | "unread";

function verdictOf(read: ChartKeyRead, declared: Declared[]): Verdict {
	if (!declared.length || !read.keys.length) return "unread";
	if (declared.some((d) => !["major", "minor"].includes(scale(d.key.mode)))) return "modal";
	const misses = read.keys.filter((k) => !declared.some((d) => agree(d.key, k.key)));
	if (!misses.length) return "agrees";
	return misses.some((k) => sure(k.margin)) ? "differs" : "unsettled";
}

const AGREES: Record<Verdict, boolean | null> = {
	agrees: true,
	differs: false,
	unsettled: null,
	modal: null,
	unread: null,
};

/** `G major`, `F# minor`, `A dorian`. */
const words = (k: Key) => `${k.tonic} ${k.mode}`;

/** A key as `name` says it, and the one it could be taken for when it is not a clear read. */
const certainty = (name: string, margin: number, runnerUp: Key | null, clear: string) =>
	sure(margin) || !runnerUp ? `${name}${clear}` : `${name}, or ${words(runnerUp)} (unsure)`;

/** Plain output shows this many keys at most; JSON shows them all. */
const MAX_KEY_LINES = 12;

/** Each key with the played bar its window starts in, when there are several. */
function keyLines(read: ChartKeyRead): string[] {
	if (read.keys.length < 2) return [];
	const shown = read.keys
		.slice(0, MAX_KEY_LINES)
		.map(
			(k, i) =>
				`${i ? "about bar" : "bar"} ${k.bar}: ${certainty(words(k.key), k.margin, k.runnerUp, "")}`,
		);
	const more = read.keys.length - shown.length;
	return more > 0 ? [...shown, `… and ${more} more (use --json)`] : shown;
}

/** The chart's own keys, and what the read makes of them. */
function declaredLine(read: ChartKeyRead, declared: Declared[], verdict: Verdict): string {
	const said = declared
		.map((d, i) => `${printKey(d.key)}${i || d.bar > 1 ? ` (bar ${d.bar})` : ""}`)
		.join(", then ");
	const tail: Record<Verdict, string> = {
		agrees: ", as its chords read",
		differs: `; its chords read ${read.keys.map((k) => words(k.key)).join(", then ")}`,
		unsettled: "; its chords do not settle it",
		modal: "; this read names only major and minor keys",
		unread: "",
	};
	return `the chart says key: ${said}${tail[verdict]}`;
}

/** The plain answer, one fact a line. */
function plain(read: ChartKeyRead, declared: Declared[], verdict: Verdict): string[] {
	const { home } = read;
	const lines = home
		? [
				// With several keys, the first line names the home key (held longest) as that alone.
				certainty(
					`${read.keys.length > 1 ? "home key " : ""}${words(home)}`,
					read.homeMargin,
					read.homeRunnerUp,
					" (a clear read)",
				),
				...keyLines(read),
			]
		: ["no key: the chart has no chord symbols to read"];
	if (declared.length) lines.push(declaredLine(read, declared, verdict));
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
	const declared = declaredKeys(parse);
	const verdict = verdictOf(read, declared);
	const answer = values.json
		? [JSON.stringify({ ...read, declared, agrees: AGREES[verdict] }, null, 2)]
		: plain(read, declared, verdict);
	io.stdout(answer.map((line) => `${line}\n`).join(""));
	return parse.diagnostics.some((d) => d.severity === "error") ? 1 : 0;
}
