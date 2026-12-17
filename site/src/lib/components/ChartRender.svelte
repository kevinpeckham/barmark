<script lang="ts">
import { onMount, untrack } from "svelte";
import { chartHtml, type Preload, scoreHtml, type Theme, type View } from "#lib/chart.js";
import { transposed } from "#lib/key.js";

type Numerals = "nashville" | "roman";
type ChartElement = HTMLElement & {
	text: string | null;
	numerals?: Numerals | null;
	chordDiagrams?: "guitar" | null;
	/** A <barmark-score>'s. */
	view?: View;
};

let {
	text,
	label,
	barNumbers = true,
	numerals = null,
	diagrams = false,
	large = false,
	melody = true,
	score = false,
	preload = "none",
	semitones = 0,
	theme = "dark",
	ownSwitch = true,
	view = "grid",
	onviewchange,
}: {
	text: string;
	label?: string;
	barNumbers?: boolean;
	/** Each chord as its degree in its bar's key; null: chord names. */
	numerals?: Numerals | null;
	/**
	 * A strip of guitar chord diagrams under the title, above the first section,
	 * one for each distinct chord; false: none.
	 */
	diagrams?: boolean;
	/**
	 * The strip at the site's large size (`barmark-diagrams-large`, through the
	 * renderer's `::part(diagrams)`); false: the renderer's own size.
	 */
	large?: boolean;
	/**
	 * A lead sheet's melody line in the grid; false leaves it out (its words stay,
	 * under the chords), and a score still engraves it. Read once: the prerendered
	 * element carries `melody="off"`, which it keeps through every re-render.
	 */
	melody?: boolean;
	/** A <barmark-score>, with its Grid / Score switch, rather than a <barmark-chart>. Read once. */
	score?: boolean;
	/**
	 * A score's: when it starts loading Verovio, ahead of the view that needs it. A page
	 * with its own switch (`ownSwitch: false`) raises it to "idle" when the reader reaches
	 * for Score: the element then has no switch of its own to watch.
	 */
	preload?: Preload;
	/** A score's own Grid / Score switch; false: the page draws one and sets `view`. Read once. */
	ownSwitch?: boolean;
	/** Draw the chart this many semitones from its own key; the text itself never changes. */
	semitones?: number;
	/**
	 * The ground the chart is drawn for: the site's dark page, or "light" for a light
	 * panel (dark ink; the panel is the page's own). Read once.
	 */
	theme?: Theme;
	/** A score's view. The page sets it; the element says what it shows through `onviewchange`. */
	view?: View;
	/** A score now shows this view: the reader switched it, or the score could not be drawn and the grid is back. */
	onviewchange?: (view: View) => void;
} = $props();

/** Charts longer than this re-render once typing pauses, not on every key. */
const LONG = 10_000;
const PAUSE_MS = 250;
/** Past this a paste would freeze the tab for seconds: the text stays, the preview stops. */
const MAX = 50_000;
const tooLong = $derived(text.length > MAX);

// The element, chosen once: Verovio stays behind <barmark-score>'s Score switch,
// so importing its element here loads only the grid and the switch.
const asScore = untrack(() => score);
const tag = asScore ? "barmark-score" : "barmark-chart";
const load = () => (asScore ? import("@barmark/score/element") : import("@barmark/render/element"));

/** FNV-1a, 32 bits: which text a chart was drawn from, cheaply. */
const fingerprint = (s: string) => {
	let h = 0x811c9dc5;
	for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
	return (h >>> 0).toString(36);
};
const DRAWN = "drawn ";

// The prerendered chart: computed once, so Svelte never rewrites it. From
// then on the element draws, from its text property.
let rendered = untrack(() => text);
let moved = untrack(() => semitones);
// Hydration keeps the server's markup, which may be of other text than `text`
// is by now: an edit made in the source before the script ran reaches `text`
// while the page hydrates. So the markup says what it was drawn from.
const start = transposed(rendered, moved);
const drawnFrom = fingerprint(start);
// A paste too long to preview, made before the script ran, reaches `text` the
// same way: it is never drawn, here or on mount. Svelte does not repair an
// {@html} that differs from the server's, so the server's chart stays, hidden,
// until the text is short enough for the effect below to draw it.
const startsTooLong = untrack(() => tooLong);
const initial = `<!--${DRAWN}${drawnFrom}-->${
	startsTooLong
		? ""
		: (asScore ? scoreHtml : chartHtml)(
				start,
				untrack(() => ({
					barNumbers,
					preload,
					chordDiagrams: diagrams,
					melody,
					view,
					theme,
					ownSwitch,
				})),
			)
}`;
const look = untrack(() => (theme === "light" ? "barmark-look-light" : "barmark-look"));
let host: HTMLDivElement;

