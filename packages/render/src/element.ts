/**
 * `<barmark-chart>`: renders itself from its `text` property, a `src` URL
 * or a child `<script type="text/barmark">`, and again whenever one
 * changes. A shadow root rendered on the server is reused. Importing this
 * module registers the element (once) and the font (once per document).
 */

import { NUMERALS } from "./chord.js";
import { FONT_FAMILY, fontFaceCss } from "./font.js";
import {
	type Columns,
	loadErrorContent,
	type RenderOptions,
	shadowContent,
	THEMES,
} from "./html.js";
import { lineNeighbour } from "./rove.js";

type Attributes = {
	getAttribute(name: string): string | null;
	hasAttribute(name: string): boolean;
};

const HANDS = ["left", "right"] as const;

/** `bar-numbers`: "off" hides them, "played" counts in play order, anything else (none included) counts down the page. */
const barNumbersOf = (value: string | null): boolean | "played" =>
	value === "played" ? "played" : value !== "off";

export function optionsFromAttributes(el: Attributes): RenderOptions {
	const theme = el.getAttribute("theme");
	const numerals = NUMERALS.find((n) => n === el.getAttribute("numerals"));
	// Not `part`: that global attribute names an element for ::part() styling.
	const part = el.getAttribute("show-part");
	const diagrams = el.getAttribute("chord-diagrams") === "guitar";
	const hand = HANDS.find((h) => h === el.getAttribute("diagram-hand"));
	return {
		theme: THEMES.find((t) => t === theme) ?? "auto",
		barNumbers: barNumbersOf(el.getAttribute("bar-numbers")),
		rehearsalLetters: el.hasAttribute("rehearsal-letters"),
		wrap: el.getAttribute("wrap") !== "off",
		// Only "off" hides the melody; anything else, or none, leaves it unset.
		...(el.getAttribute("melody") === "off" ? { melody: false } : {}),
		...(numerals ? { numerals } : {}),
		...(part ? { part } : {}),
		...(diagrams ? { chordDiagrams: "guitar" as const } : {}),
		...(hand ? { diagramHand: hand } : {}),
		// Only "row" changes the layout; anything else, or none, keeps the shared columns.
		...(el.getAttribute("columns") === "row" ? { columns: "row" as const } : {}),
		...(el.hasAttribute("chord-notes") ? { chordNotes: true } : {}),
	};
}

export type ChartSource = "text" | "src" | "script" | "none";

/** What a chart draws: its `text` while that is a string, else `src`, else its script child. */
export function chartSource(from: {
	text: string | null;
	src: string;
	script: boolean;
}): ChartSource {
	if (from.text !== null) return "text";
	if (from.src) return "src";
	return from.script ? "script" : "none";
}

/** Chart text from a script element: blank edges and common indentation removed. */
export function inlineChartText(text: string): string {
	const lines = text.replace(/^\s*\n|\n\s*$/g, "").split("\n");
	const indents = lines.filter((l) => l.trim()).map((l) => /^[ \t]*/.exec(l)?.[0].length ?? 0);
	// A loop: a spread of every line's indent overflows the stack on a long chart.
	const cut = indents.reduce((a, b) => Math.min(a, b), Number.POSITIVE_INFINITY);
	return lines.map((l) => l.slice(Number.isFinite(cut) ? cut : 0).trimEnd()).join("\n");
}

function registerFont(doc: Document): void {
	if (doc.querySelector("style[data-barmark-font]")) return;
	const style = doc.createElement("style");
	style.dataset.barmarkFont = FONT_FAMILY;
	style.textContent = fontFaceCss(new URL("../fonts/Edwin-Roman.otf", import.meta.url).href);
	doc.head.append(style);
}

async function fetchText(src: string): Promise<string> {
	const response = await fetch(src);
	if (!response.ok) throw new Error(`${response.status} ${response.statusText}`.trim());
	return response.text();
}

/** The chord with notes an event reached inside the shadow root, or null. */
const notedIn = (target: EventTarget | null) =>
	(target as Element | null)?.closest?.(".bm-noted") ?? null;

