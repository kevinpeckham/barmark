/**
 * What survives a chart's round trip through Dorico, on the VM only (like
 * scripts/dorico-midi.ts, never in CI): it needs mac-bench beside this repo
 * (`~/projects/mac-bench`, or `MAC_BENCH_DIR`) and its `MAC_BENCH_TOKEN`,
 * which its own `bin/mac-bench` loads through varlock.
 *
 * Each chart (the examples, Amazing Grace's lead sheet and the small charts
 * in dorico-roundtrip-charts.ts) is exported with `exportMusicXml` into a
 * temporary folder; `mac-bench dorico --export musicxml` has Dorico open
 * each file and export MusicXML again; `importMusicXml` reads Dorico's file
 * back into a chart, and the chart is compared with the one written:
 * played bars, chords by meaning, lines, parts, sections, key, meter,
 * tempo, repeats and jumps, lyrics and text (dorico-roundtrip-compare.ts).
 * A difference our own round trip shows without Dorico is marked as ours.
 * The report is printed; with `--keep` the files (ours, Dorico's and the
 * charts that came back) are kept and the report written beside them as
 * `report.json`.
 *
 * Differences don't fail it: it is advice for a person. It fails only when
 * a job does. A job that fails at the Export dialog (its known timing
 * failure) is tried again, up to three tries; one Dorico didn't open is not.
 *
 *   bun scripts/dorico-roundtrip.ts [--keep] [name…]
 */
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { exportMusicXml, importMusicXml } from "../packages/musicxml/src/index.js";
import { ROUNDTRIP_CHARTS } from "./dorico-roundtrip-charts.js";
import { type ChartReport, compareCharts, formatReport } from "./dorico-roundtrip-compare.js";
import { chosenCharts, exampleCharts, inRunDir } from "./dorico-run.js";
import { runMacBench } from "./mac-bench.js";
import { writeFresh } from "./out-dir.js";
import { distinctNames } from "./score-dorico-page.js";

const TRIES = 3;
/**
 * Files per mac-bench call: each takes 20 to 40 seconds, and a call that
 * runs past the CLI's request timeout (about five minutes) is abandoned by
 * the VM while the helper works on (FINDINGS 2026-12-08).
 */
const BATCH = 4;
/**
 * A failure trying again won't help: a file Dorico never opened (something
 * is in front of it on the Mac), or one with no answer at all (the helper
 * wasn't reached; the batches after it are not sent).
 */
const BLOCKED = /didn't open the file|: no answer$|: not run$/;

/** Each chart's `.musicxml` in `dir`, by name; a chart that exports nothing stops the run. */
function exportAll(dir: string, list: [string, string][]): Map<string, string> {
	const files = new Map<string, string>();
	for (const [name, text] of list) {
		const r = exportMusicXml(text, { title: name });
		if (!r.ok) throw new Error(`${name}: ${r.diagnostics.map((d) => d.message).join("; ")}`);
		const path = join(dir, `${name}.musicxml`);
		writeFresh(path, r.xml);
		files.set(name, path);
	}
	return files;
}

const doricoFile = (out: string, name: string) => join(out, `${name}.dorico.musicxml`);

/**
 * One mac-bench export call on `names`; the ones that failed, each with
 * its FAIL line (a FAIL counts even when a file of that name exists), or
 * "no answer" when the call wrote neither.
 */
function exportCall(names: string[], files: Map<string, string>, out: string): [string, string][] {
	const paths = names.map((n) => files.get(n) ?? "");
	const { lines } = runMacBench(["dorico", "--export", "musicxml", ...paths], out);
	const failLine = (n: string) => lines.find((l) => l.startsWith(`FAIL ${n}.musicxml`));
	return names.flatMap((n): [string, string][] => {
		const fail = failLine(n);
		if (fail) return [[n, fail]];
		return existsSync(doricoFile(out, n)) ? [] : [[n, `${n}: no answer`]];
	});
}

/** The export job on `names`, BATCH files a call, none sent after a call that got no answer; the ones that failed or were not run. */
function exportJob(names: string[], files: Map<string, string>, out: string): Map<string, string> {
	const failed: [string, string][] = [];
	for (let i = 0; i < names.length; i += BATCH) {
		failed.push(...exportCall(names.slice(i, i + BATCH), files, out));
		if (failed.some(([, l]) => l.endsWith(": no answer"))) {
			failed.push(...names.slice(i + BATCH).map((n): [string, string] => [n, `${n}: not run`]));
			break;
		}
	}
	return new Map(failed);
}

/** The export job on every file, again (up to TRIES in all) on the ones the dialog's timing failed; the jobs that failed. */
function doricoWithRetry(files: Map<string, string>, out: string): Map<string, string> {
	let failed = exportJob([...files.keys()], files, out);
	for (let tryNo = 2; tryNo <= TRIES && failed.size; tryNo++) {
		if ([...failed.values()].some((l) => BLOCKED.test(l))) {
			console.error("\nDorico didn't open a file, or the helper didn't answer: not trying again.");
			break;
		}
		console.log(`\ntry ${tryNo} of ${TRIES}: ${[...failed.keys()].join(", ")}`);
		failed = exportJob([...failed.keys()], files, out);
	}
	return failed;
}

/** One chart that came back, compared and printed; the direct round trip (without Dorico) as the baseline. */
function compareOne(name: string, text: string, ours: string, out: string, keep: boolean) {
	const returned = importMusicXml(readFileSync(doricoFile(out, name), "utf8"));
	if (keep) writeFresh(join(out, `${name}.back.chart.md`), returned.text);
	const report = compareCharts(name, text, returned);
	const direct = compareCharts(name, text, importMusicXml(readFileSync(ours, "utf8")), {
		dorico: false,
	});
	console.log(`\n${formatReport(report, direct)}`);
	return report;
}

/** The charts through Dorico and the comparison, in `dir`; the exit code. */
function check(dir: string, list: [string, string][], keep: boolean): number {
	const out = join(dir, "dorico");
	mkdirSync(out);
	const files = exportAll(dir, list);
	const failed = doricoWithRetry(files, out);
	const reports: ChartReport[] = list
		.filter(([name]) => !failed.has(name))
		.map(([name, text]) => compareOne(name, text, files.get(name) ?? "", out, keep));
	if (keep) writeFresh(join(dir, "report.json"), `${JSON.stringify(reports, null, 2)}\n`);
	if (failed.size) console.error(`\njobs that failed:\n${[...failed.values()].join("\n")}`);
	return failed.size ? 1 : 0;
}

const list = chosenCharts(distinctNames([...exampleCharts(), ...ROUNDTRIP_CHARTS]));
process.exit(inRunDir("barmark-dorico-roundtrip-", (dir, keep) => check(dir, list, keep)));
