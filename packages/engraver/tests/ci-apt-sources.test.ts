/**
 * scripts/ci-apt-sources.sh: a hosted runner that came up with an empty
 * Ubuntu package source gets it written again (actions/runner-images#15501,
 * FINDINGS 2026-12-11), and every job that installs an Ubuntu package runs
 * the script first.
 */
import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = new URL("../../../", import.meta.url);
const script = fileURLToPath(new URL("scripts/ci-apt-sources.sh", root));
const made: string[] = [];
afterAll(() => {
	for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

type Machine = { sources?: string | undefined; mirrors?: string | undefined };
/** Runs the script on a made-up machine: its files, and whether apt was updated. */
function run(machine: Machine) {
	const dir = mkdtempSync(join(tmpdir(), "apt-sources-"));
	made.push(dir);
	const at = (name: string) => join(dir, name);
	if (machine.sources !== undefined) writeFileSync(at("ubuntu.sources"), machine.sources);
	if (machine.mirrors !== undefined) writeFileSync(at("apt-mirrors.txt"), machine.mirrors);
	writeFileSync(at("os-release"), 'NAME="Ubuntu"\nVERSION_CODENAME=resolute\n');
	const result = Bun.spawnSync(["bash", script], {
		env: {
			PATH: process.env.PATH ?? "",
			APT_UBUNTU_SOURCES: at("ubuntu.sources"),
			APT_MIRRORS: at("apt-mirrors.txt"),
			OS_RELEASE: at("os-release"),
			APT_UPDATE: `touch ${at("updated")}`,
		},
	});
	return {
		code: result.exitCode,
		out: result.stdout.toString() + result.stderr.toString(),
		sources: existsSync(at("ubuntu.sources")) ? readFileSync(at("ubuntu.sources"), "utf8") : null,
		updated: existsSync(at("updated")),
	};
}

const MIRRORS = "http://us-west-2.ec2.archive.ubuntu.com/ubuntu/\tpriority:1\n";

test("an empty Ubuntu source is written again, through the runner's mirror list, and apt is updated", () => {
	const got = run({ sources: "", mirrors: MIRRORS });
	expect(got.code).toBe(0);
	expect(got.sources?.split("\n")).toEqual([
		"Types: deb",
		expect.stringMatching(/^URIs: mirror\+file:.*\/apt-mirrors\.txt$/),
		"Suites: resolute resolute-updates resolute-backports resolute-security",
		"Components: main universe restricted multiverse",
		"Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg",
		"",
	]);
	expect(got.updated).toBe(true);
	// The run's summary shows it happened: that is how we learn it still does.
	expect(got.out).toContain("::warning::");
	expect(got.out).toContain("actions/runner-images#15501");
});

test("with no mirror list either, the source names Ubuntu's own archive", () => {
	for (const mirrors of [undefined, ""]) {
		const got = run({ sources: "", mirrors });
		expect(got.code).toBe(0);
		expect(got.sources).toContain("URIs: http://archive.ubuntu.com/ubuntu/\n");
		expect(got.updated).toBe(true);
	}
});

test("a source the image wrote is left as it is, and apt is not updated", () => {
	const healthy = "Types: deb\nURIs: mirror+file:/etc/apt/apt-mirrors.txt\nSuites: resolute\n";
	const got = run({ sources: healthy, mirrors: MIRRORS });
	expect(got.code).toBe(0);
	expect(got.sources).toBe(healthy);
	expect(got.updated).toBe(false);
	expect(got.out).not.toContain("::warning::");
});

test("a machine with no such file is left alone: another image, another layout", () => {
	const got = run({ mirrors: MIRRORS });
	expect(got.code).toBe(0);
	expect(got.sources).toBeNull();
	expect(got.updated).toBe(false);
});

test("a failed apt update fails the step", () => {
	const dir = mkdtempSync(join(tmpdir(), "apt-sources-"));
	made.push(dir);
	writeFileSync(join(dir, "ubuntu.sources"), "");
	writeFileSync(join(dir, "os-release"), "VERSION_CODENAME=resolute\n");
	const result = Bun.spawnSync(["bash", script], {
		env: {
			PATH: process.env.PATH ?? "",
			APT_UBUNTU_SOURCES: join(dir, "ubuntu.sources"),
			APT_MIRRORS: join(dir, "apt-mirrors.txt"),
			OS_RELEASE: join(dir, "os-release"),
			APT_UPDATE: "false",
		},
	});
	expect(result.exitCode).not.toBe(0);
});

// A job that installs an Ubuntu package (apt-get, or Playwright's
// `--with-deps`, which runs apt-get) meets the empty source too: the repair
// runs before the first such step of every job.
test("every job that installs an Ubuntu package repairs the source first", () => {
	type Step = { run?: string };
	const installs = (s: Step) => /apt-get install|playwright install --with-deps/.test(s.run ?? "");
	const repairs = (s: Step) =>
		(s.run ?? "").trim() === 'sudo bash "$GITHUB_WORKSPACE/scripts/ci-apt-sources.sh"';
	const checked: string[] = [];
	for (const file of ["ci.yml", "release.yml"]) {
		const workflow = Bun.YAML.parse(
			readFileSync(new URL(`.github/workflows/${file}`, root), "utf8"),
		) as { jobs: Record<string, { steps?: Step[] }> };
		for (const [name, job] of Object.entries(workflow.jobs)) {
			const steps = job.steps ?? [];
			const install = steps.findIndex(installs);
			if (install === -1) continue;
			checked.push(`${file}:${name}`);
			const repair = steps.findIndex(repairs);
			expect([`${file}:${name}`, repair > -1 && repair < install]).toEqual([
				`${file}:${name}`,
				true,
			]);
		}
	}
	expect(checked).toEqual(["ci.yml:test", "ci.yml:browser", "ci.yml:site"]);
});