/** Marks a chart quiet: its chord notes hidden, until focus moves or the pointer comes to another chord. */
const quiet = (host: Element, on: boolean) =>
	host.shadowRoot?.querySelector(".bm-chart")?.toggleAttribute("data-quiet", on);

/** A chart's bars with chord notes, in order: each takes focus (`tabindex`, 0 or -1). */
const notedBars = (host: Element) => [
	...(host.shadowRoot?.querySelectorAll<HTMLElement>(".bm-bar[tabindex]") ?? []),
];

/** Each chart's stop: the place, among its noted bars, of the one that last had focus. */
const stops = new WeakMap<Element, number>();

/**
 * Makes a chart's noted bars one tab stop (a roving tabindex): the bar with
 * focus, else the one that last had it, by its place (the last bar if there
 * are fewer now), else the first, takes 0 and every other -1. Run on each
 * focus in and after each drawing.
 */
function rove(host: Element): void {
	const bars = notedBars(host);
	const focused = bars.indexOf(host.shadowRoot?.activeElement as HTMLElement);
	if (focused >= 0) stops.set(host, focused);
	const stop = Math.min(stops.get(host) ?? 0, bars.length - 1);
	bars.forEach((bar, i) => {
		bar.tabIndex = i === stop ? 0 : -1;
	});
}

/** Where a key moves focus among `bars` from the `i`th, or -1 if it is not one of ours. */
function moveTo(key: string, bars: HTMLElement[], i: number): number {
	if (key === "ArrowDown" || key === "ArrowUp")
		return lineNeighbour(
			bars.map((bar) => bar.getBoundingClientRect()),
			i,
			key === "ArrowDown",
		);
	return { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: bars.length - 1 }[key] ?? -1;
}

/**
 * With a noted bar focused and no modifier held: Right and Left go to the next
 * and previous noted bar, Down and Up to the nearest on the line below and
 * above, Home and End to the first and last. The key's default is prevented
 * only when focus moves, so at an edge the page still scrolls.
 */
function onArrow(host: Element) {
	return (e: KeyboardEvent) => {
		if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
		const bars = notedBars(host);
		const i = bars.indexOf(host.shadowRoot?.activeElement as HTMLElement);
		const to = i < 0 ? -1 : moveTo(e.key, bars, i);
		if (to === i || !bars[to]) return;
		e.preventDefault();
		bars[to].focus();
	};
}

/**
 * Escape hides the chord notes shown (WCAG 1.4.13, dismissible) and moves
 * nothing: the chart is quiet until focus moves, or the pointer comes to a
 * chord it was not on. A focused bar's Escape reaches the host whatever
 * shadow roots hold it; a pointed-at chord's reaches only the document, so
 * that one asks whether the host is under the pointer. The noted bars are
 * one tab stop, moved through with the arrow keys (`rove`, `onArrow`).
 * Returns what stops it all, and gives every noted bar its stop back.
 */
function listenForNotes(host: HTMLElement): () => void {
	const stop = new AbortController();
	const on = { signal: stop.signal };
	const onEscape = (focused: boolean) => (e: KeyboardEvent) => {
		if (e.key === "Escape" && (focused || host.matches(":hover"))) quiet(host, true);
	};
	host.addEventListener("keydown", onEscape(true), on);
	host.addEventListener("keydown", onArrow(host), on);
	host.ownerDocument.addEventListener("keydown", onEscape(false), on);
	// Focus moving from bar to bar stays inside the shadow root, where the host never
	// hears it (the retargeted event is not dispatched there), so the root listens too:
	// now, if it is there (focus may be inside it already), and on a focus in, when a
	// root made since then is; adding it again is a no-op. A bar given focus (a key,
	// a tap, a click) becomes the stop.
	const shown = () => {
		quiet(host, false);
		rove(host);
	};
	const inRoot = () => host.shadowRoot?.addEventListener("focusin", shown, on);
	inRoot();
	host.addEventListener(
		"focusin",
		() => {
			shown();
			inRoot();
		},
		on,
	);
	// The chord last pointed at: moving within it keeps the notes hidden, coming to another (or back) shows them.
	let last: Element | null = null;
	host.addEventListener(
		"pointerover",
		(e) => {
			const at = notedIn(e.composedPath()[0] ?? null);
			if (at !== last && at) quiet(host, false);
			last = at;
		},
		on,
	);
	host.addEventListener("pointerleave", () => (last = null), on);
	rove(host);
	// Defined before its markup is parsed (an async script, a page still streaming), the chart's
	// shadow root arrives afterwards, bar by bar: once the page is parsed, one stop again.
	const doc = host.ownerDocument;
	if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", () => rove(host), on);
	return () => {
		stop.abort();
		for (const bar of notedBars(host)) bar.tabIndex = 0;
	};
}

