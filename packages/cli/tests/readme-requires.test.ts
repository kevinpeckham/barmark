/**
 * A README's "requires `barmark` X.Y.Z or later" is the floor of that
 * dependency's range in the same package's package.json, so raising a
 * floor without the README (or the reverse) fails here. Next to
 * release-ranges.test.ts, which holds the ranges themselves.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";

const root = new URL("../../../packages/", import.meta.url);
type Manifest = { name: string; version: string; dependencies?: Record<string, string> };
const manifest = (dir: string) =>
	JSON.parse(readFileSync(new URL(`${dir}/package.json`, root), "utf8")) as Manifest;
const dirs = readdirSync(root).sort();
const ours = new Set(dirs.map((dir) => manifest(dir).name));

/** Each "requires `a` X.Y.Z (and `b` X.Y.Z) … or later" in a README, as name and version. */
function requiredFloors(readme: string): { name: string; version: string }[] {
	const text = readme.replace(/\s+/g, " ");
	const sentences = text.matchAll(
		/\brequires ((?:`[^`]+` \d+\.\d+\.\d+(?:, and |, | and | ))+)or later/gi,
	);
	return [...sentences].flatMap(([, list]) =>
		[...(list ?? "").matchAll(/`([^`]+)` (\d+\.\d+\.\d+)/g)].map(([, name, version]) => ({
			name: name ?? "",
			version: version ?? "",
		})),
	);
}

/** The floor of a range such as "workspace:>=0.26.0 <1.0.0", or null. */
function floorOf(spec: string): string | null {
	return /^workspace:>=(\d+\.\d+\.\d+) <1\.0\.0$/.exec(spec)?.[1] ?? null;
}

/** What is wrong with each requires sentence in a package's README. */
function problems(dir: string, readme: string, deps: Record<string, string>): string[] {
	return requiredFloors(readme)
		.filter(({ name }) => ours.has(name))
		.flatMap(({ name, version }) => {
			const spec = deps[name];
			if (spec === undefined)
				return [`${dir}: its README requires ${name}, which it does not depend on`];
			const floor = floorOf(spec);
			if (floor === null) return [`${dir}: ${name} is "${spec}", which has no floor to state`];
			return floor === version
				? []
				: [`${dir}: its README requires ${name} ${version}, but its floor is ${floor}`];
		});
}

describe("requiredFloors: reading the sentence", () => {
	test("one package, or several in one sentence", () => {
		expect(requiredFloors("It requires `barmark` 0.26.0 or later (why).")).toEqual([
			{ name: "barmark", version: "0.26.0" },
		]);
		expect(
			requiredFloors(
				"It requires `barmark` 0.26.0 and `@barmark/sync`\n0.4.0 or later, and Node 20.",
			),
		).toEqual([
			{ name: "barmark", version: "0.26.0" },
			{ name: "@barmark/sync", version: "0.4.0" },
		]);
	});
	test("not a sentence without a version", () => {
		expect(requiredFloors("It needs `barmark`, which reads the chords.")).toEqual([]);
	});
});

describe("problems: a stated version against the ranges", () => {
	const deps = { barmark: "workspace:>=0.26.0 <1.0.0" };
	test("the floor is right", () => {
		expect(problems("x", "It requires `barmark` 0.26.0 or later.", deps)).toEqual([]);
	});
	test("a stale floor, or one of ours the package does not depend on", () => {
		expect(
			problems("x", "It requires `barmark` 0.19.0 and `@barmark/sync` 0.4.0 or later.", deps),
		).toEqual([
			"x: its README requires barmark 0.19.0, but its floor is 0.26.0",
			"x: its README requires @barmark/sync, which it does not depend on",
		]);
	});
});

/**
 * Every place a README puts one of our packages beside a version in a sentence that states a
 * need ("requires", "needs", "or later", ">="), outside code blocks: each must be one
 * `requiredFloors` reads, so a floor cannot hide in a shape the check above does not see.
 */
function looseFloors(readme: string): { name: string; version: string }[] {
	const prose = readme.replace(/^```[\s\S]*?^```/gm, " ").replace(/\s+/g, " ");
	return prose
		.split(/(?<=[.!?:]) /)
		.filter((sentence) =>
			/\b(requires?|needs?|must be)\b|\bor (later|newer|above)\b|>=/i.test(sentence),
		)
		.flatMap((sentence) =>
			[
				...sentence.matchAll(
					// The name, then the version at once or after a few plain words ("must be").
					/`?(@barmark\/[a-z]+|\bbarmark)`?(?:[ @]| [a-z ]{1,16} )v?(\d+\.\d+(?:\.\d+)?)\b/g,
				),
			].map(([, name, version]) => ({ name: name ?? "", version: version ?? "" })),
		);
}

describe("looseFloors: a version beside one of our packages, however it is put", () => {
	test("other wordings are seen", () => {
		for (const text of [
			"It needs `barmark` 0.19.0 or later.",
			"It requires barmark 0.19.0.",
			"Use `barmark` 0.19 or newer.",
			"`barmark@0.19.0` or later.",
			"It requires `barmark` 0.19.0 (for its names) or later.",
			"`@barmark/sync` must be 0.3.0 or later.",
		])
			expect([text, looseFloors(text).length]).toEqual([text, 1]);
	});
	test("a version in a code block, or one that states no need, is not", () => {
		expect(looseFloors("```yaml\n- run: npx @barmark/cli@0.1.0 check, or later\n```\n")).toEqual(
			[],
		);
		expect(looseFloors("`@barmark/score` 0.9.0 and later depend on this package.")).toEqual([]);
	});
});

/** The floors the READMEs state today: a README that gains or drops one changes this on purpose. */
const STATED: Record<string, string[]> = {
	listen: ["barmark", "@barmark/sync"],
	midi: ["barmark", "@barmark/sync"],
	sync: ["barmark"],
};

describe("every README's required versions are its package.json floors", () => {
	test.each(dirs)("%s", (dir) => {
		const readme = readFileSync(new URL(`${dir}/README.md`, root), "utf8");
		const strict = requiredFloors(readme);
		expect(problems(dir, readme, manifest(dir).dependencies ?? {})).toEqual([]);
		expect([dir, strict.map((floor) => floor.name)]).toEqual([dir, STATED[dir] ?? []]);
		// Nothing states a floor in another shape: write it "requires `name` X.Y.Z or later".
		const seen = new Set(strict.map((floor) => `${floor.name} ${floor.version}`));
		expect(
			looseFloors(readme).filter((floor) => !seen.has(`${floor.name} ${floor.version}`)),
		).toEqual([]);
	});
});
