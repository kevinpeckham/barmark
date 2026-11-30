import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GUITAR } from "../src/index.js";

test("standard tuning, low string first", () => {
	expect(GUITAR).toEqual({ name: "guitar", strings: [40, 45, 50, 55, 59, 64] });
	expect(Object.isFrozen(GUITAR)).toBe(true);
	expect(Object.isFrozen(GUITAR.strings)).toBe(true);
});

test("the package depends on barmark alone, any 0.x from its floor", () => {
	const pkg = JSON.parse(readFileSync(join(import.meta.dir, "../package.json"), "utf8"));
	expect(pkg.name).toBe("@barmark/fretboard");
	expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
	expect(pkg.dependencies).toEqual({ barmark: "workspace:>=0.26.0 <1.0.0" });
	expect(pkg.sideEffects).toBe(false);
	expect(pkg.license).toBe("MIT");
});