/**
 * Listens for chord notes only while the element has `chord-notes` and is in
 * a document, so one without it behaves as if the feature did not exist.
 * Takes what stops the current listening (null for none) and returns the new
 * one. Called again while listening (after a drawing), it makes the noted
 * bars one tab stop again. For `<barmark-chart>` and `@barmark/score`'s element.
 */
export function syncChordNotes(host: HTMLElement, stop: (() => void) | null): (() => void) | null {
	const wanted = host.isConnected && host.hasAttribute("chord-notes");
	if (stop && wanted) rove(host);
	if (wanted === (stop !== null)) return stop;
	stop?.();
	return wanted ? listenForNotes(host) : null;
}

const SCROLL_NAMES = ["tabindex", "role", "aria-label", "aria-description"];

/**
 * A chart that scrolls sideways inside its box (a system wider than the box,
 * or a browser without the wrap's CSS) becomes a named, focusable group, so
 * a keyboard can reach and scroll it (WCAG 2.1.1): named for its title and
 * "chord chart", with "scrolls sideways" as its description
 * (`aria-description`, which costs no element in the chart). One that fits is neither a tab stop nor named, and
 * the server's markup never is; one that stops scrolling while it has the
 * focus keeps it, out of the tab order, until it loses it. Checked when the
 * observer first reports and whenever the chart or a grid in it changes size
 * (a font arriving resizes the grids). Returns what stops watching.
 */
function watchScroll(root: ShadowRoot): () => void {
	const chart = root.querySelector<HTMLElement>(".bm-chart");
	if (!chart || typeof ResizeObserver === "undefined") return () => {};
	const title = chart.querySelector(".bm-title")?.textContent?.trim();
	let scrolls = false;
	const unname = () => SCROLL_NAMES.map((name) => chart.removeAttribute(name));
	// Taken off when the watching stops: a chart watched again (put back in a page) would keep this
	// one, with its `scrolls` as it was, beside the new.
	const blurred = (event: Event) => event.target === chart && !scrolls && unname();
	chart.addEventListener("focusout", blurred);
	const update = () => {
		scrolls =
			chart.scrollWidth > chart.clientWidth + 1 &&
			/auto|scroll/.test(getComputedStyle(chart).overflowX);
		if (scrolls) {
			chart.tabIndex = 0;
			chart.setAttribute("role", "group");
			chart.setAttribute("aria-label", title ? `${title}, chord chart` : "Chord chart");
			chart.setAttribute("aria-description", "scrolls sideways");
		} else if (root.activeElement === chart) chart.tabIndex = -1;
		else unname();
	};
	const resized = new ResizeObserver(update);
	for (const box of [chart, ...chart.querySelectorAll(".bm-grid")]) resized.observe(box);
	return () => {
		resized.disconnect();
		chart.removeEventListener("focusout", blurred);
	};
}

