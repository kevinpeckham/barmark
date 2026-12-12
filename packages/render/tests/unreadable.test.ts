import { describe, expect, test } from "bun:test";
import type { Slot } from "barmark";
import { parseHTML } from "linkedom";
import { layoutChart, renderChartUnwrapped } from "../src/index.js";
import { speakSlot } from "../src/speech.js";

// An unreadable slot keeps its bar as unknown harmony with the author's text
// (grammar principle 4, Kevin 2026-11-10); the renderer draws that text
// where it would draw ?, and never reads it as music.

const doc = (html: string) =>
	parseHTML(`<!doctype html><html><body>${html}</body></html>`).document;

describe("an unreadable slot is drawn as written", () => {
	const message = 'CM7: "M" is one shifted letter from "m"; write maj';
	test("a line whose only errors are unreadable slots draws as a row", () => {
		const d = doc(renderChartUnwrapped("| C | CM7 |\n| D |\n"));
		expect(d.querySelector(".bm-error")).toBeNull();
		expect(d.querySelectorAll(".bm-row")).toHaveLength(2);
		const unread = d.querySelector(".bm-unread");
		expect(unread?.textContent).toBe("CM7");
		expect(unread?.classList.contains("bm-unknown")).toBe(true);
		expect(unread?.getAttribute("part")).toBe("unread");
		expect(unread?.getAttribute("title")).toBe(message);
	});
	test("the bar's spoken name reads the slot and its error", () => {
		const d = doc(renderChartUnwrapped("| C | CM7 |\n"));
		const said = [...d.querySelectorAll(".bm-bar .bm-sr")].map((e) => e.textContent);
		expect(said[1]).toBe(`bar 2: unreadable: CM7, error: ${message}`);
	});
	test("a % copying it draws its text, not ?, and not as an error", () => {
		const d = doc(renderChartUnwrapped("| C | CM7 |\n| % |\n"));
		const unknown = [...d.querySelectorAll(".bm-unknown")].map((e) => e.textContent);
		expect(unknown).toEqual(["CM7", "CM7"]);
		expect(d.querySelectorAll(".bm-unread")).toHaveLength(1);
	});
	test("each unreadable slot carries its own message, in a group too", () => {
		const d = doc(renderChartUnwrapped("| H7 C_CM7 |\n"));
		const unread = [...d.querySelectorAll(".bm-unread")];
		expect(unread.map((e) => e.textContent)).toEqual(["H7", "CM7"]);
		expect(unread.map((e) => e.getAttribute("title"))).toEqual([
			'H7: German "H" is ambiguous; write B',
			message,
		]);
	});
	test("its text is escaped", () => {
		const html = renderChartUnwrapped("| C | <<<C&D |\n| % |\n");
		expect(html).toContain(">&lt;&lt;&lt;C&amp;D</span>");
		expect(html).not.toContain("<<<C&D</span>");
	});
	test("a line with any other error still draws as the error box", () => {
		const d = doc(renderChartUnwrapped("| / CM7 |\n| D :| A |\n"));
		expect([...d.querySelectorAll(".bm-error code")].map((e) => e.textContent)).toEqual([
			"| / CM7 |",
			"| D :| A |",
		]);
		expect(d.querySelector(".bm-unread")).toBeNull();
	});
	test("in a system, the line draws with the others", () => {
		const chart = "part: Gtr = Guitar\npart: Pno = Piano\nGtr | G | C |\nPno | G | CM7 |\n";
		const d = doc(renderChartUnwrapped(chart));
		expect(d.querySelector(".bm-error")).toBeNull();
		expect(d.querySelectorAll(".bm-system .bm-row")).toHaveLength(2);
		expect(d.querySelector(".bm-unread")?.textContent).toBe("CM7");
	});
	test("the model carries each bar's messages", () => {
		const block = layoutChart("| C | CM7 |\n").blocks[0];
		const row = block?.items[0];
		const cells = row?.kind === "row" ? row.cells : [];
		expect(cells.map((c) => (c.kind === "slots" ? c.unread : undefined))).toEqual([
			undefined,
			[message],
		]);
	});
	test("the diagnostics list still names the error", () => {
		const d = doc(renderChartUnwrapped("| CM7 |\n", { diagnostics: true }));
		expect(d.querySelector(".bm-diagnostics")?.textContent).toContain(message);
	});
	test("a written ? is still drawn as ?, not as an error", () => {
		const d = doc(renderChartUnwrapped("| C | ? |\n"));
		expect(d.querySelector(".bm-unknown")?.textContent).toBe("?");
		expect(d.querySelector(".bm-unread")).toBeNull();
	});
});

describe("an unreadable slot is spoken as unreadable, with its text", () => {
	test("speech", () => {
		const unread: Slot = { kind: "unknown", text: "CM7" };
		expect(speakSlot(unread)).toBe("unreadable: CM7");
		expect(speakSlot({ kind: "unknown" })).toBe("unknown chord");
		expect(speakSlot({ kind: "unknown", text: "CM7", dotted: true })).toBe(
			"unreadable: CM7 dotted",
		);
	});
});