const chart = () => host.querySelector(tag) as ChartElement;

const draw = () => {
	chart().text = transposed(rendered, moved);
};

/** The fingerprint the markup in the page carries: the server's, after hydration. */
const markedFrom = () => {
	for (const node of host.childNodes) {
		if (node instanceof Comment && node.data.startsWith(DRAWN))
			return node.data.slice(DRAWN.length);
	}
	return null;
};

onMount(() => {
	void load();
	// After navigating inside the site, Svelte inserts {@html} without the
	// parser, so the declarative shadow root never attached: give the element its text.
	// After hydration, the server's chart may be of other text: draw this one.
	if (!startsTooLong && (!chart().shadowRoot || markedFrom() !== drawnFrom)) draw();
	const changed = (e: Event) => onviewchange?.((e as CustomEvent<{ view: View }>).detail.view);
	host.addEventListener("viewchange", changed);
	return () => host.removeEventListener("viewchange", changed);
});

// Each change waits for the element's module, and two waits may end in either
// order: so whichever runs last applies the option as it is NOW, never as it was
// when its change was made (a stale value could otherwise win).
let spelled = untrack(() => numerals);

$effect(() => {
	if (numerals === spelled) return;
	spelled = numerals;
	void load().then(() => {
		const next = numerals;
		const el = chart();
		// <barmark-score> reads the grid's options from its attributes only.
		if (!asScore) el.numerals = next;
		else if (next) el.setAttribute("numerals", next);
		else el.removeAttribute("numerals");
		// The prerendered chart has no text of its own, and the attribute alone only restyles it.
		draw();
	});
});

let shown = untrack(() => diagrams);

$effect(() => {
	if (diagrams === shown) return;
	shown = diagrams;
	void load().then(() => {
		const next = diagrams;
		const el = chart();
		// As for numerals: <barmark-score> takes the attribute only, and the chart redraws from its text.
		if (!asScore) el.chordDiagrams = next ? "guitar" : null;
		else if (next) el.setAttribute("chord-diagrams", "guitar");
		else el.removeAttribute("chord-diagrams");
		draw();
	});
});

// When to load Verovio, raised by the page: the element reads its attribute.
let primed = untrack(() => preload);
$effect(() => {
	if (!asScore || preload === primed) return;
	primed = preload;
	void load().then(() => chart().setAttribute("preload", preload));
});

// The view, as the options above: the element shows what the page asks for now.
// It may refuse (a score that could not be drawn shows the grid again, and says
// so with no event when asked once more), so the page is told what it shows.
let viewed = untrack(() => view);
$effect(() => {
	if (!asScore || view === viewed) return;
	viewed = view;
	void load().then(() => {
		const el = chart();
		el.view = view;
		if (el.view !== view) onviewchange?.(el.view ?? "grid");
	});
});

$effect(() => {
	const next = text;
	const n = semitones;
	if (tooLong || (next === rendered && n === moved)) return;
	const render = () => {
		rendered = next;
		moved = n;
		draw();
	};
	// A new key is a click, not typing: it draws at once.
	if (next.length < LONG || next === rendered) return render();
	const timer = setTimeout(render, PAUSE_MS);
	return () => clearTimeout(timer);
});
</script>

{#if tooLong}
	<p class="text-sm opacity-80" role="status">
		Too long to preview here: {text.length.toLocaleString("en-US")} characters (the limit is
		{MAX.toLocaleString("en-US")}).
	</p>
{/if}
<div
	bind:this={host}
	hidden={tooLong}
	class="{look} min-w-0"
	class:barmark-diagrams-large={large}
	role={label ? "region" : undefined}
	aria-label={label}
>
	{@html initial}
</div>
