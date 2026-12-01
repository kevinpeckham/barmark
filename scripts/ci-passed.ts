/**
 *   bun scripts/ci-passed.ts [--wait <minutes>] [--json] [<commit>]
 *
 * Did `ci` pass on this exact commit? A release does not run the tests
 * again (Kevin, 2026-12-01): its `verify` job, and the local Swamp check,
 * ask this instead, and nothing is published on any answer but yes.
 *
 * The run that counts is the one the push of the commit to `main` started
 * (.github/workflows/ci.yml, event `push`, branch `main`, this repository,
 * the commit as its head): a pull request's run tested the branch before
 * the merge, and a fork's run can carry any branch name. Its own conclusion
 * is not the answer, because `site-versions` is red on a release commit
 * until the site is bumped: every job must have passed except the two that
 * main's ruleset does not require either (NOT_REQUIRED), and a job this
 * script has never heard of counts. A run still going is `pending`:
 * `--wait` asks again every 15 seconds for that many minutes.
 *
 * With no commit it asks about HEAD, and a working tree with changes is a
 * no (ci never saw them). GitHub is asked through `gh`: signed in on the
 * VM, and in a workflow given GH_TOKEN (with `actions: read`) and GH_REPO.
 * `--json` prints the verdict on one line. Exit 0 only when ci passed.
 *
 * A run cancelled while it waited behind a newer push is re-run with
 * `gh run rerun <run>`, which runs the same commit again.
 */
import { run } from "./lib.js";

/** A workflow run, as GitHub's API lists it: the fields the verdict reads. */
export type Run = {
	id: number;
	run_number: number;
	event: string;
	head_branch: string | null;
	head_sha: string;
	status: string;
	conclusion: string | null;
	path: string;
	html_url: string;
	head_repository: { full_name: string } | null;
	repository: { full_name: string };
};
/** One of a run's jobs, at its latest attempt. */
export type Job = { name: string; status: string; conclusion: string | null };

/** ci's jobs that main's ruleset does not require, and so a release does not either. */
export const NOT_REQUIRED = ["site-versions", "workflow-lint"] as const;
/** Jobs a run must have had: the gate over lint and the test shards, the engraver's build and the browser suites. */
export const MUST_RUN = ["check", "engraver", "browser"] as const;
const WORKFLOW = ".github/workflows/ci.yml";

export type Verdict = {
	state: "passed" | "pending" | "failed";
	sha: string;
	run: number | null;
	url: string | null;
	problems: string[];
};

/** The `ci` run that the push of `sha` to main started; the newest, if it has more than one. */
export function pushRun(runs: readonly Run[], sha: string): Run | null {
	const ours = runs.filter(
		(r) =>
			r.event === "push" &&
			r.head_branch === "main" &&
			r.head_sha === sha &&
			r.path === WORKFLOW &&
			r.head_repository?.full_name === r.repository.full_name,
	);
	return ours.reduce<Run | null>(
		(newest, r) => (newest && newest.run_number > r.run_number ? newest : r),
		null,
	);
}

/** What is wrong with a finished run's jobs: nothing, when every job that counts passed. */
function jobProblems(jobs: readonly Job[] | null): string[] {
	if (!jobs?.length) return ["the run's jobs could not be read"];
	const skipped: readonly string[] = NOT_REQUIRED;
	const ran = new Set(jobs.map((j) => j.name));
	return [
		...jobs
			.filter((j) => !skipped.includes(j.name) && j.conclusion !== "success")
			.map((j) => `${j.name}: ${j.conclusion ?? j.status}`),
		...MUST_RUN.filter((name) => !ran.has(name)).map((name) => `${name}: did not run`),
	];
}

/** Whether ci passed on `sha`, from its run (`pushRun`) and, once that has finished, the run's jobs. */
export function verdict(sha: string, found: Run | null, jobs: readonly Job[] | null): Verdict {
	if (!found)
		return {
			state: "failed",
			sha,
			run: null,
			url: null,
			problems: [
				`no ci run for a push of ${sha.slice(0, 7)} to main: a release is tagged on a commit that was pushed to main (after a merge, the merge commit)`,
			],
		};
	const of = { sha, run: found.id, url: found.html_url };
	if (found.status !== "completed") return { state: "pending", ...of, problems: [] };
	const problems = jobProblems(jobs);
	return { state: problems.length ? "failed" : "passed", ...of, problems };
}

const failed = (sha: string, problem: string): Verdict => ({
	state: "failed",
	sha,
	run: null,
	url: null,
	problems: [problem],
});

