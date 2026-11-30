/**
 * Read-only access to the Stem Shovel checkout beside this repository, for
 * the equivalence scripts that run the app's own modules (VM only, never
 * in CI). stem-shovel is only read: `rev-parse`, `merge-base` and `show`.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const SHOVEL = join(homedir(), "projects", "stem-shovel");

export const fail = (message: string): never => {
	throw new Error(message);
};

/** A read-only git command on the app, its output or the failure named. */
export function git(message: string, ...args: string[]): string {
	const p = Bun.spawnSync(["git", "-C", SHOVEL, ...args], { stdout: "pipe", stderr: "pipe" });
	if (p.exitCode !== 0) fail(`${message} ${p.stderr.toString().trim()}`.trim());
	return p.stdout.toString();
}

/**
 * The commit the script was given, checked to be at or after `first`
 * (`what` names what the app gained there). With no argument: the usage
 * line, and exit 2.
 */
export function givenCommit(usage: string, first: string, what: string): string {
	const given = process.argv[2];
	if (!given) {
		console.error(`usage: ${usage}`);
		process.exit(2);
	}
	if (!existsSync(SHOVEL)) fail(`${SHOVEL} not found (this script runs on the VM)`);
	const commit = git(
		`stem-shovel has no commit ${given}.`,
		"rev-parse",
		"--verify",
		`${given}^{commit}`,
	).trim();
	git(
		`${given} is not at or after ${first} (${what}).`,
		"merge-base",
		"--is-ancestor",
		first,
		commit,
	);
	return commit;
}

/**
 * The app's files at a commit, each written under its own name to
 * `~/.cache/barmark/<cache>-<sha8>/` (through `rewrite`, for an import path
 * that only resolves inside the app), and that folder.
 */
export function appFiles(
	commit: string,
	cache: string,
	paths: string[],
	rewrite: (text: string) => string = (text) => text,
): string {
	const dir = join(homedir(), ".cache", "barmark", `${cache}-${commit.slice(0, 8)}`);
	mkdirSync(dir, { recursive: true });
	for (const path of paths) {
		const text = git(`git show failed for ${path}.`, "show", `${commit}:${path}`);
		writeFileSync(join(dir, path.split("/").pop() ?? path), rewrite(text));
	}
	return dir;
}