function defineElement(): void {
	class BarmarkChart extends HTMLElement {
		static observedAttributes = [
			"src",
			"theme",
			"bar-numbers",
			"rehearsal-letters",
			"numerals",
			"wrap",
			"melody",
			"show-part",
			"columns",
			"chord-diagrams",
			"diagram-hand",
			"chord-notes",
		];
		#observer = new MutationObserver(() => this.#schedule());
		#renders = 0;
		#scheduled = false;
		/** The text fetched for `src`, kept so a change of options does not fetch again. */
		#fetched: { src: string; text: Promise<string> } | null = null;
		#text: string | null = null;

		#notes: (() => void) | null = null;
		#scroll: (() => void) | null = null;

		/** Watches the chart drawn now for sideways scrolling (none once disconnected), and stops watching the one before. */
		#watch() {
			this.#scroll?.();
			this.#scroll = this.shadowRoot && this.isConnected ? watchScroll(this.shadowRoot) : null;
		}

		connectedCallback() {
			this.#notes = syncChordNotes(this, this.#notes);
			// Text set before the element was defined landed on the instance: route it through the setter.
			if (Object.hasOwn(this, "text")) {
				const text = (this as { text?: string | null }).text ?? null;
				delete (this as { text?: string | null }).text;
				this.text = text;
			}
			registerFont(this.ownerDocument);
			this.#observer.observe(this, { childList: true, subtree: true, characterData: true });
			this.#watch();
			this.#schedule();
		}
		disconnectedCallback() {
			this.#observer.disconnect();
			this.#watch();
			this.#notes = syncChordNotes(this, this.#notes);
		}
		attributeChangedCallback() {
			this.#notes = syncChordNotes(this, this.#notes);
			if (this.isConnected) this.#schedule();
		}

		/** Chart text to draw; while it is a string it wins over `src` and a script child. */
		get text(): string | null {
			return this.#text;
		}
		set text(v: string | null) {
			this.#text = v === null || v === undefined ? null : String(v);
			if (this.isConnected) this.#schedule();
		}
		get src() {
			return this.getAttribute("src") ?? "";
		}
		set src(v: string) {
			this.setAttribute("src", v);
		}
		get theme() {
			return optionsFromAttributes(this).theme ?? "auto";
		}
		set theme(v: string) {
			this.setAttribute("theme", v);
		}
		/** true for the bars counted down the page, "played" for numbers in play order, false for none (set `false`, `"off"` or any falsy value). */
		get barNumbers(): boolean | "played" {
			return barNumbersOf(this.getAttribute("bar-numbers"));
		}
		set barNumbers(v: boolean | "played" | "off") {
			if (v === "played") this.setAttribute("bar-numbers", "played");
			else if (v && v !== "off") this.removeAttribute("bar-numbers");
			else this.setAttribute("bar-numbers", "off");
		}
		get wrap() {
			return optionsFromAttributes(this).wrap ?? true;
		}
		set wrap(v: boolean) {
			if (v) this.removeAttribute("wrap");
			else this.setAttribute("wrap", "off");
		}
		get melody() {
			return optionsFromAttributes(this).melody ?? true;
		}
		set melody(v: boolean) {
			if (v) this.removeAttribute("melody");
			else this.setAttribute("melody", "off");
		}
		get rehearsalLetters() {
			return this.hasAttribute("rehearsal-letters");
		}
		set rehearsalLetters(v: boolean) {
			this.toggleAttribute("rehearsal-letters", v);
		}
		/** "nashville", "roman", or null for chord names. */
		get numerals() {
			return optionsFromAttributes(this).numerals ?? null;
		}
		set numerals(v: string | null) {
			if (v === null) this.removeAttribute("numerals");
			else this.setAttribute("numerals", v);
		}

		/** "row" when each row sizes its own columns; "shared", the default, otherwise. */
		get columns(): Columns {
			return optionsFromAttributes(this).columns ?? "shared";
		}
		set columns(v: string) {
			if (v === "row") this.setAttribute("columns", "row");
			else this.removeAttribute("columns");
		}

		/** "guitar" when the chart draws its chords as guitar diagrams, else null. */
		get chordDiagrams() {
			return optionsFromAttributes(this).chordDiagrams ?? null;
		}
		set chordDiagrams(v: string | null) {
			if (v === null) this.removeAttribute("chord-diagrams");
			else this.setAttribute("chord-diagrams", v);
		}

		/** "left" when the diagrams are drawn for a left hand; "right", the default, otherwise. */
		get diagramHand() {
			return optionsFromAttributes(this).diagramHand ?? "right";
		}
		set diagramHand(v: string) {
			if (v === "left") this.setAttribute("diagram-hand", "left");
			else this.removeAttribute("diagram-hand");
		}

		/** Whether a chord's notes show when it is pointed at or its bar has focus. */
		get chordNotes() {
			return this.hasAttribute("chord-notes");
		}
		set chordNotes(v: boolean) {
			this.toggleAttribute("chord-notes", v);
		}

		/** The label of the part to draw on its own, or null for the whole chart. */
		get showPart() {
			return this.getAttribute("show-part");
		}
		set showPart(v: string | null) {
			if (v === null) this.removeAttribute("show-part");
			else this.setAttribute("show-part", v);
		}

		/** Every change in one task (an upgrade sets each attribute in turn) renders once. */
		#schedule() {
			if (this.#scheduled) return;
			this.#scheduled = true;
			queueMicrotask(() => {
				this.#scheduled = false;
				void this.#render();
			});
		}

		async #render() {
			const script = this.querySelector('script[type="text/barmark"]');
			const options = optionsFromAttributes(this);
			const source = chartSource({ text: this.#text, src: this.src, script: script !== null });
			// With no source of its own, a server-rendered chart keeps its music and takes the options it can.
			if (source === "none") return this.#restyle(options);
			const render = ++this.#renders;
			const content = await this.#content(source, script, options);
			if (render !== this.#renders) return;
			const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
			// A bar with focus keeps it through the new drawing (a new theme, say): the same bar, by its
			// place among the bars that take the focus (the chart itself is one only while it scrolls).
			const stops = () => [...root.querySelectorAll<HTMLElement>(".bm-bar[tabindex]")];
			const focused = stops().indexOf(root.activeElement as HTMLElement);
			root.innerHTML = content;
			this.#watch();
			this.#notes = syncChordNotes(this, this.#notes);
			if (focused >= 0) stops()[focused]?.focus();
		}

		async #content(
			source: ChartSource,
			script: Element | null,
			options: RenderOptions,
		): Promise<string> {
			if (source === "text") return shadowContent(this.#text ?? "", options);
			if (source !== "src")
				return shadowContent(inlineChartText(script?.textContent ?? ""), options);
			try {
				return shadowContent(await this.#fetch(this.src), options);
			} catch (e) {
				this.#fetched = null;
				return loadErrorContent(`Could not load ${this.src}: ${(e as Error).message}`, options);
			}
		}

		#fetch(src: string): Promise<string> {
			if (this.#fetched?.src !== src) this.#fetched = { src, text: fetchText(src) };
			return this.#fetched.text;
		}

		#restyle(options: RenderOptions): void {
			const chart = this.shadowRoot?.querySelector(".bm-chart");
			chart?.setAttribute("data-theme", options.theme ?? "auto");
			// Written or played numbers are the music's: shown again, they are the ones drawn.
			const played = chart?.getAttribute("style")?.includes("--bm-played") === true;
			if (options.barNumbers === false) chart?.setAttribute("data-bar-numbers", "off");
			else if (played) chart?.setAttribute("data-bar-numbers", "played");
			else chart?.removeAttribute("data-bar-numbers");
			if (options.wrap === false) chart?.setAttribute("data-wrap", "off");
			else chart?.removeAttribute("data-wrap");
			// data-fit keeps the estimate the chart was drawn with: a shared one wraps a "row" section a little early.
			if (options.columns === "row") chart?.setAttribute("data-columns", "row");
			else chart?.removeAttribute("data-columns");
		}
	}
	customElements.define("barmark-chart", BarmarkChart);
}

if (typeof customElements !== "undefined" && !customElements.get("barmark-chart")) defineElement();
