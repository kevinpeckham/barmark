/**
 * The README's CI example pins `@barmark/cli@X.Y.Z`: that pin is the
 * package's own version, bumped with it (RELEASING.md, step 2).
 */
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import pkg from "../package.json";

const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");

test("every @barmark/cli@X.Y.Z in the README is this version", () => {
	const pins = [...readme.matchAll(/@barmark\/cli@(\d+\.\d+\.\d+)/g)].map(([, v]) => v);
	expect(pins.length).toBeGreaterThan(0);
	expect(pins.filter((v) => v !== pkg.version)).toEqual([]);
});
