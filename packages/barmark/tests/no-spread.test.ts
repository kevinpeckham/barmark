/**
 * No spread of an input-sized array into a call in the parser. A spread
 * (`events.push(...out)`, `Math.max(...xs)`) passes one argument per
 * element, an engine takes only so many (V8 about 100,000, fewer on a small
 * stack; Bun more), and past that the call throws a `RangeError`: the parser
 * threw on charts of a few kilobytes (2026-11-29, `node.test.ts`). Append in
 * a loop (`append`) and take a largest in one (`largest`) instead.
 *
 * A spread of an array whose length the input cannot set is allowed: its
 * line, or the line before it, says why, after `bounded:`. That list is
 * pinned here, so a new one is a decision, not a slip.
 */
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { spreadArgs } from "../../../test-support/spreads.js";

const ROOT = join(import.meta.dir, "../../..");
const SRC = join(ROOT, "packages/barmark/src");

const files = (dir: string): string[] =>
	readdirSync(dir, { withFileTypes: true })
		.sort((a, b) => (a.name < b.name ? -1 : 1))
		.flatMap((e) =>
			e.isDirectory()
				? files(join(dir, e.name))
				: e.name.endsWith(".ts")
					? [join(dir, e.name)]
					: [],
		);

const hits = files(SRC).flatMap((file) => {
	const source = readFileSync(file, "utf8");
	const lines = source.split("\n");
	return spreadArgs(source).map((line) => {
		const said = `${lines[line - 2] ?? ""}\n${lines[line - 1] ?? ""}`;
		return {
			at: `${relative(ROOT, file)}:${line}`,
			file: relative(ROOT, file),
			bounded: /bounded:/.test(said),
		};
	});
});

test("the parser spreads no input-sized array into a call", () => {
	expect(hits.filter((h) => !h.bounded).map((h) => h.at)).toEqual([]);
});

test("the spreads it allows are the three of small fixed arrays", () => {
	expect(hits.filter((h) => h.bounded).map((h) => h.file)).toEqual([
		"packages/barmark/src/chart/barLine.ts",
		"packages/barmark/src/chart/direction.ts",
		"packages/barmark/src/chords/harte.ts",
	]);
});

test("the scanner finds a spread into a call, and not a rest parameter or a literal", () => {
	const source = [
		"out.push(...xs);",
		"const m = Math.max(1, ...ys.map((y) => y.n));",
		"const f = (...args: number[]) => args;",
		"function g(a: number, ...rest: string[]) {}",
		"const copy = [...xs, { ...o }];",
		"// a comment: push(...xs)",
		'const s = "push(...xs)";',
		// A spread inside a template's placeholder, written in two strings so the linter sees no placeholder.
		["const t = `$", "{push(...zs)}`;"].join(""),
		"new Set(...ws);",
		// An array literal inside a call, after a placeholder: no spread into the call.
		["f(`$", "{x}`, [a, ...bs]);"].join(""),
	].join("\n");
	expect(spreadArgs(source)).toEqual([1, 2, 8, 9]);
});
