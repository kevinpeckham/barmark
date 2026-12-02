import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { keyFromChart, parseChart } from "barmark";
import { key } from "../src/key.js";
import { textLine } from "../src/report.js";
import { folder, ROOT } from "./charts.js";

/** G major, clearly (margin 0.25), against a declared D. */
const IN_G = "key: D\n\n| G | G | C | D |\n";
/** Twenty bars in E flat, then twenty in G. */
const TWO_KEYS = `${"| Eb | Ab | Bb | Eb |\n".repeat(5)}${"| G | C | D | G |\n".repeat(5)}`;
/** I, IV, V and vi alike: C major or A minor, at margin 0. */
const UNSURE = "key: C\n\n| C | F | G | Am |\n";

async function run(args: string[], files: Record<string, string>, stdin?: string) {
	const io = folder(files, stdin === undefined ? {} : { stdin });
	const code = await key(args, io);
	return { code, out: io.out(), err: io.err() };
}

describe("barmark key", () => {
	test("one key, clearly read, against a declared key it does not match", async () => {
		expect(await run(["s.chart.md"], { "s.chart.md": IN_G })).toEqual({
			code: 0,
			out: "G major (a clear read)\nthe chart says key: D; its chords read G major\n",
			err: "",
		});
	});
	test("a declared key spelled the other way agrees", async () => {
		const chart = "key: Gb\n\n| F# | B | C# | F# |\n";
		expect((await run(["s.chart.md"], { "s.chart.md": chart })).out).toBe(
			"F# major (a clear read)\nthe chart says key: Gb, as its chords read\n",
		);
	});
	test("aeolian is minor, and a mode that is not the read's does not agree", async () => {
		const agrees = async (chart: string) =>
			JSON.parse((await run(["--json", "s.chart.md"], { "s.chart.md": chart })).out).agrees;
		expect(await agrees("key: A aeolian\n\n| Am | Dm | E | Am |\n")).toBe(true);
		expect(await agrees("key: A dorian\n\n| Am | Dm | E | Am |\n")).toBe(false);
		expect(await agrees("key: Cb\n\n| B | E | F# | B |\n")).toBe(true);
	});
	test("an unsure read names the runner-up", async () => {
		expect((await run(["s.chart.md"], { "s.chart.md": UNSURE })).out).toBe(
			"C major, or A minor (unsure)\nthe chart says key: C, as its chords read\n",
		);
	});
	test("several keys: each with the played bar it starts at; no declared key, no line", async () => {
		expect(await run(["s.chart.md"], { "s.chart.md": TWO_KEYS })).toEqual({
			code: 0,
			out: "Eb major (a clear read)\nbar 1: Eb major\nbar 21: G major\n",
			err: "",
		});
	});
	test("a chart with no chords has no key, and says so (exit 0)", async () => {
		expect(await run(["s.chart.md"], { "s.chart.md": "key: D\n\n| N.C. |\n" })).toEqual({
			code: 0,
			out: "no key: the chart has no chords\n",
			err: "",
		});
	});
	test("--json: the library's read as it is, the declared key and whether they agree", async () => {
		const { code, out } = await run(["s.chart.md", "--json"], { "s.chart.md": IN_G });
		expect(code).toBe(0);
		const parsed = JSON.parse(out);
		expect(Object.keys(parsed)).toEqual([
			"keys",
			"home",
			"homeMargin",
			"homeRunnerUp",
			"margin",
			"declared",
			"agrees",
		]);
		expect(parsed).toEqual({
			...keyFromChart(parseChart(IN_G)),
			declared: { tonic: "D", mode: "major" },
			agrees: false,
		});
		expect(out).toEndWith("}\n");
	});
	test("--json: agrees is true when they agree, null when either is missing", async () => {
		const agrees = async (chart: string) =>
			JSON.parse((await run(["--json", "s.chart.md"], { "s.chart.md": chart })).out).agrees;
		expect(await agrees(UNSURE)).toBe(true);
		expect(await agrees(TWO_KEYS)).toBe(null);
		const none = JSON.parse(
			(await run(["--json", "s.chart.md"], { "s.chart.md": "key: D\n\n| N.C. |\n" })).out,
		);
		expect(none).toEqual({
			keys: [],
			home: null,
			homeMargin: 0,
			homeRunnerUp: null,
			margin: 0,
			declared: { tonic: "D", mode: "major" },
			agrees: null,
		});
	});
	test("- reads stdin", async () => {
		expect((await run(["-"], {}, IN_G)).out).toBe(
			"G major (a clear read)\nthe chart says key: D; its chords read G major\n",
		);
	});
	test("a chart with errors: its problems to stderr as check's lines, the read printed, exit 1", async () => {
		const chart = "key: D\n\n| D | Q |\n";
		const { code, out, err } = await run(["s.chart.md"], { "s.chart.md": chart });
		expect(code).toBe(1);
		const [diagnostic] = parseChart(chart).diagnostics;
		expect(diagnostic?.severity).toBe("error");
		if (diagnostic) expect(err).toBe(`${textLine("s.chart.md", diagnostic)}\n`);
		expect(out).toBe("D major (a clear read)\nthe chart says key: D, as its chords read\n");
	});
	test("bad arguments are usage errors", async () => {
		await expect(run([], {})).rejects.toThrow("no chart given");
		await expect(
			run(["a.chart.md", "b.chart.md"], { "a.chart.md": IN_G, "b.chart.md": IN_G }),
		).rejects.toThrow("key takes one chart");
		await expect(run(["s.chart.md", "--to", "E"], { "s.chart.md": IN_G })).rejects.toThrow(
			'unknown flag "--to"',
		);
		await expect(run(["nope.chart.md"], {})).rejects.toThrow("cannot read nope.chart.md");
	});
});

describe("the README's key example", () => {
	test("is what the command prints", async () => {
		const readme = readFileSync(join(import.meta.dir, "../README.md"), "utf8");
		const block = /```sh\n\$ barmark (key [^\n]+)\n([\s\S]*?)```/.exec(readme);
		expect(block).not.toBeNull();
		const [, command = "", output = ""] = block ?? [];
		const io = folder({}, { cwd: ROOT });
		expect(await key(command.split(" ").slice(1), io)).toBe(0);
		expect(io.out()).toBe(output);
	});
});
