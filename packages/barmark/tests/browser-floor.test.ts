/**
 * The browsers the parser, the renderer and the fretboard run in: the
 * newest array methods their source uses are `findLast` and
 * `findLastIndex` (ES2023, in Chrome 97 and Firefox 104). ES2023's
 * copying methods (`toReversed`, `toSorted`, `toSpliced`, `with`) need
 * Chrome 110 and Firefox 115, and one on a path every parse takes makes every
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

test("no source uses an array method that copies (toReversed, toSorted, toSpliced, with)", () => {
	const found: string[] = [];
	for (const file of SOURCES.flatMap((d) => files(join(ROOT, d))))
		readFileSync(file, "utf8")
			.split("\n")
			.forEach((text, i) => {
				// A comment may name one; code may not.
				const code = text.replace(/\/\/.*$/, "");
				if (/^\s*(\*|\/\*)/.test(code)) return;
				for (const m of code.matchAll(NEWER))
					found.push(`${relative(ROOT, file)}:${i + 1} .${m[1]}(`);
			});
	expect(found).toEqual([]);
});
