/**
 * One shard of `bun test`: the packages' tests split into groups that CI
 * runs as parallel jobs, so the suite takes the time of its slowest group
 * and not of all of them (about 2.5 minutes for 7.5, measured 2026-11-30).
 * A plain `bun test` still runs everything. A release runs no shard: it
 * requires that CI's passed on its commit (scripts/ci-passed.ts).
 *
 * usage: bun scripts/test-shard.ts <n>      n from 1 to SHARDS.length
 *
 * A package in no shard fails every shard: a new package cannot go untested.
 * packages/engraver/tests/shards.test.ts holds the shards to the test files
 * and the workflows to the shards.
 */
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * The packages each shard tests. Balanced by measured time (seconds of test
 * time in a release run, 2026-11-30: barmark 133, musicxml 106, midi 81,
 * lyricsheet 67, render 48, listen 37, score 22, sync 9, cli 7, fretboard 6):
 * rebalance when one shard runs much longer than the others.
 */
export const SHARDS: readonly (readonly string[])[] = [
	["barmark"],
	["musicxml", "score"],
	["midi", "listen", "cli", "engraver"],
	["lyricsheet", "render", "sync", "fretboard"],
];

/** What is wrong with the shards for these package directories: nothing, when each is in exactly one. */
export function misplaced(packages: readonly string[]): string[] {
	const sharded = SHARDS.flat();
	return [
		...packages.filter((p) => !sharded.includes(p)).map((p) => `${p}: in no shard`),
		...sharded
			.filter((p) => sharded.indexOf(p) !== sharded.lastIndexOf(p))
			.map((p) => `${p}: in two shards`),
		...sharded.filter((p) => !packages.includes(p)).map((p) => `${p}: not a package`),
	].filter((line, i, lines) => lines.indexOf(line) === i);
}

/** The names Bun takes for test files. */
const TEST_FILES = new Bun.Glob("**/*{.test,_test,.spec,_spec}.{ts,tsx,js,jsx,mjs,cjs}");

/** Shard `n`'s test files, as paths from the repository root that `bun test` takes as files. */
export function filesOf(n: number, root: string): string[] {
	return (SHARDS[n - 1] ?? []).flatMap((pkg) =>
		[...TEST_FILES.scanSync({ cwd: `${root}/packages/${pkg}` })]
			.filter((file) => !file.split("/").includes("node_modules"))
			.map((file) => `./packages/${pkg}/${file}`)
			.sort(),
	);
}

if (import.meta.main) {
	const root = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
	const n = Number(process.argv[2]);
	if (!Number.isInteger(n) || n < 1 || n > SHARDS.length) {
		console.error(`usage: bun scripts/test-shard.ts <1 to ${SHARDS.length}>`);
		process.exit(2);
	}
	const packages = readdirSync(`${root}/packages`, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map((entry) => entry.name);
	const wrong = misplaced(packages);
	if (wrong.length > 0) {
		console.error(
			`scripts/test-shard.ts: SHARDS does not match packages/:\n  ${wrong.join("\n  ")}`,
		);
		process.exit(1);
	}
	const files = filesOf(n, root);
	console.log(
		`shard ${n} of ${SHARDS.length}: ${SHARDS[n - 1]?.join(", ")} (${files.length} files)`,
	);
	const run = Bun.spawnSync(["bun", "test", ...files], {
		cwd: root,
		stdio: ["inherit", "inherit", "inherit"],
	});
	process.exit(run.exitCode ?? 1);
}
