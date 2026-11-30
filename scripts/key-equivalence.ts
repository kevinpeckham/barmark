/**
 * The equivalence of `keyFromChords` with Stem Shovel's rule: runs the
 * app's own `keyFromChords` beside the package.
 *
 *   bun scripts/key-equivalence.ts <stem-shovel commit>
 *
 * It runs on the VM only, never in CI. The commit must be at or after
 * `dab2b7eb` (the app's rule). stem-shovel is only read: read-only git
 * commands (`rev-parse`, `merge-base`, `show`). The app's files
 * (`keyFromChords.ts`, `keyWindows.ts`, `chordminiRuns.ts`, the constants
 * in `chordsKey.ts`) are written to
 * `~/.cache/barmark/stem-shovel-key-<sha8>/` with only the `#lib` import
 * path rewritten, and imported from there.
 *
 * - **The cases** (`packages/barmark/tests/chart/key-cases.ts`): the app's
 *   answers are written to
 *   `packages/barmark/tests/fixtures/key-equivalence.json`, with the commit;
 *   `tests/chart/key-equivalence.test.ts` checks the package against them
 *   in CI.
 * - **stem-bench's real runs** (Study 53's 129 items, in
 *   `~/projects/stem-bench/results/study53-chords/`, when that checkout is
 *   there): compared here and counted; never written, never copied.
 *
 * Exits 1 on any difference. A key is compared by pitch class and mode: the
 * app names a key from one table (`A♭ minor`), barmark with the fewest
 * accidentals (`G#m`).
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { noteSemitone } from "../packages/barmark/src/chords/intervals.js";
import { type KeyRead, keyFromChords, keyFromText } from "../packages/barmark/src/index.js";
import { inputOf, KEY_CASES, type KeyCase } from "../packages/barmark/tests/chart/key-cases.js";
import { appFiles, fail, givenCommit } from "./stem-shovel.js";

const BENCH_RUNS = join(homedir(), "projects", "stem-bench", "results", "study53-chords");
const OUT = fileURLToPath(
	new URL("../packages/barmark/tests/fixtures/key-equivalence.json", import.meta.url),
);

type AppRead = { keys: { start: number; value: string }[]; margin: number };

const commit = givenCommit(
	"bun scripts/key-equivalence.ts <stem-shovel commit>",
	"dab2b7eb",
	"the app's rule",
);
const dir = appFiles(
	commit,
	"stem-shovel-key",
	[
		"src/lib/utils/keyFromChords.ts",
		"src/lib/utils/keyWindows.ts",
		"src/lib/utils/chordminiRuns.ts",
		"src/lib/constants/chordsKey.ts",
	],
	(text) => text.replaceAll("#lib/constants/chordsKey.js", "./chordsKey.js"),
);
const app = (await import(join(dir, "keyFromChords.ts"))) as {
	keyFromChords: (read: KeyCase & { version: string }) => AppRead;
};

/** A key as a pitch class and a mode, whichever way it is spelled. */
function pitchMode(name: string): string {
	const key = keyFromText(name) ?? fail(`not a key: ${name}`);
	return `${noteSemitone(key.tonic)} ${key.mode}`;
}

/** The differences between the package and the app on a case, each a sentence. */
function differences(c: KeyCase, theirs: AppRead): string[] {
	const { spans, options } = inputOf(c);
	const ours: KeyRead = keyFromChords(spans, options);
	const out: string[] = [];
	const mine = ours.keys.map((k) => `${k.start} ${noteSemitone(k.key.tonic)} ${k.key.mode}`);
	const their = theirs.keys.map((k) => `${k.start} ${pitchMode(k.value)}`);
	if (mine.join("; ") !== their.join("; "))
		out.push(`keys: barmark [${mine.join("; ")}], app [${their.join("; ")}]`);
	if (ours.margin !== theirs.margin)
		out.push(`margin: barmark ${ours.margin}, app ${theirs.margin}`);
	return out;
}

let failed = 0;
const cases = KEY_CASES.map((c) => {
	const theirs = app.keyFromChords({ version: "equivalence", ...c });
	const found = differences(c, theirs);
	if (found.length) {
		failed++;
		console.error(`✗ ${c.name}: ${found.join("; ")}`);
	}
	return { name: c.name, app: theirs };
});
console.log(`cases: ${KEY_CASES.length - failed} of ${KEY_CASES.length} identical`);

if (existsSync(BENCH_RUNS)) {
	const files = readdirSync(BENCH_RUNS).filter((f) => f.endsWith(".json"));
	let same = 0;
	for (const file of files) {
		const item = JSON.parse(readFileSync(join(BENCH_RUNS, file), "utf8")) as KeyCase & {
			id: string;
		};
		const c: KeyCase = {
			name: item.id,
			frameSec: item.frameSec,
			frames: item.frames,
			runs: item.runs,
		};
		const found = differences(c, app.keyFromChords({ version: "equivalence", ...c }));
		if (found.length) {
			failed++;
			console.error(`✗ ${item.id}: ${found.join("; ")}`);
		} else same++;
	}
	console.log(`stem-bench Study 53's real runs: ${same} of ${files.length} identical`);
} else console.log(`stem-bench's runs not found at ${BENCH_RUNS}: the real runs were not compared`);

if (failed) {
	console.error(`${failed} differ: the golden is not written`);
	process.exit(1);
}
writeFileSync(OUT, `${JSON.stringify({ app: { commit }, cases }, null, "\t")}\n`);
console.log(`wrote ${OUT} (stem-shovel ${commit.slice(0, 8)})`);