/** GitHub's answer to one API path, or why there is none. */
export type Answer = { data: unknown } | { error: string };

/** Ask through `gh`, three times at most: the API answers 502 now and then. */
function api(path: string): Answer {
	let error = "";
	for (let attempt = 0; attempt < 3; attempt++) {
		if (attempt) Bun.sleepSync(3000);
		const r = run(["gh", "api", path]);
		if (r.code !== 0) {
			error = r.err.split("\n")[0] || `gh api exited ${r.code}`;
			continue;
		}
		try {
			return { data: JSON.parse(r.out) };
		} catch {
			error = "gh api printed something that is not JSON";
		}
	}
	return { error };
}

/** A finished run's jobs, each at its latest attempt; null when they cannot all be read. */
function jobsOf(id: number, ask: (path: string) => Answer): Job[] | null {
	// A run has about 45 jobs and a page holds 100: more than a page is not read as a pass.
	const page = ask(`repos/{owner}/{repo}/actions/runs/${id}/jobs?filter=latest&per_page=100`);
	if ("error" in page) return null;
	const { total_count, jobs } = (page.data ?? {}) as { total_count?: number; jobs?: Job[] };
	return jobs && total_count === jobs.length ? jobs : null;
}

/** Ask GitHub once (through `ask`, which the tests answer themselves). */
export function look(sha: string, ask: (path: string) => Answer = api): Verdict {
	const runs = ask(
		`repos/{owner}/{repo}/actions/workflows/ci.yml/runs?head_sha=${sha}&event=push&branch=main&per_page=100`,
	);
	if ("error" in runs) return failed(sha, `GitHub could not be asked for ci's runs: ${runs.error}`);
	const listed = (runs.data as { workflow_runs?: Run[] } | null)?.workflow_runs;
	const found = pushRun(listed ?? [], sha);
	if (found?.status !== "completed") return verdict(sha, found, null);
	return verdict(sha, found, jobsOf(found.id, ask));
}

function usage(): never {
	console.error("usage: bun scripts/ci-passed.ts [--wait <minutes>] [--json] [<commit>]");
	process.exit(2);
}

/** The command line: how long to wait, whether to print JSON, and the commit when one is named. */
function options(args: readonly string[]) {
	const given = { minutes: 0, json: false, commit: null as string | null };
	for (let i = 0; i < args.length; i++) {
		const arg = args[i] as string;
		if (arg === "--json") given.json = true;
		else if (arg === "--wait") given.minutes = Number(args[++i]);
		else if (arg.startsWith("-") || given.commit !== null) usage();
		else given.commit = arg;
	}
	if (!Number.isFinite(given.minutes) || given.minutes < 0) usage();
	return given;
}

/** The commit asked about, in full; HEAD only as committed. */
export function commitOf(
	named: string | null,
	exec: (cmd: string[]) => { code: number; out: string } = run,
): { sha: string } | { problem: string } {
	const parsed = exec(["git", "rev-parse", "--verify", "--quiet", `${named ?? "HEAD"}^{commit}`]);
	if (parsed.code !== 0 || !/^[0-9a-f]{40}$/.test(parsed.out))
		return { problem: `${named ?? "HEAD"} is not a commit here` };
	if (named !== null) return { sha: parsed.out };
	const tree = exec(["git", "status", "--porcelain"]);
	if (tree.code !== 0) return { problem: "git could not say whether the working tree is clean" };
	if (tree.out) return { problem: "the working tree has changes ci never saw" };
	return { sha: parsed.out };
}

if (import.meta.main) {
	const given = options(process.argv.slice(2));
	const commit = commitOf(given.commit);
	let v = "sha" in commit ? look(commit.sha) : failed(given.commit ?? "HEAD", commit.problem);
	const until = Date.now() + given.minutes * 60_000;
	while (v.state === "pending" && Date.now() < until) {
		if (!given.json) console.error(`… ci is still running on ${v.sha.slice(0, 7)} (${v.url})`);
		await Bun.sleep(15_000);
		v = look(v.sha);
	}
	const ok = v.state === "passed";
	if (given.json) console.log(JSON.stringify({ ok, ...v }));
	else if (ok) console.log(`✓ ci passed on ${v.sha.slice(0, 7)} (${v.url})`);
	else {
		if (v.state === "pending") console.error(`✗ ci has not finished on ${v.sha.slice(0, 7)}`);
		for (const p of v.problems) console.error(`✗ ${p}`);
		if (v.url) console.error(`  ${v.url}`);
	}
	process.exit(ok ? 0 : 1);
}
