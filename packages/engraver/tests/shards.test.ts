/**
 * `bun test` is split by package into shards that CI runs as parallel jobs
 * (scripts/test-shard.ts). Committed state only: every test file is in
 * exactly one shard, CI runs every shard, and a failed shard stops a merge.
 * A release runs no shard: it requires that CI's passed on the tagged commit
 * (scripts/ci-passed.ts, held in ci-passed.test.ts).
 */
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { filesOf, misplaced, SHARDS } from "../../../scripts/test-shard.js";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const read = (path: string) => readFileSync(`${root}${path}`, "utf8");
type Step = { if?: string; run?: string; env?: Record<string, string> };
type Job = {
	needs?: string | string[];
	if?: string;
	strategy?: { "fail-fast"?: boolean; matrix?: { shard?: number[] } };
	steps?: Step[];
};
const jobs = (file: string) =>
	(Bun.YAML.parse(read(`.github/workflows/${file}`)) as { jobs: Record<string, Job> }).jobs;
const needs = (job: Job | undefined) => [job?.needs ?? []].flat();
const numbers = SHARDS.map((_, i) => i + 1);
/** A workflow expression, written so the linter does not take it for a template. */
const expr = (inner: string) => `$\{{ ${inner} }}`;

test("every package is in exactly one shard", () => {
	const packages = readdirSync(`${root}packages`, { withFileTypes: true })
		.filter((d) => d.isDirectory())
		.map((d) => d.name);
	expect(misplaced(packages)).toEqual([]);
	expect(misplaced([...packages, "a-new-package"])).toEqual(["a-new-package: in no shard"]);
	expect(misplaced(packages.slice(1))).toEqual([`${packages[0]}: not a package`]);
});

test("the shards' files are every test file under packages/, each once", () => {
	const all = [
		...new Bun.Glob("**/*{.test,_test,.spec,_spec}.{ts,tsx,js,jsx,mjs,cjs}").scanSync({
			cwd: `${root}packages`,
		}),
	]
		.filter((f) => !f.split("/").includes("node_modules"))
		.map((f) => `./packages/${f}`)
		.sort();
	const sharded = numbers.flatMap((n) => filesOf(n, root.replace(/\/$/, ""))).sort();
	expect(sharded).toEqual(all);
	expect(all.length).toBeGreaterThan(300);
	for (const n of numbers) expect(filesOf(n, root.replace(/\/$/, "")).length).toBeGreaterThan(0);
});

test("CI runs every shard, and one failing does not stop the others", () => {
	const job = jobs("ci.yml").test;
	expect(job?.strategy?.matrix?.shard).toEqual(numbers);
	expect(job?.strategy?.["fail-fast"]).toBe(false);
	const run = job?.steps?.find((s) => s.run?.trim() === 'bun scripts/test-shard.ts "$SHARD"');
	expect(run?.env).toEqual({ SHARD: expr("matrix.shard") });
});

// main's ruleset requires `check` by name, and a skipped required check counts
// as passed: `check` must run when a shard fails, and then fail.
test("CI's check runs whatever happened and fails unless lint and every shard passed", () => {
	const check = jobs("ci.yml").check;
	expect(needs(check).sort()).toEqual(["lint", "test"]);
	expect(check?.if).toBe(expr("always()"));
	const gate = check?.steps ?? [];
	expect(gate).toHaveLength(1);
	expect(gate[0]?.env).toEqual({
		LINT: expr("needs.lint.result"),
		TESTS: expr("needs.test.result"),
	});
	expect(gate[0]?.run).toContain('[ "$LINT" = success ] && [ "$TESTS" = success ]');
	expect(gate[0]?.run).toContain("exit 1");
});

// The release took its shards from CI's result on 2026-12-01: verify waits for
// the engraver's build, whose dist it tests and an engraver tag packs.
test("a release runs no shard of its own", () => {
	const all = jobs("release.yml");
	expect(all.test).toBeUndefined();
	expect(needs(all.verify)).toEqual(["build-engraver"]);
	for (const job of Object.values(all))
		for (const step of job.steps ?? []) expect(step.run ?? "").not.toContain("test-shard");
});
