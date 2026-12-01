/**
 * A release does not run the tests again: it requires that `ci` passed on the
 * tagged commit (scripts/ci-passed.ts). The verdict over what GitHub reports,
 * and the two workflows held to it. Committed state only.
 */
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
	type Job,
	MUST_RUN,
	NOT_REQUIRED,
	pushRun,
	type Run,
	verdict,
} from "../../../scripts/ci-passed.js";

const SHA = "59418a6de7bf27bd65dfd5127c01d72adb123bfe";
const OTHER = "8206b58ef9652c1819af24ae2fae442504c2e553";
const REPO = "kevinpeckham/barmark";

const run = (over: Partial<Run> = {}): Run => ({
	id: 46535455180,
	run_number: 903,
	event: "push",
	head_branch: "main",
	head_sha: SHA,
	status: "completed",
	conclusion: "success",
	path: ".github/workflows/ci.yml",
	html_url: `https://github.com/${REPO}/actions/runs/46535455180`,
	head_repository: { full_name: REPO },
	repository: { full_name: REPO },
	...over,
});

/** A `ci` run's jobs as GitHub names them, all passed but those given. */
const jobs = (over: Record<string, string | null> = {}): Job[] =>
	[
		"lint",
		"test (1)",
		"test (2)",
		"test (3)",
		"test (4)",
		"check",
		"workflow-lint",
		"engraver",
		"browser",
		"package (20, barmark)",
		"package (22, cli)",
		"package (24, engraver)",
		"package (20.6.0, cli)",
		"site",
		"site-versions",
	]
		.filter((name) => over[name] !== "absent")
		.map((name) => ({
			name,
			status: "completed",
			conclusion: name in over ? (over[name] as string | null) : "success",
		}));

test("the run is the one the push of this commit to main started", () => {
	expect(pushRun([run()], SHA)?.id).toBe(46535455180);
	expect(pushRun([], SHA)).toBeNull();
	expect(pushRun([run({ head_sha: OTHER })], SHA)).toBeNull();
});

test("a run of anything but a push to main in this repository is not it", () => {
	// A fork's pull request from its own `main` has this branch name.
	expect(pushRun([run({ event: "pull_request" })], SHA)).toBeNull();
	expect(pushRun([run({ event: "workflow_dispatch" })], SHA)).toBeNull();
	expect(pushRun([run({ event: "schedule" })], SHA)).toBeNull();
	expect(pushRun([run({ head_branch: "release/barmark-v1.0.0" })], SHA)).toBeNull();
	expect(pushRun([run({ head_branch: null })], SHA)).toBeNull();
	expect(pushRun([run({ path: ".github/workflows/release.yml" })], SHA)).toBeNull();
	expect(pushRun([run({ head_repository: { full_name: "someone/barmark" } })], SHA)).toBeNull();
	expect(pushRun([run({ head_repository: null })], SHA)).toBeNull();
});

test("of two runs for the commit the newer counts", () => {
	const older = run({ id: 1, run_number: 900, conclusion: "failure" });
	const newer = run({ id: 2, run_number: 905 });
	expect(pushRun([older, newer], SHA)?.id).toBe(2);
	expect(pushRun([newer, older], SHA)?.id).toBe(2);
});

test("every job passed: passed", () => {
	const v = verdict(SHA, run(), jobs());
	expect(v).toEqual({
		state: "passed",
		sha: SHA,
		run: 46535455180,
		url: `https://github.com/${REPO}/actions/runs/46535455180`,
		problems: [],
	});
});

test("the two jobs main's ruleset does not require do not count", () => {
	// site-versions is red on every release commit until the site is bumped
	// (the run for 8206b58, barmark 0.27.0's commit, 2026-11-30), so the
	// run's own conclusion is `failure` there.
	const v = verdict(
		SHA,
		run({ conclusion: "failure" }),
		jobs({ "site-versions": "failure", "workflow-lint": "failure" }),
	);
	expect(v.state).toBe("passed");
	expect([...NOT_REQUIRED].sort()).toEqual(["site-versions", "workflow-lint"]);
});

test("no run for the commit: failed, and the message says what to look at", () => {
	const v = verdict(SHA, null, null);
	expect(v.state).toBe("failed");
	expect(v.run).toBeNull();
	expect(v.problems).toHaveLength(1);
	expect(v.problems[0]).toContain("no ci run for a push of 59418a6 to main");
});

test.each(["queued", "in_progress", "waiting", "requested", "pending"])(
	"a run that is %s is pending, whatever its jobs say",
	(status) => {
		const v = verdict(SHA, run({ status, conclusion: null }), null);
		expect(v.state).toBe("pending");
		expect(v.problems).toEqual([]);
	},
);

test("a failed test shard: failed, naming the job", () => {
	const v = verdict(
		SHA,
		run({ conclusion: "failure" }),
		jobs({ "test (3)": "failure", check: "failure" }),
	);
	expect(v.state).toBe("failed");
	expect(v.problems).toEqual(["test (3): failure", "check: failure"]);
});

