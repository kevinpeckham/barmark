<script lang="ts">
let {
	on = $bindable(false),
	disabled = false,
}: {
	/** Whether the chart draws its guitar chord diagrams. */
	on?: boolean;
	/** The diagrams are the grid's: a score's Score view sets the switch aside. */
	disabled?: boolean;
} = $props();

const reason = $derived(
	disabled ? "Guitar diagrams are the grid's: switch to Grid to use them" : undefined,
);
const reasonId = $props.id();

/**
 * Set aside, the button is dimmed by its parts, not by its own opacity: the focus ring is drawn
 * by the button, and opacity would dim it too (A17: 2.45:1, under the 3:1 a ring needs). The
 * parts look as before, when the wrapper's 40% multiplied the button's 80% (100% pressed): the
 * border at 32% of its strength (40% pressed), the label at 32%, the pressed fill at 40%. The
 * pressed label stays dark: the dark ink at 40% over the dark page was dark too, and over a
 * 40% fill it would fade.
 */
const look = $derived(
	disabled
		? "border-white/14.4 aria-[pressed=true]:(border-white/18 bg-accent/40 text-on-accent) cursor-not-allowed"
		: "border-white/45 opacity-80 hover-opacity-100 aria-[pressed=true]:(bg-accent text-on-accent opacity-100)",
);
const label = $derived(disabled && !on ? "opacity-32" : "");
</script>

<!--
	Set aside, the button stays a tab stop (aria-disabled, not disabled) and is described by
	its reason, which is text in the page (A17): a title alone reaches neither the keyboard nor
	every screen reader. The wrapper's title is the pointer's tooltip.
-->
<span class="inline-flex" title={reason}>
	<!-- The ring sits outside the button: inside, the accent ring would vanish on the accent fill when on. -->
	<button
		type="button"
		aria-pressed={on}
		aria-disabled={disabled ? "true" : undefined}
		aria-describedby={disabled ? reasonId : undefined}
		onclick={() => {
			if (!disabled) on = !on;
		}}
		class="inline-flex rounded-md border px-2.5 py-1 text-xs {look} focus-visible-(outline-2 outline-accent outline-offset-2)"
	>
		<span class="inline-flex items-center gap-1.5 {label}"
			><span class="i-ph-guitar" aria-hidden="true"></span>Guitar diagrams</span
		>
	</button>
	{#if reason}<span id={reasonId} class="sr-only">{reason}</span>{/if}
</span>

<style>
	/* Forced colours drop the accent fill that marks a pressed button: mark it with the system's own. */
	@media (forced-colors: active) {
		/* Not forced, or the browser's text backplate (Canvas) hides HighlightText on Highlight. */
		button[aria-pressed="true"] {
			forced-color-adjust: none;
			background-color: Highlight;
			color: HighlightText;
			/* Its focus ring sits outside, on the page; out of forcing it kept the site's yellow. */
			outline-color: CanvasText;
		}
		/* The icon, the button's only aria-hidden child. */
		button[aria-pressed="true"] :global([aria-hidden="true"]) {
			background-color: HighlightText;
		}
		/* Set aside, it is drawn as a disabled button is: the opacity is lost in forced colours. */
		button[aria-disabled="true"] {
			color: GrayText;
			border-color: GrayText;
		}
	}
</style>
