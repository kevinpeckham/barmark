import { describe, expect, test } from "bun:test";
import { parseHTML } from "linkedom";
import { renderReadme } from "../src/lib/packages/readme.ts";

/** A package as the site installs it: @barmark/score at 0.11.0, in packages/score. */
const SCORE = { name: "@barmark/score", dir: "score", version: "0.11.0" };
const BARMARK = { name: "barmark", dir: "barmark", version: "0.29.0" };
const blob = "https://github.com/kevinpeckham/barmark/blob/score-v0.11.0";

const render = (markdown: string, pkg = SCORE) => renderReadme(markdown, pkg);
const doc = (markdown: string, pkg = SCORE) =>
	parseHTML(`<div>${render(markdown, pkg).html}</div>`).document;
const hrefs = (markdown: string, pkg = SCORE) =>
	[...doc(markdown, pkg).querySelectorAll("a")].map((a) => a.getAttribute("href"));

describe("renderReadme: headings", () => {
	test("drops the README's own first-level heading", () => {
		const html = render("# @barmark/score\n\nIntro.\n").html;
		expect(html).not.toContain("<h1");
		expect(html).not.toContain("@barmark/score");
		expect(html).toContain("<p>Intro.</p>");
	});
	test("drops the first-level heading even after a line above it", () => {
		expect(render("A note.\n\n# @barmark/engraver\n\nIntro.\n").html).not.toContain("<h1");
	});
	test("a later first-level heading becomes a second-level one: the page keeps one h1", () => {
		const d = doc("# Name\n\n# Again\n");
		expect(d.querySelectorAll("h1")).toHaveLength(0);
		expect(d.querySelector("h2")?.textContent).toBe("Again");
	});
	test("other headings keep their level and get GitHub's slug, prefixed", () => {
		const d = doc(
			"# x\n\n## The lighter build: `@barmark/engraver`\n\n### With `<barmark-score>`\n",
		);
		expect(d.querySelector("h2")?.id).toBe("readme-the-lighter-build-barmarkengraver");
		expect(d.querySelector("h3")?.id).toBe("readme-with-barmark-score");
	});
	test("a repeated heading's id is numbered, as GitHub numbers it", () => {
		const ids = [...doc("## Use\n\n## Use\n\n### Use\n").querySelectorAll("h2, h3")].map(
			(h) => h.id,
		);
		expect(ids).toEqual(["readme-use", "readme-use-1", "readme-use-2"]);
	});
	test("lists the second-level headings, with their ids and plain text", () => {
		expect(
			render("# x\n\n## Install\n\n### Deep\n\n## Use `renderChart` & more\n").headings,
		).toEqual([
			{ id: "readme-install", text: "Install" },
			{ id: "readme-use-renderchart--more", text: "Use renderChart & more" },
		]);
	});
});

describe("renderReadme: raw HTML is text", () => {
	test("a script block comes out escaped", () => {
		const html = render("<script>alert(1)</script>\n").html;
		expect(html).not.toContain("<script");
		expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
	});
	test("an element written inline comes out escaped", () => {
		const html = render("Use <barmark-chart> when <b>bold</b>.\n").html;
		expect(html).not.toContain("<barmark-chart");
		expect(html).not.toContain("<b>");
		expect(html).toContain("&lt;barmark-chart&gt;");
	});
	test("code blocks and inline code are escaped", () => {
		const html = render(
			'Inline `<a href="x">`.\n\n```html\n<script type="module">x</script>\n```\n',
		).html;
		expect(html).not.toContain("<script");
		expect(html).not.toContain('<a href="x">');
		expect(html).toContain("&lt;script type=&quot;module&quot;&gt;");
	});
});

