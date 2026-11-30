/**
 * "Never throws", under Node as well as Bun. A spread of an array into a
 * call (`events.push(...out)`) passes one argument per element, and V8
 * takes far fewer than Bun: the parser threw a `RangeError` on charts of a
 * few kilobytes (2026-11-29: `## A x 355` over 355 lines of `| @A | x ...`,
 * 4.6 kB, under Node; `## A x 800`, 10.4 kB, under Bun). The source is
 * bundled for Node into a temp folder (no build, `dist/` untouched) and each
 * chart is made and parsed in a Node child, with a smaller stack (the
 * kilobytes given) so the limit does not depend on the machine.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseChart } from "../src/chart/parse.js";

const dir = mkdtempSync(join(tmpdir(), "barmark-node-"));
const bundle = join(dir, "barmark.mjs");
afterAll(() => rmSync(dir, { recursive: true, force: true }));

beforeAll(async () => {
	const built = await Bun.build({
		entrypoints: [join(import.meta.dir, "../src/index.ts")],
		target: "node",
		format: "esm",
	});
	if (!built.success) throw new Error(built.logs.join("\n"));
	await Bun.write(bundle, await (built.outputs[0] as Blob).text());
}, 120_000);

/** Each chart, made in the child from its function's source: smallest sizes that threw, with margin. */
const CHARTS: [string, () => string][] = [
	// Threw from 355 under Node (226 with this stack), from 800 under Bun: events.push(...out).
	[
		"## A x 400 over 400 lines of | @A | x ...",
		() => `## A x 400\n${"| @A | x ...\n".repeat(400)}`,
	],
	// Under every budget: 99,000 events into one section's push.
	["a section of 99,000 fermatas", () => `## A\n${`|${" ... |".repeat(100)}\n`.repeat(990)}`],
	// Threw from about 150,000 under Node: diagnostics.push(...directive.diagnostics).
	[
		"one directive line of 150,000 unknown settings",
		() => `key: D${", x: 1".repeat(150000)}\n| C |\n`,
	],
	// Threw from about 150,000 under Node: st.items.push(...st.open.entries.map(…)).
	["an unclosed |: then 150,000 text lines", () => `|: C |\n${"a note\n".repeat(150000)}`],
];

function underNode(chart: () => string) {
	const code = `import { parseChart } from ${JSON.stringify(pathToFileURL(bundle).href)};
try {
	const p = parseChart((${chart.toString()})());
	console.log(JSON.stringify({ ok: true, bars: p.bars.length, diagnostics: p.diagnostics.length }));
} catch (e) {
	console.log(JSON.stringify({ ok: false, error: String(e) }));
}`;
	const run = Bun.spawnSync(["node", "--stack-size=400", "--input-type=module", "-e", code]);
	return { code: run.exitCode, out: run.stdout.toString().trim(), err: run.stderr.toString() };
}

for (const [name, chart] of CHARTS)
	test(`under Node, ${name} parses without throwing`, () => {
		const r = underNode(chart);
		expect(r.err).toBe("");
		expect(r.code).toBe(0);
		expect(JSON.parse(r.out)).toMatchObject({ ok: true });
	}, 120_000);

test("under Bun, ## A x 1000 over 1000 lines of | @A | x ... parses without throwing", () => {
	// Threw from 800 under Bun (10.4 kB).
	const p = parseChart(`## A x 1000\n${"| @A | x ...\n".repeat(1000)}`);
	expect(p.diagnostics.length).toBeGreaterThan(0);
});
