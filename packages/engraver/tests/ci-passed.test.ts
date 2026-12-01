/**
 * A release does not run the tests again: it requires that `ci` passed on the
 * tagged commit (scripts/ci-passed.ts). The verdict over what GitHub reports,
 * and the two workflows held to it. Committed state only.
 */
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
	type Answer,
	commitOf,
	type Job,
	look,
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

test("the jobs a run must have had are the gate over the tests, the engraver and the browsers", () => {
	expect([...MUST_RUN]).toEqual(["check", "engraver", "browser"]);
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

// Asking GitHub, with its answers given here.
const asking = (runs: Answer, page: Answer = { error: "not asked" }) => {
	const asked: string[] = [];
	const ask = (path: string): Answer => {
		asked.push(path);
		return path.includes("/jobs?") ? page : runs;
	};
	return { ask, asked };
};

test("GitHub is asked for the push runs of the commit, then for the run's jobs at their latest attempt", () => {
	const all = jobs();
	const { ask, asked } = asking(
		{ data: { workflow_runs: [run()] } },
		{ data: { total_count: all.length, jobs: all } },
	);
	expect(look(SHA, ask).state).toBe("passed");
	expect(asked).toEqual([
		`repos/{owner}/{repo}/actions/workflows/ci.yml/runs?head_sha=${SHA}&event=push&branch=main&per_page=100`,
		"repos/{owner}/{repo}/actions/runs/46535455180/jobs?filter=latest&per_page=100",
	]);
});

test("a run still going is pending, and its jobs are not asked for", () => {
	const { ask, asked } = asking({
		data: { workflow_runs: [run({ status: "in_progress", conclusion: null })] },
	});
	expect(look(SHA, ask).state).toBe("pending");
	expect(asked).toHaveLength(1);
});

test("GitHub not answering is not a pass", () => {
	const down = look(SHA, asking({ error: "HTTP 502" }).ask);
	expect(down.state).toBe("failed");
	expect(down.problems).toEqual(["GitHub could not be asked for ci's runs: HTTP 502"]);
	const noJobs = look(SHA, asking({ data: { workflow_runs: [run()] } }, { error: "HTTP 502" }).ask);
	expect(noJobs.state).toBe("failed");
	expect(noJobs.problems).toEqual(["the run's jobs could not be read"]);
	expect(look(SHA, asking({ data: {} }).ask).state).toBe("failed");
	expect(look(SHA, asking({ data: null }).ask).state).toBe("failed");
});

test("more jobs than the page holds is not read as a pass", () => {
	const all = jobs();
	const runs: Answer = { data: { workflow_runs: [run()] } };
	const short = look(SHA, asking(runs, { data: { total_count: all.length + 1, jobs: all } }).ask);
	expect(short.state).toBe("failed");
	expect(short.problems).toEqual(["the run's jobs could not be read"]);
	expect(look(SHA, asking(runs, { data: { jobs: all } }).ask).state).toBe("failed");
	expect(look(SHA, asking(runs, { data: {} }).ask).state).toBe("failed");
});

// Which commit, and only as committed.
const git =
	(answers: Record<string, { code: number; out: string }>) =>
	(cmd: string[]): { code: number; out: string; err: string } => ({
		err: "",
		...(answers[cmd[1] as string] ?? { code: 1, out: "" }),
	});

test("HEAD counts only as committed", () => {
	const head = { code: 0, out: SHA };
	expect(commitOf(null, git({ "rev-parse": head, status: { code: 0, out: "" } }))).toEqual({
		sha: SHA,
	});
	expect(
		commitOf(null, git({ "rev-parse": head, status: { code: 0, out: " M RELEASING.md" } })),
	).toEqual({ problem: "the working tree has changes ci never saw" });
	// A git that cannot say is not a clean tree.
	expect(commitOf(null, git({ "rev-parse": head, status: { code: 128, out: "" } }))).toEqual({
		problem: "git could not say whether the working tree is clean",
	});
});

test("a named commit is taken as it is, and a name that is no commit is refused", () => {
	const dirty = { code: 0, out: " M RELEASING.md" };
	expect(commitOf("8206b58", git({ "rev-parse": { code: 0, out: OTHER }, status: dirty }))).toEqual(
		{ sha: OTHER },
	);
	expect(commitOf("nonsense", git({ "rev-parse": { code: 1, out: "" } }))).toEqual({
		problem: "nonsense is not a commit here",
	});
	expect(commitOf(null, git({ "rev-parse": { code: 0, out: "59418a6" } }))).toEqual({
		problem: "HEAD is not a commit here",
	});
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

// ci is now the only place the gates run before a publish: hold its steps.
const runs = (job: WorkflowJob | undefined) => (job?.steps ?? []).map((s) => s.run?.trim());

test("ci's lint fails on a Fallow finding, not only annotates it", () => {
	const lint = runs(workflow("ci.yml").jobs.lint);
	expect(lint).toContain("bun run check");
	// Without --fail-on-issues the annotations format exits 0 whatever it found.
	expect(lint).toContain("bun run fallow --format github-annotations --fail-on-issues");
});

test("ci's tests run under the Node the release's ran under", () => {
	const steps = workflow("ci.yml").jobs.test?.steps ?? [];
	const node = steps.find((s) => s.uses?.startsWith("actions/setup-node@"));
	expect(node?.with?.["node-version"]).toBe(22);
	expect(runs(workflow("ci.yml").jobs.test)).toContain('bun scripts/test-shard.ts "$SHARD"');
});

test("ci's browser and site jobs run their suites", () => {
	const ci = workflow("ci.yml");
	const browser = ci.jobs.browser?.steps?.find((s) => s.run?.trim() === "bun run test:browser");
	expect(browser?.env).toEqual({ SCORE_BROWSERS: "all" });
	expect(runs(ci.jobs.browser)).toContain("bun scripts/score-bundlers.ts");
	for (const step of ["bun run check", "bun test", "bun run test:browser"])
		expect(runs(ci.jobs.site)).toContain(step);
	for (const pkg of ["package", "package-engraver", "cli-node-floor"])
		expect(runs(ci.jobs[pkg]).some((r) => r?.startsWith("bun run verify:package "))).toBe(true);
});

test("no ci job can pass with a failed or skipped step", () => {
	for (const [name, job] of Object.entries(workflow("ci.yml").jobs)) {
		expect(`${name}: ${job["continue-on-error"]}`).toBe(`${name}: undefined`);
		// `check` alone has a condition: it must run when a shard failed, and then fail.
		expect(`${name}: ${job.if}`).toBe(
			`${name}: ${name === "check" ? expr("always()") : undefined}`,
		);
		for (const step of job.steps ?? []) {
			expect(step["continue-on-error"]).toBeUndefined();
			expect(`${name}: ${step.if}`).toBe(`${name}: undefined`);
		}
	}
});

test("the check before a tag asks whether ci passed, so a tag is not spent on a commit the release will refuse", () => {
	const script = readFileSync(`${root}scripts/verify-release.ts`, "utf8");
	expect(script).toContain('run(["bun", "scripts/ci-passed.ts", "--json", "--wait", "15"])');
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