describe("renderReadme: links", () => {
	test("a #fragment link points at the heading's id", () => {
		expect(hrefs("## What it draws\n\nSee [it](#what-it-draws).\n")).toEqual([
			"#readme-what-it-draws",
		]);
	});
	test("a package's GitHub folder or README becomes its page", () => {
		expect(
			hrefs(
				"[a](https://github.com/kevinpeckham/barmark/tree/main/packages/fretboard#readme) " +
					"[b](https://github.com/kevinpeckham/barmark/tree/main/packages/render) " +
					"[c](https://github.com/kevinpeckham/barmark/blob/main/packages/midi/README.md#export)\n",
			),
		).toEqual(["/packages/fretboard", "/packages/render", "/packages/midi#readme-export"]);
	});
	test("a sibling package's folder or README, written relative, becomes its page", () => {
		expect(
			hrefs(
				"[a](../render/) [b](../render/README.md#options-and-attributes) [c](../engraver/README.md#limits)\n",
			),
		).toEqual([
			"/packages/render",
			"/packages/render#readme-options-and-attributes",
			"/packages/engraver#readme-limits",
		]);
	});
	test("a package's npm page becomes its page", () => {
		expect(
			hrefs(
				"[a](https://www.npmjs.com/package/@barmark/cli) [b](https://www.npmjs.com/package/barmark)\n",
			),
		).toEqual(["/packages/cli", "/packages/barmark"]);
	});
	test("barmark.dev links become site-relative", () => {
		expect(
			hrefs(
				"[a](https://barmark.dev) [b](https://www.barmark.dev) [c](https://www.barmark.dev/syntax#bars)\n",
			),
		).toEqual(["/", "/", "/syntax#bars"]);
	});
	test("any other absolute link is kept", () => {
		const links = [
			"https://www.verovio.org",
			"https://github.com/kevinpeckham/barmark",
			"https://github.com/kevinpeckham/barmark/blob/main/docs/grammar-v0.1-draft.md",
			"https://github.com/kevinpeckham/barmark/releases?q=cli-v",
			"https://www.npmjs.com/package/left-pad",
		];
		expect(hrefs(`${links.map((l) => `[x](${l})`).join(" ")}\n`)).toEqual(links);
	});
	test("a relative file resolves against the package's folder at its release tag", () => {
		expect(
			hrefs(
				"[a](CHANGELOG.md) [b](./LICENSE) [c](../engraver/NOTICE.md) [d](../../docs/grammar-v0.1-draft.md#bars)\n",
			),
		).toEqual([
			`${blob}/packages/score/CHANGELOG.md`,
			`${blob}/packages/score/LICENSE`,
			`${blob}/packages/engraver/NOTICE.md`,
			`${blob}/docs/grammar-v0.1-draft.md#bars`,
		]);
	});
	test("a relative folder resolves to GitHub's tree view at the tag", () => {
		expect(hrefs("[a](../../examples/)\n")).toEqual([
			"https://github.com/kevinpeckham/barmark/tree/score-v0.11.0/examples/",
		]);
	});
	test("the parser's tag is barmark-v<version>", () => {
		expect(hrefs("[a](LICENSE)\n", BARMARK)).toEqual([
			"https://github.com/kevinpeckham/barmark/blob/barmark-v0.29.0/packages/barmark/LICENSE",
		]);
	});
	test("a link's text is rendered, and a link's own attribute is escaped", () => {
		const d = doc('[`code` text](https://example.com/?a=1&b="2")\n');
		const a = d.querySelector("a");
		expect(a?.innerHTML).toBe("<code>code</code> text");
		expect(a?.getAttribute("href")).toBe('https://example.com/?a=1&b="2"');
	});
	test("an image resolves to GitHub's raw file at the tag", () => {
		const img = doc("![The grid](docs/grid.png)\n").querySelector("img");
		expect(img?.getAttribute("src")).toBe(
			"https://raw.githubusercontent.com/kevinpeckham/barmark/score-v0.11.0/packages/score/docs/grid.png",
		);
		expect(img?.getAttribute("alt")).toBe("The grid");
	});
});

describe("renderReadme: wide blocks scroll inside the page", () => {
	test("a table is wrapped in a scrolling box a keyboard can reach", () => {
		const d = doc("| A | B |\n| - | - |\n| 1 | 2 |\n");
		const box = d.querySelector("table")?.parentElement;
		expect(box?.classList.contains("readme-scroll")).toBe(true);
		expect(box?.getAttribute("tabindex")).toBe("0");
		expect(d.querySelectorAll("td")).toHaveLength(2);
	});
	test("a code block scrolls itself and a keyboard can reach it", () => {
		const pre = doc("```ts\nconst x = 1;\n```\n").querySelector("pre");
		expect(pre?.classList.contains("readme-scroll")).toBe(true);
		expect(pre?.getAttribute("tabindex")).toBe("0");
		expect(pre?.querySelector("code")?.textContent).toBe("const x = 1;");
	});
});