// A long unreadable token is drawn shortened (2026-12-12): each `%` and each
// replay draws its slot again, so a token of 100,000 characters copied 5,000
// times asked for a billion characters of HTML. The model keeps the text whole.
describe("a long unreadable token is drawn shortened", () => {
	const z = (n: number) => `Q${"z".repeat(n - 1)}`;
	const shown = `${z(64)}…`;
	const root = "a chord starts with a root A–G";
	test("its text and a copy's: the first 64 characters and …; its message: the first 256", () => {
		const d = doc(renderChartUnwrapped(`| ${z(1000)} |\n| % |\n`));
		expect([...d.querySelectorAll(".bm-unknown")].map((e) => e.textContent)).toEqual([
			shown,
			shown,
		]);
		expect(d.querySelector(".bm-unread")?.getAttribute("title")).toBe(`${z(256)}…`);
		const said = [...d.querySelectorAll(".bm-bar .bm-sr")].map((e) => e.textContent);
		expect(said).toEqual([
			`bar 1: unreadable: ${shown}, error: ${z(256)}…`,
			`bar 2: unreadable: ${shown}`,
		]);
	});
	test("a token of 64 characters is drawn whole, and a message of 256", () => {
		const d = doc(renderChartUnwrapped(`| ${z(64)} |\n| % |\n`));
		expect([...d.querySelectorAll(".bm-unknown")].map((e) => e.textContent)).toEqual([
			z(64),
			z(64),
		]);
		expect(d.querySelector(".bm-unread")?.getAttribute("title")).toBe(`${z(64)}: ${root}`);
		const message = `${z(256 - root.length - 2)}: ${root}`;
		const whole = doc(renderChartUnwrapped(`| ${z(256 - root.length - 2)} |\n`));
		expect(whole.querySelector(".bm-unread")?.getAttribute("title")).toBe(message);
	});
	test("the cut never leaves half a character or a letter without its accent", () => {
		const d = (token: string) =>
			doc(renderChartUnwrapped(`| ${token} |\n`)).querySelector(".bm-unread")?.textContent;
		expect(d(`${z(63)}😀${"z".repeat(10)}`)).toBe(`${z(63)}…`);
		expect(d(`${z(63)}e\u0301${"z".repeat(10)}`)).toBe(`${z(63)}…`);
		expect(d(`${z(64)}\u0301${"z".repeat(10)}`)).toBe(`${z(63)}…`);
	});
	/** How long the HTML of a section holding `bar`, copied by 20 `%` and drawn again by 20 replays, is. */
	const drawn = (bar: (n: number) => string, n: number) =>
		renderChartUnwrapped(`## A\n| ${bar(n)} |\n${"| % |\n".repeat(20)}\n${"## A\n".repeat(20)}`)
			.length;
	const set = (n: number) => `{${"C4 ".repeat(n)}Qq}`;
	const shapes: Record<string, (n: number) => string> = {
		"a token": (n) => z(n),
		"a note set with spaces and a syllable": (n) => `${set(n)}:la`,
		"a chord with a long voicing": (n) => `C${set(n)}`,
		"a pushed note set": (n) => `<${set(n)}`,
		"a note set after a ?": (n) => `? ${set(n)}`,
		"two long tokens": (n) => `${z(n)} H${"z".repeat(n)}`,
	};
	for (const [shape, bar] of Object.entries(shapes))
		test(`the HTML doesn't grow with ${shape}, copies and replays included`, () => {
			expect(drawn(bar, 10_000)).toBe(drawn(bar, 1_000));
		});
});

// A line with an error is drawn as written, and a replay draws it again: its
// text past 1,024 characters, and its messages together past 1,024, draw as
// their first 1,024 and "…" (2026-12-12). The longest bar line in the
// repository's charts is 287 characters.
describe("a long line with an error is drawn shortened", () => {
	const line = (n: number) => `| C | | ${"z".repeat(n - 10)} |`;
	const box = (text: string) => doc(renderChartUnwrapped(text)).querySelector(".bm-error");
	test("its text: the first 1,024 characters and …", () => {
		expect(line(5000)).toHaveLength(5000);
		expect(box(`${line(5000)}\n`)?.querySelector("code")?.textContent).toBe(
			`${line(5000).slice(0, 1024)}…`,
		);
	});
	test("a line of 1,024 characters is drawn whole", () => {
		expect(box(`${line(1024)}\n`)?.querySelector("code")?.textContent).toBe(line(1024));
	});
	test("its messages, together, past 1,024 characters, in its title and what is said", () => {
		// The parser lists 20 problems a line at most, but one can quote a long token.
		const long = box(`| C | | Q${"z".repeat(5000)} |\n`);
		const messages = `an empty cell; use / to hold or % to repeat; Q${"z".repeat(5000)}`;
		expect(long?.getAttribute("title")).toBe(`${messages.slice(0, 1024)}…`);
		expect(long?.querySelector(".bm-sr")?.textContent).toBe(`Error: ${messages.slice(0, 1024)}…`);
	});
	test("the HTML doesn't grow with the line, replays included", () => {
		const drawn = (n: number) =>
			renderChartUnwrapped(`## A\n${line(n)}\n| C |\n\n${"## A\n".repeat(20)}`).length;
		expect(drawn(100_000)).toBe(drawn(10_000));
	});
});
