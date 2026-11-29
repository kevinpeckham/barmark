/**
 * The browsers the parser, the renderer and the fretboard run in: the
 * newest array methods their source uses are `findLast` and
 * `findLastIndex` (Chrome 97, Firefox 104). ES2023's copying methods
 * (`toReversed`, `toSorted`, `toSpliced`, `with`) need Chrome 110 and
 * Firefox 115, and one on a path every parse takes makes every
 * `parseChart` throw in an older browser. TypeScript's `lib` (ESNext)
 * and Biome let them through, so this test holds the line: a patch must
 * not raise the floor, and raising it is the owner's call, made by
 * changing this test.
 */
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dir, "../../..");
const SOURCES = ["packages/barmark/src", "packages/render/src", "packages/fretboard/src"];
const NEWER = /\.(toReversed|toSorted|toSpliced|with)\(/g;

const files = (dir: string): string[] =>
	readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
		e.isDirectory()
			? files(join(dir, e.name))
			: /\.(ts|js|mjs)$/.test(e.name)
				? [join(dir, e.name)]
				: [],
	);

test("no source uses an ES2023 array method", () => {
	const found: string[] = [];
	for (const file of SOURCES.flatMap((d) => files(join(ROOT, d))))
		readFileSync(file, "utf8")
			.split("\n")
			.forEach((text, i) => {
				for (const m of text.matchAll(NEWER))
					found.push(`${relative(ROOT, file)}:${i + 1} .${m[1]}(`);
			});
	expect(found).toEqual([]);
});
