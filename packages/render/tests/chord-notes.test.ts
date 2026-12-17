import { describe, expect, test } from "bun:test";
import { transposeChart } from "barmark";
import { parseHTML } from "linkedom";
import { optionsFromAttributes } from "../src/element.js";
import { type RenderOptions, renderChart, renderChartUnwrapped, stylesheet } from "../src/index.js";
import { CHORD_NOTES_CSS, SYSTEM_WRAP_CSS } from "../src/styles.js";
import { AMAZING_GRACE, EXAMPLE } from "./fixtures.js";

const doc = (html: string) =>
	parseHTML(`<!doctype html><html><body>${html}</body></html>`).document;
const on: RenderOptions = { chordNotes: true };
const bars = (text: string, options: RenderOptions = on) => [
	...doc(renderChartUnwrapped(text, options)).querySelectorAll(".bm-bar"),
];
/** Each bar's description, as a screen reader is given it: the text of the element its aria-describedby names. */
const descriptions = (text: string, options: RenderOptions = on) => {
	const d = doc(renderChartUnwrapped(text, options));
	return [...d.querySelectorAll(".bm-bar")].map((bar) => {
		const id = bar.getAttribute("aria-describedby");
		return id === null ? null : (d.getElementById(id)?.textContent ?? "(missing)");
	});
};
/** The notes each chord shows on hover, in order. */
const hovered = (text: string, options: RenderOptions = on) =>
	[...doc(renderChartUnwrapped(text, options)).querySelectorAll(".bm-noted .bm-cn")].map(
		(n) => n.textContent,
	);

describe("chordNotes off (the default)", () => {
	test("draws exactly as before: no option, false, or anything falsy", () => {
		for (const text of [EXAMPLE, AMAZING_GRACE, "| C7 / F/A G | % | N.C. |"]) {
			const plain = renderChart(text);
			expect(renderChart(text, { chordNotes: false })).toBe(plain);
			// The markup, without the stylesheet (which holds the rules for any chart).
			const markup = renderChartUnwrapped(text, { chordNotes: false });
			expect(markup).toBe(renderChartUnwrapped(text));
			expect(markup).not.toMatch(/tabindex|aria-describedby|bm-noted|bm-cn|bm-bar-notes/);
			expect(plain).not.toContain("chord-notes");
		}
	});
});

describe("chordNotes on: which bars and chords", () => {
	test("a bar with a chord symbol is one tab stop, a group described by its notes", () => {
		const [bar] = bars("| C7 / F/A G |");
		expect(bar?.getAttribute("tabindex")).toBe("0");
		expect(bar?.getAttribute("role")).toBe("group");
		expect(bar?.hasAttribute("aria-describedby")).toBe(true);
	});

	test("holds, N.C., silence, ?, an unreadable slot and note sets give no notes; a bar of only those is no tab stop", () => {
		const text = "| C | / |\n| N.C. | -- |\n| ? | {C4 E4 G4} |\n| {E2} / / / | CM7 |";
		const all = bars(text);
		expect(all.map((b) => b.getAttribute("tabindex"))).toEqual([
			"0",
			null,
			null,
			null,
			null,
			null,
			null,
			null,
		]);
		expect(hovered(text)).toEqual(["C E G"]);
	});

	test("a % drawn as its sign gives none; a % drawn as the bar it copies shows that bar's chords, and gives theirs", () => {
		const unplayed = bars("| Segno | A | To Coda | B | D.S. al Coda |\n| % | Coda | D7 |");
		const sign = unplayed.find((b) => b.querySelector(".bm-simile"));
		expect(sign?.hasAttribute("tabindex")).toBe(false);
		const split =
			"part: Gtr = Guitar\npart: Pno = Piano\n\nGtr | D | D |\nPno | Em | Em |\n| % | / C |\n";
		const tutti = bars(split).find((b) => b.querySelector(".bm-simile"));
		expect(tutti?.hasAttribute("tabindex")).toBe(false);
		expect(descriptions("| C | % |")).toEqual(["C: C, E, G", "C: C, E, G"]);
	});

	test("only bars with chords carry the description; the others are unchanged", () => {
		expect(descriptions("| C | N.C. | / |")).toEqual(["C: C, E, G", null, null]);
	});
});

