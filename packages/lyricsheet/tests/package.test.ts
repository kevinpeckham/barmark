import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { VERSION } from "../src/index.js";

const pkg = JSON.parse(readFileSync(join(import.meta.dir, "../package.json"), "utf8"));

test("the package depends on barmark and @barmark/fretboard, any 0.x from a floor", () => {
	expect(pkg.name).toBe("@barmark/lyricsheet");
	expect(pkg.dependencies).toEqual({
		"@barmark/fretboard": "workspace:>=0.1.0 <1.0.0",
		barmark: "workspace:>=0.26.0 <1.0.0",
	});
	expect(pkg.sideEffects).toBe(false);
	expect(pkg.license).toBe("MIT");
});

test("the version is the package's", () => {
	expect(VERSION).toBe(pkg.version);
});
