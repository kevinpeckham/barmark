/**
 * Build a package, check what `npm pack` would publish, and import the
 * built output in Node to read a real chart. Exit 0 when the package is
 * sound; `--json` prints the result for the Swamp release check.
 * `--no-build` checks what is already built: CI builds with a current Node,
 * then checks the CLI on its oldest (TypeScript 7's tsc needs a newer one).
 *
 *   bun scripts/verify-package.ts <package> [--json] [--no-build]
 */
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { PACKAGES, type PackageKey, packageArg, root, run } from "./lib.js";
import { COMMON, CONTENTS } from "./package-contents.js";
import { packedProblem } from "./packed-range.js";

const json = process.argv.includes("--json");
const noBuild = process.argv.includes("--no-build");
const pkg = packageArg();
const problems: string[] = [];

/** The entry each smoke script is given, where it is not dist/index.js (dist/cli.js for the CLI). */
const ENTRY: Partial<Record<PackageKey, string>> = {
	cli: "dist/cli.js",
	engraver: "dist/verovio-module.mjs",
};
const REQUIRED = [...COMMON, ...CONTENTS[pkg.key].required];
const allowed = (f: string) => COMMON.includes(f) || CONTENTS[pkg.key].allowed.test(f);

// The whole workspace, in dependency order: render builds against the built barmark.
const build = noBuild ? { code: 0, out: "", err: "" } : run(["bun", "run", "build"], root);
if (build.code !== 0)
	problems.push(`build failed: ${(build.err || build.out).trim().split("\n").slice(-3).join(" ")}`);

// Pack as the release workflow does: bun pm pack turns workspace: ranges into versions.
const out = mkdtempSync(join(tmpdir(), "verify-package-"));
const pack = run(
	["bun", "pm", "pack", "--ignore-scripts", "--quiet", "--destination", out],
	pkg.dir,
);
const tarball = join(out, basename(pack.out.split("\n").at(-1) ?? ""));
const files = run(["tar", "-tzf", tarball])
	.out.split("\n")
	.filter(Boolean)
	.map((f) => f.replace(/^package\//, ""));
if (pack.code !== 0 || !files.length)
	problems.push(`bun pm pack failed: ${(pack.err || pack.out).split("\n").slice(-2).join(" ")}`);
const manifest = run(["tar", "-xOzf", tarball, "package/package.json"]).out;
const { version = "", dependencies = {} } = (manifest ? JSON.parse(manifest) : {}) as {
	version?: string;
	dependencies?: Record<string, string>;
};
const size = statSync(tarball, { throwIfNoEntry: false })?.size ?? 0;
rmSync(out, { recursive: true, force: true });
const missing = REQUIRED.filter((f) => !files.includes(f));
const unexpected = files.filter((f) => !allowed(f));
if (missing.length) problems.push(`missing from the package: ${missing.join(", ")}`);
if (unexpected.length) problems.push(`unexpected in the package: ${unexpected.join(", ")}`);
const unresolved = Object.entries(dependencies).filter(([, range]) =>
	range.startsWith("workspace:"),
);
if (unresolved.length)
	problems.push(`dependencies left as workspace ranges: ${unresolved.map(([n]) => n).join(", ")}`);
// bun pm pack takes a workspace package's version from bun.lock, which a version bump does not update.
// The CLI pins its libraries exactly, so --version names what runs; the libraries take a caret,
// except that score pins the engraver exactly (its CDN literals are held to that build's info.ts)
// and that every library takes any barmark 0.x from its floor (packed-range.ts).
const PINNED = new Set(["score:engraver"]);
for (const dep of Object.values(PACKAGES)) {
	const range = dependencies[dep.name];
	const { version: local } = JSON.parse(readFileSync(join(dep.dir, "package.json"), "utf8")) as {
		version: string;
	};
	const exact = pkg.key === "cli" || PINNED.has(`${pkg.key}:${dep.name.replace("@barmark/", "")}`);
	const kind = exact ? "exact" : dep.name === "barmark" ? "open" : "caret";
	const problem = range && packedProblem(dep.name, range, local, kind);
	if (problem) problems.push(problem);
}

// The built package, imported (or, for the CLI, run) by Node rather than Bun: what an npm user gets.
const entry = join(pkg.dir, ENTRY[pkg.key] ?? "dist/index.js");
const smoke = run(["node", pkg.smoke, entry, "examples/peaceful-dreams.chart.md"], root);
let node: Record<string, unknown> | null = null;
try {
	node = JSON.parse(smoke.out);
} catch {
	problems.push(
		`Node could not import the built package: ${smoke.err.split("\n").slice(-3).join(" ")}`,
	);
}
if (node && smoke.code !== 0) problems.push(`Node smoke test gave ${JSON.stringify(node)}`);

const result = {
	ok: problems.length === 0,
	version,
	files: files.length,
	packedSize: size,
	dependencies,
	missing,
	unexpected,
	node,
	problems,
};
if (json) console.log(JSON.stringify(result));
else {
	console.log(
		`${pkg.name} ${version}: ${files.length} files, ${(size / 1024).toFixed(1)} KB packed`,
	);
	for (const p of problems) console.error(`✗ ${p}`);
	if (result.ok) console.log("✓ package contents and Node import");
}
process.exit(result.ok ? 0 : 1);