describe("chordNotes on: the notes are the parser's", () => {
	test("a triad, a seventh, an altered chord, a slash chord: the parser's spelling and order, glyphs for accidentals", () => {
		expect(hovered("| C | Bb7 | C7(b9,#11) | C/E | C/Bb | F#m7(b5) |")).toEqual([
			"C E G",
			"B♭ D F A♭",
			"C E G B♭ D♭ F♯",
			"C E G",
			"C E G B♭",
			"F♯ A C E",
		]);
	});

	test("spoken in words as speech.ts says a chord and a note, in slot order, a repeated chord twice", () => {
		expect(descriptions("| C7 / F/A G | Bb Bb |")).toEqual([
			"C seven: C, E, G, B flat; F over A: F, A, C; G: G, B, D",
			"B flat: B flat, D, F; B flat: B flat, D, F",
		]);
	});

	test("a group's chords and a marked chord count, each in order", () => {
		expect(descriptions("| C_D_E >G |")).toEqual([
			"C: C, E, G; D: D, F sharp, A; E: E, G sharp, B; G: G, B, D",
		]);
	});

	test("a transposed chart shows the transposed chord's notes", () => {
		const { text } = transposeChart("key: C\n| C7 | F |", { semitones: 2 });
		expect(hovered(text)).toEqual(["D F♯ A C", "G B D"]);
	});

	test("in a numeral view the notes are still the chord's real notes; the description speaks the degree as the bar does", () => {
		for (const numerals of ["nashville", "roman"] as const) {
			expect(hovered("key: D\n| A7 | Bm |", { chordNotes: true, numerals })).toEqual([
				"A C♯ E G",
				"B D F♯",
			]);
			expect(descriptions("key: D\n| A7 |", { chordNotes: true, numerals })).toEqual([
				"five, A seven: A, C sharp, E, G",
			]);
		}
	});
});

