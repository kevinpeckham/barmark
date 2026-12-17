/**
 * The export under Node, whose stack is smaller than Bun's: a chart of many
 * text lines once threw `RangeError: Maximum call stack size exceeded`,
 * since a bar's text was gathered with `push(...text)`, one argument a
 * line. The package is bundled (no build needed) into a temp folder and run
 * by a small script with `node`.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "barmark-musicxml-node-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

beforeAll(async () => {
	const built = await Bun.build({
		entrypoints: [new URL("../src/index.ts", import.meta.url).pathname],
		outdir: dir,
		target: "node",
		naming: "musicxml.mjs",
	});
	if (!built.success) throw new Error(built.logs.join("\n"));
});

const DRIVER = `
import { exportMusicXml } from "./musicxml.mjs";
const lines = "a\\n".repeat(140_000);
const out = {};
for (const [name, chart] of [["after the last bar", "| C |\\n" + lines], ["before the first bar", lines + "| C |\\n"]]) {
	try { out[name] = exportMusicXml(chart).ok; } catch (e) { out[name] = String(e); }
}
console.log(JSON.stringify(out));
`;

test("140,000 text lines, after the last bar or before the first, export under Node", () => {
	writeFileSync(join(dir, "driver.mjs"), DRIVER);
	const run = Bun.spawnSync(["node", join(dir, "driver.mjs")]);
	expect(run.stderr.toString()).toBe("");
	expect(JSON.parse(run.stdout.toString())).toEqual({
		"after the last bar": true,
		"before the first bar": true,
	});
}, 60_000);
