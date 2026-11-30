/**
 * scripts/verify-release.ts's check for the CLI: each bundled library's
 * dependency ranges, as packed at its tag, admit the versions the binaries
 * bundle. Here because the root `bun test` runs packages/ only.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import {
	packedProblem,
	packedRange,
	pinProblem,
	staleRange,
	staleRanges,
} from "../../../scripts/packed-range.js";

describe("packedRange: a dependency as bun pm pack writes it", () => {
	test("workspace ranges take the dependency's version at the tag", () => {
		expect(packedRange("workspace:^", "0.2.0")).toBe("^0.2.0");
		expect(packedRange("workspace:~", "0.2.0")).toBe("~0.2.0");
		expect(packedRange("workspace:*", "0.2.0")).toBe("0.2.0");
		expect(packedRange("workspace:", "0.2.0")).toBe("0.2.0");
	});
	test("any other range packs as written", () => {
		expect(packedRange("^1.4.0", "0.2.0")).toBe("^1.4.0");
		expect(packedRange("workspace:^1.0.0", "0.2.0")).toBe("^1.0.0");
		expect(packedRange("workspace:>=0.26.0 <1.0.0", "0.27.3")).toBe(">=0.26.0 <1.0.0");
	});
});

describe("packedProblem: what a packed dependency range must be", () => {
	test("the CLI's pin is the version itself", () => {
		expect(packedProblem("barmark", "0.26.1", "0.26.1", "exact")).toBeNull();
		expect(packedProblem("barmark", "^0.26.1", "0.26.1", "exact")).toBe(
			'barmark packs as ^0.26.1, but its version is 0.26.1: update its "version" in bun.lock',
		);
	});
	test("a library takes any barmark 0.x from a floor, the next minor included", () => {
		expect(packedProblem("barmark", ">=0.26.0 <1.0.0", "0.26.1", "open")).toBeNull();
		expect(packedProblem("barmark", ">=0.26.0 <1.0.0", "0.31.0", "open")).toBeNull();
	});
	test("and any 0.x of another library from a floor", () => {
		expect(packedProblem("@barmark/sync", ">=0.4.0 <1.0.0", "0.4.5", "open")).toBeNull();
		expect(packedProblem("@barmark/sync", ">=0.4.0 <1.0.0", "0.5.0", "open")).toBeNull();
		expect(packedProblem("@barmark/sync", "^0.4.5", "0.4.5", "open")).toBe(
			'@barmark/sync packs as ^0.4.5: a library depends on it as ">=0.N.0 <1.0.0" (RELEASING.md)',
		);
	});
	test("a floor above the dependency's own version is a problem", () => {
		expect(packedProblem("barmark", ">=0.27.0 <1.0.0", "0.26.1", "open")).toBe(
			"barmark packs as >=0.27.0 <1.0.0, which does not admit its version 0.26.1: release barmark first, or lower the floor",
		);
	});
	test.each(["^0.26.1", ">=0.26.0", ">=0.26.0 <0.28.0", ">=0.26.1 <1.0.0", "*"])(
		"%s is not the form: a caret stops at the next minor",
		(range) => {
			expect(packedProblem("barmark", range, "0.26.1", "open")).toBe(
				`barmark packs as ${range}: a library depends on it as ">=0.N.0 <1.0.0" (RELEASING.md)`,
			);
		},
	);
});

// Committed state: no library is left on a caret, which in 0.x stops at the
// next minor and would bring back a patch of every dependant on each minor
// of what it depends on.
describe("every library's range on another of our packages", () => {
	const root = new URL("../../../packages/", import.meta.url);
	type Manifest = { name: string; version: string; dependencies?: Record<string, string> };
	const manifest = (dir: string) =>
		JSON.parse(readFileSync(new URL(`${dir}/package.json`, root), "utf8")) as Manifest;
	const ours = new Map(readdirSync(root).map((dir) => [manifest(dir).name, manifest(dir).version]));
	// score pins the engraver exactly: its CDN literals are held to that build.
	const pairs = readdirSync(root)
		.filter((dir) => dir !== "cli")
		.flatMap((dir) =>
			Object.entries(manifest(dir).dependencies ?? {})
				.filter(([dep]) => ours.has(dep) && dep !== "@barmark/engraver")
				.map(([dep, spec]) => ({ dir, dep, spec, version: ours.get(dep) ?? "" })),
		);

	test("the dependencies are the ones the release rules name", () => {
		expect(pairs.map((p) => `${p.dir} > ${p.dep}`).sort()).toEqual([
			"fretboard > barmark",
			"listen > @barmark/sync",
			"listen > barmark",
			"lyricsheet > @barmark/fretboard",
			"lyricsheet > barmark",
			"midi > @barmark/sync",
			"midi > barmark",
			"musicxml > barmark",
			"render > @barmark/fretboard",
			"render > barmark",
			"score > @barmark/musicxml",
			"score > @barmark/render",
			"score > barmark",
			"sync > barmark",
		]);
	});

	test.each(pairs)("$dir takes any $dep 0.x from its floor", ({ dep, spec, version }) => {
		expect(spec.startsWith("workspace:")).toBe(true);
		const range = packedRange(spec, version);
		const next = `0.${Number(version.split(".")[1]) + 1}.0`;
		expect(packedProblem(dep, range, version, "open")).toBeNull();
		expect(Bun.semver.satisfies(next, range)).toBe(true);
		expect(Bun.semver.satisfies("1.0.0", range)).toBe(false);
	});

	// An open range lets npm choose: the CLI's own exact pin is what makes an
	// install of it resolve to the version its binaries bundle.
	test("the CLI pins every library it reaches through an open range", () => {
		const cli = manifest("cli").dependencies ?? {};
		const dirOf = new Map(readdirSync(root).map((dir) => [manifest(dir).name, dir]));
		const reached = new Set<string>();
		const open = new Set<string>();
		const walk = (dir: string) => {
			for (const [dep, spec] of Object.entries(manifest(dir).dependencies ?? {})) {
				const next = dirOf.get(dep);
				if (next === undefined) continue;
				if (spec !== "workspace:*") open.add(dep);
				if (reached.has(dep)) continue;
				reached.add(dep);
				walk(next);
			}
		};
		walk("cli");
		expect([...open].sort()).toEqual([
			"@barmark/fretboard",
			"@barmark/musicxml",
			"@barmark/render",
			"@barmark/sync",
			"barmark",
		]);
		for (const dep of open) expect([dep, cli[dep]]).toEqual([dep, "workspace:*"]);
	});
});

describe("staleRange: npm users of the library get the bundled version", () => {
	const midi = { name: "@barmark/midi", tag: "midi-v0.2.0" };
	test("a sync minor with no midi release is a problem", () => {
		expect(staleRange(midi, "@barmark/sync", "^0.2.0", "0.3.0")).toBe(
			"@barmark/midi at midi-v0.2.0 depends on @barmark/sync ^0.2.0, which does not admit the bundled 0.3.0: release a @barmark/midi patch first (Requires @barmark/sync 0.3.0)",
		);
	});
	test("a sync patch, or the same version, is not", () => {
		expect(staleRange(midi, "@barmark/sync", "^0.2.0", "0.2.4")).toBeNull();
		expect(staleRange(midi, "@barmark/sync", "^0.2.0", "0.2.0")).toBeNull();
	});
	test("a barmark minor behind a dependant's caret is caught the same way", () => {
		const render = { name: "@barmark/render", tag: "render-v0.17.0" };
		expect(staleRange(render, "barmark", "^0.20.0", "0.21.0")).toContain(
			"release a @barmark/render patch first (Requires barmark 0.21.0)",
		);
	});
});

describe("staleRanges: a library's dependencies at its tag", () => {
	test("only the libraries it knows, each packed with its version at the tag", () => {
		const versions: Record<string, { atTag: string; local: string }> = {
			barmark: { atTag: "0.21.0", local: "0.21.3" },
			"@barmark/sync": { atTag: "0.2.0", local: "0.3.0" },
		};
		const problems = staleRanges(
			{ name: "@barmark/midi", tag: "midi-v0.2.0" },
			{ barmark: "workspace:^", "@barmark/sync": "workspace:^", "midi-file": "^1.0.0" },
			(name) => versions[name],
		);
		expect(problems).toEqual([
			"@barmark/midi at midi-v0.2.0 depends on @barmark/sync ^0.2.0, which does not admit the bundled 0.3.0: release a @barmark/midi patch first (Requires @barmark/sync 0.3.0)",
		]);
	});
});

describe("pinProblem: the CLI's exact pin of a library's own dependency (Verovio)", () => {
	const score = { name: "@barmark/score", tag: "score-v0.1.0" };
	test("a pin the library's range at its tag admits is fine", () => {
		expect(pinProblem(score, "verovio", "^6.4.1", "6.4.1")).toBeNull();
		expect(pinProblem(score, "verovio", "^6.4.1", "6.5.2")).toBeNull();
	});
	test("a pin it does not admit means two Verovios for npm users", () => {
		expect(pinProblem(score, "verovio", "^6.5.0", "6.4.1")).toBe(
			"@barmark/cli pins verovio 6.4.1, which @barmark/score at score-v0.1.0 (verovio ^6.5.0) does not admit: pin a version both agree on",
		);
	});
	test("the library dropping the dependency, or the CLI not pinning it, is a problem too", () => {
		expect(pinProblem(score, "verovio", undefined, "6.4.1")).toBe(
			"@barmark/score at score-v0.1.0 does not depend on verovio, which @barmark/cli pins at 6.4.1",
		);
		expect(pinProblem(score, "verovio", "^6.4.1", undefined)).toBe(
			"@barmark/cli does not pin verovio, which @barmark/score at score-v0.1.0 depends on (^6.4.1)",
		);
	});
});