test.each(["cancelled", "skipped", "timed_out", "neutral", "action_required", null])(
	"a required job that ended %s is not a pass",
	(conclusion) => {
		const v = verdict(SHA, run(), jobs({ browser: conclusion }));
		expect(v.state).toBe("failed");
		expect(v.problems).toEqual([`browser: ${conclusion ?? "completed"}`]);
	},
);

test("a job this script has never heard of counts, so a new job cannot fail unseen", () => {
	const all = [...jobs(), { name: "a-new-job", status: "completed", conclusion: "failure" }];
	expect(verdict(SHA, run(), all).problems).toEqual(["a-new-job: failure"]);
});

test.each([...MUST_RUN])("a run without %s is not a pass", (name) => {
	const v = verdict(SHA, run(), jobs({ [name]: "absent" }));
	expect(v.state).toBe("failed");
	expect(v.problems).toEqual([`${name}: did not run`]);
});

test("a finished run whose jobs could not be read is not a pass", () => {
	const v = verdict(SHA, run(), null);
	expect(v.state).toBe("failed");
	expect(v.problems).toEqual(["the run's jobs could not be read"]);
	expect(verdict(SHA, run(), []).state).toBe("failed");
});

// The workflows, as committed.
const root = fileURLToPath(new URL("../../../", import.meta.url));
type Step = {
	name?: string;
	if?: string;
	run?: string;
	uses?: string;
	env?: Record<string, string>;
	with?: Record<string, unknown>;
	"continue-on-error"?: unknown;
};
type WorkflowJob = {
	name?: string;
	needs?: string | string[];
	if?: string;
	permissions?: Record<string, string>;
	steps?: Step[];
	"continue-on-error"?: unknown;
};
const workflow = (file: string) =>
	Bun.YAML.parse(readFileSync(`${root}.github/workflows/${file}`, "utf8")) as {
		on: { push?: { branches?: string[] } };
		jobs: Record<string, WorkflowJob>;
	};
const needs = (job: WorkflowJob | undefined) => [job?.needs ?? []].flat();
/** A workflow expression, written so the linter does not take it for a template. */
const expr = (inner: string) => `$\{{ ${inner} }}`;

test("ci runs on a push to main, and has the jobs the verdict names", () => {
	const ci = workflow("ci.yml");
	expect(ci.on.push?.branches).toEqual(["main"]);
	for (const name of [...MUST_RUN, ...NOT_REQUIRED]) {
		expect(Object.keys(ci.jobs)).toContain(name);
		// Its name on GitHub is its key: the verdict looks for that.
		expect(ci.jobs[name]?.name).toBeUndefined();
	}
});

test("a release's verify asks whether ci passed before it installs anything", () => {
	const verify = workflow("release.yml").jobs.verify;
	const steps = verify?.steps ?? [];
	const asked = steps.findIndex((s) => s.run?.trim() === "bun scripts/ci-passed.ts --wait 15");
	expect(asked).toBeGreaterThan(-1);
	expect(steps[asked]?.if).toBeUndefined();
	expect(steps[asked]?.["continue-on-error"]).toBeUndefined();
	expect(steps[asked]?.env).toEqual({
		GH_TOKEN: expr("github.token"),
		GH_REPO: expr("github.repository"),
	});
	const install = steps.findIndex((s) => s.run?.trim() === "bun install --frozen-lockfile");
	expect(install).toBeGreaterThan(asked);
	// Reading the run needs this and nothing more.
	expect(verify?.permissions).toEqual({ contents: "read", actions: "read" });
});

test("nothing is published unless verify passed, and no release job may fail quietly", () => {
	const all = workflow("release.yml").jobs;
	expect(all.verify?.if).toBeUndefined();
	expect(needs(all.publish)).toEqual(["verify"]);
	expect(all.publish?.if).toBeUndefined();
	for (const job of Object.values(all)) {
		expect(job["continue-on-error"]).toBeUndefined();
		for (const step of job.steps ?? []) expect(step["continue-on-error"]).toBeUndefined();
	}
});

test("the release runs the one test ci's shards cannot: the compiled engraver's", () => {
	const steps = workflow("release.yml").jobs.verify?.steps ?? [];
	const smoke = steps.find((s) => s.run?.includes("packages/engraver/tests/smoke.test.ts"));
	expect(smoke?.run?.trim()).toBe("bun test ./packages/engraver/tests/smoke.test.ts");
	expect(smoke?.if).toBeUndefined();
	// It skips without a dist, and a skip must not pass for a run.
	expect(smoke?.env).toEqual({ ENGRAVER_DIST: "required" });
});

// The release takes ci's word for the tests, so ci's Bun is downloaded fresh,
// as the release's is: never restored from a cache another run wrote.
test("every ci job the verdict counts downloads Bun fresh", () => {
	const ci = workflow("ci.yml");
	const counted = Object.entries(ci.jobs).filter(
		([name]) => !(NOT_REQUIRED as readonly string[]).includes(name),
	);
	expect(counted.length).toBeGreaterThan(5);
	for (const [name, job] of counted) {
		const bun = (job.steps ?? []).filter((s) => s.uses?.startsWith("oven-sh/setup-bun@"));
		for (const step of bun)
			expect(`${name}: no-cache ${step.with?.["no-cache"]}`).toBe(`${name}: no-cache true`);
	}
});
