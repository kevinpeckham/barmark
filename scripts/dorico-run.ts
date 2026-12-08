/**
 * What the VM-only Dorico scripts (dorico-midi.ts, dorico-roundtrip.ts,
 * score-dorico.ts) share: the charts they check, the ones a command line
 * names, and a temporary folder kept only with `--keep`.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AMAZING_GRACE } from "../packages/render/tests/fixtures.js";

const ROOT = new URL("../", import.meta.url);

/** Every chart in `examples/`, by file name, and Amazing Grace's lead sheet. */
export const exampleCharts = (): [string, string][] => [
	...readdirSync(new URL("examples/", ROOT))
		.filter((f) => f.endsWith(".chart.md"))
		.sort()
		.map((f): [string, string] => [
			f.replace(".chart.md", ""),
			readFileSync(new URL(`examples/${f}`, ROOT), "utf8"),
		]),
	// Not "amazing-grace": that is an example's name, and its files would be replaced.
	["amazing-grace-lead-sheet", AMAZING_GRACE],
];

/** The charts of `list` the command line names, or all. */
export function chosenCharts(list: [string, string][]): [string, string][] {
	const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));
	const picked = list.filter(([name]) => only.length === 0 || only.includes(name));
	if (picked.length === 0) throw new Error(`no chart named ${only.join(", ")}`);
	return picked;
}

/** `run` in a new private folder named `prefix…`, removed after unless `--keep`; its exit code. */
export function inRunDir(prefix: string, run: (dir: string, keep: boolean) => number): number {
	const keep = process.argv.includes("--keep");
	const dir = mkdtempSync(join(tmpdir(), prefix));
	try {
		return run(dir, keep);
	} finally {
		if (keep) console.log(`\nfiles and report.json kept in ${dir}`);
		else rmSync(dir, { recursive: true, force: true });
	}
}
