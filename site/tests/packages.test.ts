import { beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { exportMidi } from "@barmark/midi";
import { exportMusicXml } from "@barmark/musicxml";
import { chartFromDetections } from "@barmark/sync";
import { transposeChart } from "barmark";
import { INSTALL, packageLinks } from "../src/lib/packages/index.ts";
import { renderReadme } from "../src/lib/packages/readme.ts";
import { LINKS } from "../src/lib/site.ts";
import {
	CLI_CHECK_CHART,
	CLI_CHECK_TRANSCRIPT,
	INSTALL_CLI,
	INSTALL_ENGRAVER,
	LYRICSHEET_CHART,
	LYRICSHEET_SAMPLE,
	PACKAGE_GROUPS,
	PACKAGES,
	SAMPLE_CHART,
	SYNC_DETECTIONS,
} from "../src/lib/start.ts";
import { build, out, page, site } from "./built.ts";

beforeAll(build, 120_000);

const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";
const installedDir = (name: string) => dirname(Bun.resolveSync(`${name}/package.json`, site));
const version = (name: string): string =>
	JSON.parse(readFileSync(join(installedDir(name), "package.json"), "utf8")).version;
const readme = (name: string) => readFileSync(join(installedDir(name), "README.md"), "utf8");
const pagePath = (slug: string) => `packages/${slug}.html`;
/** The built file a site-relative link reaches, or null. */
const builtFile = (href: string) => {
	const path = href.split("#")[0]?.split("?")[0] ?? "";
	if (path === "/") return "index.html";
	for (const file of [`${path.slice(1)}.html`, path.slice(1), `${path.slice(1)}/index.html`])
		if (file && existsSync(join(out, file))) return file;
	return null;
};

describe("the package list", () => {
	test("has eleven packages, each with a slug, its folder and a group", () => {
		expect(PACKAGES.map((p) => p.slug)).toEqual([
			"barmark",
			"render",
			"score",
			"engraver",
			"musicxml",
			"midi",
			"cli",
			"sync",
			"listen",
			"fretboard",
			"lyricsheet",
		]);
		for (const p of PACKAGES) {
			expect(existsSync(join(site, "../packages", p.dir, "package.json"))).toBe(true);
			expect(
				JSON.parse(readFileSync(join(site, "../packages", p.dir, "package.json"), "utf8")).name,
			).toBe(p.name);
		}
	});
	test("the site installs every one, so each page has its README", () => {
		const pkg = JSON.parse(readFileSync(join(site, "package.json"), "utf8"));
		const pins = { ...pkg.dependencies, ...pkg.devDependencies };
		for (const p of PACKAGES) expect([p.name, pins[p.name]]).toEqual([p.name, version(p.name)]);
	});
	test("the engraver is pinned at the version the installed score depends on", () => {
		const pkg = JSON.parse(readFileSync(join(site, "package.json"), "utf8"));
		const score = JSON.parse(
			readFileSync(join(installedDir("@barmark/score"), "package.json"), "utf8"),
		);
		expect(pkg.devDependencies["@barmark/engraver"]).toBe(score.dependencies["@barmark/engraver"]);
	});
	test("the install lines the CLI and the engraver pages show are their READMEs'", () => {
		expect(readme("@barmark/cli")).toContain(INSTALL_CLI);
		expect(readme("@barmark/engraver")).toContain(INSTALL_ENGRAVER);
		for (const p of PACKAGES)
			expect(INSTALL[p.slug]).toBe(`npm install ${p.slug === "cli" ? "--save-dev " : ""}${p.name}`);
	});
});

describe("/packages", () => {
	const doc = () => page("packages.html");
	test("has its h1, title and canonical link", () => {
		expect(text(doc().querySelector("main h1"))).toBe("Packages");
		expect(doc().querySelectorAll("h1")).toHaveLength(1);
		expect(doc().title).toBe("Packages · Barmark");
		expect(doc().querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(
			`${LINKS.origin}/packages`,
		);
	});
	test("lists every package under the five headings, in order", () => {
		const groups = [...doc().querySelectorAll("main section")];
		expect(groups.map((g) => text(g.querySelector("h2")))).toEqual([
			"Library",
			"Embed a chart",
			"Command line",
			"Import and export",
			"Charts from recordings",
		]);
		expect(groups.map((g) => [...g.querySelectorAll("li h3 a")].map((a) => text(a)))).toEqual([
			["barmark"],
			["@barmark/render", "@barmark/score", "@barmark/engraver", "@barmark/fretboard"],
			["@barmark/cli"],
			["@barmark/musicxml", "@barmark/midi", "@barmark/lyricsheet"],
			["@barmark/sync", "@barmark/listen"],
		]);
		expect(PACKAGE_GROUPS.map((g): string => g.heading)).toEqual(
			groups.map((g) => text(g.querySelector("h2"))),
		);
	});
	test("each package links its page, with the installed version and its sentences", () => {
		for (const p of PACKAGES) {
			const item = doc().querySelector(`li[data-package="${p.name}"]`);
			expect(item?.querySelector("h3 a")?.getAttribute("href")).toBe(`/packages/${p.slug}`);
			expect(text(item?.querySelector("[data-version]"))).toBe(version(p.name));
			expect(text(item)).toContain(p.does);
			expect(text(item)).toContain(`When to use it: ${p.when}`);
		}
	});
});

describe("each package's page", () => {
	for (const p of PACKAGES) {
		describe(p.name, () => {
			const doc = () => page(pagePath(p.slug));
			const v = () => version(p.name);
			test("exists, with its h1, its sentences, title, description and canonical URL", () => {
				const d = doc();
				expect(d.querySelectorAll("h1")).toHaveLength(1);
				expect(text(d.querySelector("main h1"))).toBe(p.name);
				expect(text(d.querySelector("main"))).toContain(p.does);
				expect(text(d.querySelector("main"))).toContain(`When to use it: ${p.when}`);
				expect(d.title).toBe(`${p.name} · Barmark`);
				const url = `${LINKS.origin}/packages/${p.slug}`;
				expect(d.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(url);
				expect(d.querySelector('meta[property="og:url"]')?.getAttribute("content")).toBe(url);
				expect(d.querySelector('meta[property="og:title"]')?.getAttribute("content")).toBe(
					`${p.name} · Barmark`,
				);
				expect(d.querySelector('meta[name="description"]')?.getAttribute("content")).toBe(p.does);
			});
			test("shows the installed version, the install command and its links", () => {
				const d = doc();
				expect(text(d.querySelector('[data-fact="version"]'))).toBe(v());
				expect(text(d.querySelector('[data-fact="install"]'))).toBe(INSTALL[p.slug] ?? "");
				const hrefs = [...d.querySelectorAll('[data-fact="links"] a')].map((a) =>
					a.getAttribute("href"),
				);
				const tag = `${p.dir}-v${v()}`;
				expect(hrefs).toEqual([
					`https://www.npmjs.com/package/${p.name}`,
					`https://github.com/kevinpeckham/barmark/tree/${tag}/packages/${p.dir}`,
					`https://github.com/kevinpeckham/barmark/blob/${tag}/packages/${p.dir}/CHANGELOG.md`,
					`/get-started${p.step}`,
				]);
				expect(Object.values(packageLinks(p, v()))).toEqual(hrefs as string[]);
			});
			test("holds its README's second-level headings, and lists them under On this page", () => {
				const d = doc();
				const headings = renderReadme(readme(p.name), {
					name: p.name,
					dir: p.dir,
					version: v(),
				}).headings;
				expect(headings.length).toBeGreaterThan(0);
				const body = [...d.querySelectorAll(".readme h2")].map((h) => [h.id, text(h)]);
				expect(body).toEqual(headings.map((h) => [h.id, h.text]));
				const toc = [...d.querySelectorAll('nav[aria-labelledby="on-this-page"] a')].map((a) =>
					a.getAttribute("href"),
				);
				expect(toc).toEqual(headings.map((h) => `#${h.id}`));
			});
			test("carries no unescaped script from the README", () => {
				const body = doc().querySelector(".readme");
				expect(body?.innerHTML ?? "").not.toMatch(/<script/i);
				expect(body?.querySelectorAll("script, barmark-chart, barmark-score")).toHaveLength(0);
			});
			test("every site-relative link reaches a built page, every #fragment an id on the page", () => {
				const d = doc();
				const ids = new Set([...d.querySelectorAll("[id]")].map((el) => el.id));
				for (const a of d.querySelectorAll("main a")) {
					const href = a.getAttribute("href") ?? "";
					if (href.startsWith("#")) expect([href, ids.has(href.slice(1))]).toEqual([href, true]);
					else if (href.startsWith("/")) {
						const file = builtFile(href);
						expect([href, file !== null]).toEqual([href, true]);
						const hash = href.split("#")[1];
						if (hash && file?.endsWith(".html"))
							expect([href, page(file).getElementById(hash) !== null]).toEqual([href, true]);
					}
				}
			});
			test("ids from the README never meet the page's own", () => {
				const ids = [...doc().querySelectorAll("[id]")].map((el) => el.id);
				expect(ids.length).toBe(new Set(ids).size);
			});
		});
	}
});

describe("the examples", () => {
	test("barmark: the sample chart and the same chart in E, from transposeChart", () => {
		const codes = [...page(pagePath("barmark")).querySelectorAll("#example ~ * pre")].map(
			(pre) => pre.textContent,
		);
		expect(codes).toEqual([SAMPLE_CHART, transposeChart(SAMPLE_CHART, { to: "E" }).text]);
		expect(codes[1]).toContain("|: E | B | C#m | A :|");
	});
	test("render: the sample chart drawn", () => {
		const section = page(pagePath("render")).querySelector("#example")?.parentElement;
		expect(section?.querySelector("barmark-chart template[shadowrootmode=open]")).not.toBeNull();
		expect(section?.querySelector("barmark-chart")?.hasAttribute("chord-diagrams")).toBe(false);
	});
	test("score: the Grid / Score switch", () => {
		const section = page(pagePath("score")).querySelector("#example")?.parentElement;
		expect(section?.querySelector("barmark-score template[shadowrootmode=open]")).not.toBeNull();
	});
	test("engraver: no example, a sentence pointing to the score's page", () => {
		const section = page(pagePath("engraver")).querySelector("#example")?.parentElement;
		expect([...(section?.querySelectorAll("a") ?? [])].map((a) => a.getAttribute("href"))).toEqual([
			"/packages/score",
		]);
		expect(section?.querySelector("barmark-chart, barmark-score, pre")).toBeNull();
	});
	test("fretboard: the sample chart with guitar chord diagrams", () => {
		const chart = page(pagePath("fretboard"))
			.querySelector("#example")
			?.parentElement?.querySelector("barmark-chart");
		expect(chart?.getAttribute("chord-diagrams")).toBe("guitar");
		expect(chart?.querySelector("template")?.innerHTML).toContain('class="bm-diagrams"');
	});
	test("musicxml: the start of the export, one element a line, then an ellipsis line", () => {
		const exported = exportMusicXml(SAMPLE_CHART);
		if (!exported.ok) throw new Error("no export");
		const section = page(pagePath("musicxml")).querySelector("#example")?.parentElement;
		const shown = section?.querySelector("pre")?.textContent ?? "";
		const lines = shown.split("\n");
		expect(lines.length).toBeGreaterThanOrEqual(20);
		expect(lines.length).toBeLessThanOrEqual(30);
		expect(lines.at(-1)).toBe("…");
		for (const line of lines) expect([line, line.length <= 160]).toEqual([line, true]);
		const bare = (s: string) => s.replace(/\s+/g, "");
		const start = bare(lines.slice(0, -1).join("\n"));
		expect(start.length).toBeGreaterThan(200);
		expect(bare(exported.xml).startsWith(start)).toBe(true);
		expect(text(section)).toContain("one element a line");
	});
	test("midi: a download of the sample chart's export, with its size", () => {
		const exported = exportMidi(SAMPLE_CHART);
		if (!exported.ok) throw new Error("no export");
		const d = page(pagePath("midi"));
		const a = d.querySelector('a[data-example="midi"]');
		expect(a?.getAttribute("download")).toBe("example.mid");
		const href = a?.getAttribute("href") ?? "";
		expect(href).toStartWith("data:audio/midi;base64,");
		const bytes = Buffer.from(href.slice(href.indexOf(",") + 1), "base64");
		expect(bytes.equals(Buffer.from(exported.bytes))).toBe(true);
		expect(text(d.querySelector('[data-example="midi-bytes"]'))).toBe(
			String(exported.bytes.length),
		);
	});
	test("lyricsheet: the verse and the sheet it exports", () => {
		const codes = [...page(pagePath("lyricsheet")).querySelectorAll("#example ~ * pre")].map(
			(pre) => pre.textContent,
		);
		expect(codes).toEqual([LYRICSHEET_CHART, LYRICSHEET_SAMPLE]);
	});
	test("sync: the chart chartFromDetections writes from the detections", () => {
		const codes = [...page(pagePath("sync")).querySelectorAll("#example ~ * pre")].map(
			(pre) => pre.textContent,
		);
		expect(codes).toEqual([
			JSON.stringify(SYNC_DETECTIONS, null, 2),
			chartFromDetections(SYNC_DETECTIONS).chart,
		]);
	});
	test("listen: no example, a sentence saying it needs a recording", () => {
		const section = page(pagePath("listen")).querySelector("#example")?.parentElement;
		expect(text(section)).toContain("recording");
		expect(section?.querySelector("pre, barmark-chart")).toBeNull();
	});
	test("cli: the transcript is what the installed CLI prints for the chart", () => {
		const bin = join(installedDir("@barmark/cli"), "dist/cli.js");
		const dir = mkdtempSync(join(tmpdir(), "barmark-packages-"));
		writeFileSync(join(dir, "example-song.chart.md"), CLI_CHECK_CHART);
		const [command, ...printed] = CLI_CHECK_TRANSCRIPT.split("\n");
		expect(command).toBe("$ npx @barmark/cli check example-song.chart.md");
		const run = Bun.spawnSync(["node", bin, "check", "example-song.chart.md"], {
			cwd: dir,
			stdout: "pipe",
			stderr: "pipe",
		});
		expect(run.exitCode).toBe(1);
		expect(`${run.stdout}${run.stderr}`.trimEnd()).toBe(printed.join("\n"));
		const codes = [...page(pagePath("cli")).querySelectorAll("#example ~ * pre")].map(
			(pre) => pre.textContent,
		);
		expect(codes).toEqual([CLI_CHECK_CHART, CLI_CHECK_TRANSCRIPT]);
	}, 60_000);
});
