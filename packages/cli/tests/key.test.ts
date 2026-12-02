import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { keyFromChart, parseChart } from "barmark";
import { key } from "../src/key.js";
import { textLine } from "../src/report.js";
import { folder, ROOT, WARNING } from "./charts.js";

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

/** Lines of a run's stdout. */
const lines = (out: string) => out.split("\n").slice(0, -1);
const agreesOf = async (chart: string) =>
	JSON.parse((await run(["--json", "s.chart.md"], { "s.chart.md": chart })).out).agrees;

/** Twelve bars of an E flat intro, clear, then forty in E minor or G major, unsure: home is not keys[0]. */
const INTRO = `key: Em\n\n${"| Bb | Eb | F | Bb |\n".repeat(3)}${"| G | Em | Am | D |\n".repeat(10)}`;
/** Twenty bars declared and played in E flat, then twenty in G, declared as `second`. */
const changeTo = (second: string) =>
	`key: Eb\n\n${"| Eb | Ab | Bb | Eb |\n".repeat(5)}\nkey: ${second}\n\n${"| G | C | D | G |\n".repeat(5)}`;
/** At margin 0.1 by arithmetic, which tempo 52 rounds to 0.09999999999999998. */
const THRESHOLD = (tempo: number) =>
	`tempo: ${tempo}\n\n| C | C | C | Am |\n| F | F | F | G |\n| G | G |\n`;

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
		expect(await agreesOf("key: Cb\n\n| B | E | F# | B |\n")).toBe(true);
	});
	test("ionian is major and aeolian minor", async () => {
		expect(await agreesOf("key: A aeolian\n\n| Am | Dm | E | Am |\n")).toBe(true);
		expect(await agreesOf("key: C ionian\n\n| C | F | G | C |\n")).toBe(true);
	});
	test("an unsure read names the runner-up", async () => {
		expect((await run(["s.chart.md"], { "s.chart.md": UNSURE })).out).toBe(
			"C major, or A minor (unsure)\nthe chart says key: C, as its chords read\n",
		);
	});
	test("a margin a rounding short of KEY_SURE is clear, at any tempo", async () => {
		for (const tempo of [40, 52])
			expect([tempo, (await run(["s.chart.md"], { "s.chart.md": THRESHOLD(tempo) })).out]).toEqual([
				tempo,
				"C major (a clear read)\n",
			]);
	});
	test("several keys: each from about the bar its window starts in; no declared key, no line", async () => {
		expect(await run(["s.chart.md"], { "s.chart.md": TWO_KEYS })).toEqual({
			code: 0,
			out: "home key Eb major (a clear read)\nbar 1: Eb major\nabout bar 21: G major\n",
			err: "",
		});
		expect(await agreesOf(TWO_KEYS)).toBe(null);
	});
	test("home is not keys[0]: the runner-up is home's, each key line its own, every read key compared", async () => {
		const { code, out } = await run(["s.chart.md"], { "s.chart.md": INTRO });
		expect(code).toBe(0);
		expect(lines(out)).toEqual([
			"home key E minor, or G major (unsure)",
			"bar 1: Bb major",
			"about bar 11: E minor, or G major (unsure)",
			"the chart says key: Em; its chords read Bb major, then E minor",
		]);
		expect(await agreesOf(INTRO)).toBe(false);
	});
	test("a declared change of key that the chords follow agrees", async () => {
		expect(lines((await run(["s.chart.md"], { "s.chart.md": changeTo("G") })).out)).toEqual([
			"home key Eb major (a clear read)",
			"bar 1: Eb major",
			"about bar 21: G major",
			"the chart says key: Eb, then G (bar 21), as its chords read",
		]);
		const json = JSON.parse(
			(await run(["--json", "s.chart.md"], { "s.chart.md": changeTo("G") })).out,
		);
		expect(json.declared).toEqual([
			{ bar: 1, key: { tonic: "Eb", mode: "major" } },
			{ bar: 21, key: { tonic: "G", mode: "major" } },
		]);
		expect(json.agrees).toBe(true);
	});
	test("a declared change wrong in its second key: false, both read keys named", async () => {
		expect(lines((await run(["s.chart.md"], { "s.chart.md": changeTo("A") })).out).at(-1)).toBe(
			"the chart says key: Eb, then A (bar 21); its chords read Eb major, then G major",
		);
		expect(await agreesOf(changeTo("A"))).toBe(false);
	});
	test("a key: line after the first bars is declared from its bar", async () => {
		const chart = `${"| G | C | D | G |\n".repeat(2)}\nkey: G\n\n${"| G | C | D | G |\n".repeat(3)}`;
		expect(lines((await run(["s.chart.md"], { "s.chart.md": chart })).out)).toEqual([
			"G major (a clear read)",
			"the chart says key: G (bar 9), as its chords read",
		]);
		const json = JSON.parse((await run(["--json", "s.chart.md"], { "s.chart.md": chart })).out);
		expect(json.declared).toEqual([{ bar: 9, key: { tonic: "G", mode: "major" } }]);
	});
	test("a modal declared key cannot be confirmed: null", async () => {
		const chart = "key: A dorian\n\n| Am | D | Am | D |\n";
		expect(lines((await run(["s.chart.md"], { "s.chart.md": chart })).out).at(-1)).toBe(
			"the chart says key: A dorian; this read names only major and minor keys",
		);
		expect(await agreesOf(chart)).toBe(null);
		// Even when a major key beside it matches.
		expect(await agreesOf("key: A dorian\n\n| G | C | D | G |\n")).toBe(null);
	});
	test("an unsure miss does not settle it: null", async () => {
		const power = "key: E\n\n| E5 | A5 | B5 | E5 |\n| E5 | A5 | B5 | E5 |\n";
		expect(lines((await run(["s.chart.md"], { "s.chart.md": power })).out).at(-1)).toBe(
			"the chart says key: E; its chords do not settle it",
		);
		expect(await agreesOf(power)).toBe(null);
		const relative = "key: Am\n\n| C | F | G | Am |\n";
		expect((await run(["s.chart.md"], { "s.chart.md": relative })).out).toBe(
			"C major, or A minor (unsure)\nthe chart says key: Am; its chords do not settle it\n",
		);
		expect(await agreesOf(relative)).toBe(null);
	});
	test("at most twelve key lines, then how many more; JSON has them all", async () => {
		const blocks = ["| C | F | G | C |\n", "| F# | B | C# | F# |\n"];
		const chart = Array.from({ length: 15 }, (_, i) => (blocks[i % 2] ?? "").repeat(5)).join("");
		const out = lines((await run(["s.chart.md"], { "s.chart.md": chart })).out);
		expect(out).toHaveLength(14);
		expect(out[1]).toBe("bar 1: C major");
		expect(out[12]).toBe("about bar 221: F# major");
		expect(out[13]).toBe("… and 3 more (use --json)");
		const json = JSON.parse((await run(["--json", "s.chart.md"], { "s.chart.md": chart })).out);
		expect(json.keys).toHaveLength(15);
	});
	test("a chart with no chord symbols has no key, and says so (exit 0), beside what it declares", async () => {
		expect(await run(["s.chart.md"], { "s.chart.md": "key: D\n\n| N.C. |\n" })).toEqual({
			code: 0,
			out: "no key: the chart has no chord symbols to read\nthe chart says key: D\n",
			err: "",
		});
		expect((await run(["s.chart.md"], { "s.chart.md": "| {C4 E4 G4} |\n" })).out).toBe(
			"no key: the chart has no chord symbols to read\n",
		);
	});
	test("--json: the library's read as it is, every declared key and whether they agree", async () => {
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
			declared: [{ bar: 1, key: { tonic: "D", mode: "major" } }],
			agrees: false,
		});
		expect(out).toEndWith("}\n");
	});
	test("--json: true when they agree, null with nothing declared or no read", async () => {
		expect(await agreesOf(UNSURE)).toBe(true);
		expect(await agreesOf(TWO_KEYS)).toBe(null);
		const none = JSON.parse(
			(await run(["--json", "s.chart.md"], { "s.chart.md": "key: D\n\n| N.C. |\n" })).out,
		);
		expect(none).toEqual({
			keys: [],
			home: null,
			homeMargin: 0,
			homeRunnerUp: null,
			margin: 0,
			declared: [{ bar: 1, key: { tonic: "D", mode: "major" } }],
			agrees: null,
		});
		const bare = JSON.parse((await run(["--json", "s.chart.md"], { "s.chart.md": "| C |\n" })).out);
		expect(bare.declared).toEqual([]);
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
	test("a chart with only warnings: them to stderr, exit 0", async () => {
		const { code, out, err } = await run(["s.chart.md"], { "s.chart.md": WARNING });
		expect(code).toBe(0);
		const [diagnostic] = parseChart(WARNING).diagnostics;
		expect(diagnostic?.severity).toBe("warning");
		if (diagnostic) expect(err).toBe(`${textLine("s.chart.md", diagnostic)}\n`);
		expect(out).toEndWith("the chart says key: D, as its chords read\n");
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

describe("key: a chart that changes key ten thousand times", () => {
	// Vercel's review of the first version: every read key was compared with every declared key,
	// 100 million comparisons for a 150 KB chart. At tempo 12 a 4/4 bar is twenty seconds, so each
	// bar is two of the read's ten-second windows and its own key.
	const hostile = (pairs: number) =>
		`tempo: 12\n${"key: D\n| C |\nkey: E\n| F# |\n".repeat(pairs)}`;

	test("is compared in time linear in its keys: no slower than reading it", async () => {
		const text = hostile(5000);
		const parse = parseChart(text);
		expect(keyFromChart(parse).keys.length).toBe(10_000);
		const started = performance.now();
		keyFromChart(parseChart(text));
		const reading = performance.now() - started;
		const again = performance.now();
		const { code, out } = await run(["--json", "s.chart.md"], { "s.chart.md": text });
		const whole = performance.now() - again;
		expect(code).toBe(0);
		expect(JSON.parse(out).agrees).toBe(false);
		// The command reads the chart once and compares: with a quadratic comparison it took
		// many times the reading.
		expect(whole).toBeLessThan(reading * 3 + 500);
	}, 60_000);
	test("its plain answer stays short: a dozen declared keys and a dozen read ones, then a count", async () => {
		const { out } = await run(["s.chart.md"], { "s.chart.md": hostile(5000) });
		const all = lines(out);
		expect(all.length).toBeLessThan(20);
		expect(Math.max(...all.map((line) => line.length))).toBeLessThan(500);
		const said = all.at(-1) ?? "";
		expect(said.startsWith("the chart says key: D, then E (bar 2), then D (bar 3)")).toBe(true);
		expect(said).toContain("… and 9988 more; its chords read ");
		expect(said.endsWith("… and 9988 more (use --json)")).toBe(true);
	}, 60_000);
});
