import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fontFaceCss, renderChart } from "@barmark/render";
import { parseHTML } from "linkedom";
import { COMMAND_HELP } from "../src/help.js";
import { render } from "../src/render.js";
import { folder, PEACEFUL_DREAMS } from "./charts.js";

const PD = readFileSync(PEACEFUL_DREAMS, "utf8");
const FONT = new Uint8Array([1, 2, 3, 4]);
const DATA_URL = `data:font/otf;base64,${Buffer.from(FONT).toString("base64")}`;

async function rendered(args: string[], files: Record<string, string> = { "pd.chart.md": PD }) {
	const io = folder(files);
	const code = await render(args, io);
	return { code, html: io.out(), io };
}

describe("barmark render", () => {
	test("a complete document", async () => {
		const { code, html } = await rendered(["pd.chart.md"]);
		expect(code).toBe(0);
		expect(html.startsWith("<!doctype html>\n")).toBe(true);
		expect(html).toContain('<html lang="en">');
		expect(html).toContain('<meta charset="utf-8">');
		expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
		expect(html).toContain("<title>Peaceful Dreams</title>");
	});
	test("the title falls back to the file name", async () => {
		const { html } = await rendered(["song.chart.md"], { "song.chart.md": "| D | A |\n" });
		expect(html).toContain("<title>song</title>");
	});
	test("the title is HTML-escaped", async () => {
		const { html } = await rendered(["r.chart.md"], { "r.chart.md": "# Rock & <Roll>\n| D |\n" });
		expect(html).toContain("<title>Rock &amp; &lt;Roll&gt;</title>");
	});
	test("the body is renderChart's output with the flags as options", async () => {
		const { html } = await rendered([
			"pd.chart.md",
			"--theme",
			"dark",
			"--numerals",
			"roman",
			"--no-bar-numbers",
			"--rehearsal-letters",
			"--no-wrap",
			"--diagnostics",
			"--columns",
			"row",
		]);
		const expected = renderChart(PD, {
			theme: "dark",
			numerals: "roman",
			barNumbers: false,
			rehearsalLetters: true,
			wrap: false,
			diagnostics: true,
			columns: "row",
			fontUrl: DATA_URL,
		});
		expect(html).toContain(expected);
	});
	test("--diagrams guitar is renderChart's chordDiagrams, --left-handed its diagramHand", async () => {
		const a = await rendered(["pd.chart.md", "--diagrams", "guitar"]);
		expect(a.html).toContain(renderChart(PD, { chordDiagrams: "guitar", fontUrl: DATA_URL }));
		const b = await rendered(["pd.chart.md", "--diagrams", "guitar", "--left-handed"]);
		expect(b.html).toContain(
			renderChart(PD, { chordDiagrams: "guitar", diagramHand: "left", fontUrl: DATA_URL }),
		);
		expect(b.html).toContain("bm-diagrams");
	});
	for (const [args, given] of [
		[["--diagrams", "ukulele"], "ukulele"],
		[["--diagrams="], ""],
		[["--diagrams", "Guitar"], "Guitar"],
	] as const)
		test(`${args.join(" ")} names the one allowed value`, async () => {
			const io = folder({ "pd.chart.md": PD });
			await expect(render(["pd.chart.md", ...args], io)).rejects.toThrow(
				`--diagrams must be guitar, not "${given}"`,
			);
		});
	test("--left-handed without --diagrams is a usage error", async () => {
		const io = folder({ "pd.chart.md": PD });
		await expect(render(["pd.chart.md", "--left-handed"], io)).rejects.toThrow(
			"--left-handed needs --diagrams",
		);
	});
	test("with no flags, the body is renderChart's defaults", async () => {
		const { html } = await rendered(["pd.chart.md"]);
		expect(html).toContain(renderChart(PD, { fontUrl: DATA_URL }));
	});
	test("Edwin is embedded by default, once", async () => {
		const { html } = await rendered(["pd.chart.md"]);
		const { document } = parseHTML(html);
		const outside = [...document.querySelectorAll("style")].filter((s) => !s.closest("template"));
		expect(outside.map((s) => s.textContent)).toEqual([fontFaceCss(DATA_URL)]);
		expect(html.split("data:font/otf").length - 1).toBe(1);
	});
	test("--font-url links instead", async () => {
		const { html } = await rendered(["pd.chart.md", "--font-url", "/fonts/Edwin-Roman.otf"]);
		expect(html).toContain(fontFaceCss("/fonts/Edwin-Roman.otf"));
		expect(html).not.toContain("data:");
	});
	test("--out writes the file and prints nothing", async () => {
		const { code, html, io } = await rendered(["pd.chart.md", "--out", "pd.html"]);
		expect(code).toBe(0);
		expect(html).toBe("");
		expect(readFileSync(join(io.dir, "pd.html"), "utf8")).toContain(
			"<title>Peaceful Dreams</title>",
		);
	});
	test("--out into a missing folder is a usage error", async () => {
		const io = folder({ "pd.chart.md": PD });
		await expect(render(["pd.chart.md", "--out", "nope/x.html"], io)).rejects.toThrow(
			"cannot write nope/x.html",
		);
	});
	test("--numerals names is a usage error", async () => {
		const io = folder({ "pd.chart.md": PD });
		await expect(render(["pd.chart.md", "--numerals", "names"], io)).rejects.toThrow(
			'--numerals must be nashville or roman, not "names"',
		);
	});
	test("--bar-numbers played is renderChart's played numbers; written is the default, off hides them", async () => {
		const played = await rendered(["pd.chart.md", "--bar-numbers", "played"]);
		expect(played.code).toBe(0);
		expect(played.html).toContain(renderChart(PD, { barNumbers: "played", fontUrl: DATA_URL }));
		const written = await rendered(["pd.chart.md", "--bar-numbers", "written"]);
		expect(written.html).toContain(renderChart(PD, { fontUrl: DATA_URL }));
		const off = await rendered(["pd.chart.md", "--bar-numbers=off"]);
		expect(off.html).toContain(renderChart(PD, { barNumbers: false, fontUrl: DATA_URL }));
		expect(off.html).toBe((await rendered(["pd.chart.md", "--no-bar-numbers"])).html);
	});
	test("--bar-numbers with another value is a usage error", async () => {
		const io = folder({ "pd.chart.md": PD });
		await expect(render(["pd.chart.md", "--bar-numbers", "on"], io)).rejects.toThrow(
			'--bar-numbers must be written, played or off, not "on"',
		);
	});
	test("--bar-numbers with --no-bar-numbers is a usage error", async () => {
		const io = folder({ "pd.chart.md": PD });
		await expect(
			render(["pd.chart.md", "--bar-numbers", "off", "--no-bar-numbers"], io),
		).rejects.toThrow("give --bar-numbers or --no-bar-numbers, not both");
	});
	test("--columns shared is the default", async () => {
		const { html } = await rendered(["pd.chart.md", "--columns", "shared"]);
		expect(html).toContain(renderChart(PD, { fontUrl: DATA_URL }));
	});
	test("--columns grid is a usage error", async () => {
		const io = folder({ "pd.chart.md": PD });
		await expect(render(["pd.chart.md", "--columns", "grid"], io)).rejects.toThrow(
			'--columns must be shared or row, not "grid"',
		);
	});
	test("two files is a usage error", async () => {
		const io = folder({ "a.chart.md": PD, "b.chart.md": PD });
		await expect(render(["a.chart.md", "b.chart.md"], io)).rejects.toThrow(
			"render takes one chart",
		);
	});
});

describe("render help", () => {
	test("--rehearsal-letters says it adds none to a chart that marks its own", () => {
		expect(COMMAND_HELP.render).toMatch(
			/--rehearsal-letters\s+Letter each section A, B, C… \(none when the chart marks its own\)/,
		);
	});
	test("--bar-numbers names its three values", () => {
		expect(COMMAND_HELP.render).toMatch(
			/--bar-numbers written\|played\|off\s+played: each row's place in play order/,
		);
	});
	test("--columns says what row does", () => {
		expect(COMMAND_HELP.render).toMatch(/--columns shared\|row\s+row: each row sizes its own bars/);
	});
});