describe("chordNotes on: markup for assistive technology", () => {
	const d = doc(renderChartUnwrapped("| C7 / F/A G |", on));
	const bar = d.querySelector(".bm-bar");

	test("the bar's spoken sentence is unchanged and still first, with an id of its own", () => {
		const plain = doc(renderChartUnwrapped("| C7 / F/A G |")).querySelector(".bm-bar .bm-sr");
		const spoken = bar?.firstElementChild;
		expect(spoken?.outerHTML.replace(/ id="[^"]*"/, "")).toBe(plain?.outerHTML);
		expect(spoken?.id).toBeTruthy();
	});

	test("the bar is a group named by its own spoken sentence and described by its notes", () => {
		const page = doc(renderChartUnwrapped("| C | Am7 |\n| N.C. | G/B |", on));
		const named = [...page.querySelectorAll(".bm-bar[tabindex]")];
		expect(named).toHaveLength(3);
		for (const b of named) {
			expect(b.getAttribute("role")).toBe("group");
			const label = page.getElementById(b.getAttribute("aria-labelledby") ?? "");
			// Its own first child: the sentence a screen reader reads for the bar anyway.
			expect(label === b.firstElementChild).toBe(true);
			expect(label?.className).toBe("bm-sr");
		}
		expect(
			named.map((b) => page.getElementById(b.getAttribute("aria-labelledby") ?? "")?.textContent),
		).toEqual(["bar 1: C", "bar 2: A minor seven", "bar 4: G over B"]);
		// Name and description ids come from the same prefix, and are all different.
		const ids = named.flatMap((b) => [
			b.getAttribute("aria-labelledby") ?? "",
			b.getAttribute("aria-describedby") ?? "",
		]);
		expect(new Set(ids).size).toBe(6);
		// The chart's prefix (`bm-n` and a hash), then the bar's count: `…-0` and `…-0-name`.
		const prefix = (id: string) => id.split("-").slice(0, 3).join("-");
		expect(new Set(ids.map(prefix)).size).toBe(3);
		expect(new Set(ids.map((id) => id.split("-").slice(0, 2).join("-"))).size).toBe(1);
		// A bar with no notes takes no id on its sentence.
		expect(page.querySelectorAll(".bm-sr[id]")).toHaveLength(3);
	});

	test("nothing focusable is inside aria-hidden, and the description is outside it, hidden from reading", () => {
		for (const hidden of d.querySelectorAll('[aria-hidden="true"]'))
			expect(hidden.querySelector("[tabindex]")).toBeNull();
		const id = bar?.getAttribute("aria-describedby") ?? "";
		const description = d.getElementById(id);
		expect(description?.hasAttribute("hidden")).toBe(true);
		expect(description?.closest('[aria-hidden="true"]')).toBeNull();
		expect(description?.parentElement === bar).toBe(true);
	});

	test("the shown notes are aria-hidden: a screen reader hears them once, as the description", () => {
		for (const shown of d.querySelectorAll(".bm-cn, .bm-bar-notes"))
			expect(shown.closest('[aria-hidden="true"]')).not.toBeNull();
	});

	test("every description id is unique in a chart, and two different charts on one page share none", () => {
		const page = doc(
			renderChartUnwrapped("| C | C |\n| G | C |", on) + renderChartUnwrapped("| D | D |", on),
		);
		const ids = [...page.querySelectorAll("[aria-describedby]")].map((e) =>
			e.getAttribute("aria-describedby"),
		);
		expect(ids).toHaveLength(6);
		expect(new Set(ids).size).toBe(6);
	});

	test("the bar's focus box shows each chord with its notes, as drawn", () => {
		const box = bar?.querySelector(".bm-bar-notes");
		expect(box?.getAttribute("aria-hidden")).toBe("true");
		expect([...(box?.querySelectorAll(".bm-cn") ?? [])].map((n) => n.textContent)).toEqual([
			"C E G B♭",
			"F A C",
			"G B D",
		]);
		expect(box?.querySelectorAll(".bm-chord")).toHaveLength(3);
	});

	test("a chord in a bar's later half anchors its label at its right", () => {
		const ends = [...d.querySelectorAll(".bm-noted")].map((n) => n.hasAttribute("data-end"));
		expect(ends).toEqual([false, true, true]);
	});
});

describe("chordNotes: one chart drawn as two parts on one page", () => {
	const CHART = "part: Gtr = Guitar\npart: Pno = Piano\n\nGtr | C | D |\nPno | Am | Bm |\n";
	test("each part's bars have their own ids and are described by their own chords", () => {
		const page = doc(
			renderChartUnwrapped(CHART, { chordNotes: true, part: "Gtr" }) +
				renderChartUnwrapped(CHART, { chordNotes: true, part: "Pno" }),
		);
		const bars = [...page.querySelectorAll("[aria-describedby]")];
		const ids = bars.map((b) => b.getAttribute("aria-describedby"));
		expect(new Set(ids).size).toBe(ids.length);
		// What a browser does: the first element in the page with the id.
		expect(
			bars.map((b) => page.getElementById(b.getAttribute("aria-describedby") ?? "")?.textContent),
		).toEqual(["C: C, E, G", "D: D, F sharp, A", "A minor: A, C, E", "B minor: B, D, F sharp"]);
	});

	test("with the melody left out, a lead sheet's ids differ from the full chart's", () => {
		const lead = "part: Vox = Voice\nVox | C | G |\nVox.Mel | {E4} / / / | {D4} / / / |\n";
		const id = (o: RenderOptions) =>
			doc(renderChartUnwrapped(lead, { chordNotes: true, ...o }))
				.querySelector("[aria-describedby]")
				?.getAttribute("aria-describedby");
		expect(id({})).not.toBe(id({ melody: false }));
	});
});

describe("chordNotes: the element and renderChart agree", () => {
	test("chord-notes is a boolean attribute; renderChart writes it on the element", () => {
		const el = (attrs: Record<string, string>) => ({
			getAttribute: (n: string) => attrs[n] ?? null,
			hasAttribute: (n: string) => n in attrs,
		});
		expect(optionsFromAttributes(el({ "chord-notes": "" })).chordNotes).toBe(true);
		expect("chordNotes" in optionsFromAttributes(el({}))).toBe(false);
		const html = renderChart("| C |", on);
		expect(html.startsWith("<barmark-chart chord-notes>")).toBe(true);
		const options = optionsFromAttributes(
			doc(html).querySelector("barmark-chart") as unknown as Element,
		);
		expect(renderChart("| C |", options)).toBe(html);
	});
});

describe("chordNotes: the stylesheet", () => {
	test("its rules are the stylesheet's last block but the system wrap's, and only they name its classes", () => {
		expect(CHORD_NOTES_CSS).toContain(".bm-cn");
		expect(stylesheet.endsWith(CHORD_NOTES_CSS + SYSTEM_WRAP_CSS)).toBe(true);
		expect(SYSTEM_WRAP_CSS).not.toMatch(/bm-cn|bm-noted|bm-bar-notes|tabindex/);
		expect(stylesheet.slice(0, -(CHORD_NOTES_CSS + SYSTEM_WRAP_CSS).length)).not.toMatch(
			/bm-cn|bm-noted|bm-bar-notes|tabindex/,
		);
	});

	test("nothing is shown in print", () => {
		const print = /@media print\{([^{}]*\{[^{}]*\})+\}/.exec(CHORD_NOTES_CSS)?.[0] ?? "";
		expect(print).toContain(".bm-cn");
		expect(print).toContain(".bm-bar-notes");
		expect(print).toContain("display:none!important");
	});
});
