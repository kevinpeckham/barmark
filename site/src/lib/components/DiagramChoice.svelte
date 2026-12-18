<script lang="ts">
import Segmented from "#lib/components/Segmented.svelte";
import { DIAGRAM_CHOICES, DIAGRAMS_ASIDE, type DiagramChoice } from "#lib/diagrams.js";

let {
	value = $bindable("off"),
	disabled = false,
}: {
	/** The chart's guitar chord diagrams: none, at their usual size, or large. */
	value?: DiagramChoice;
	/** The diagrams are the grid's: a score's Score view sets the choice aside. */
	disabled?: boolean;
} = $props();
</script>

<!-- Set aside, the group stays a tab stop (its checked radio) and every radio is described by the reason (A17), as the chord spelling's are. -->
<Segmented
	label="Guitar diagrams"
	name="diagrams"
	options={DIAGRAM_CHOICES}
	bind:value
	{disabled}
	title={disabled ? DIAGRAMS_ASIDE : undefined}
	captionTitle="Guitar diagrams"
>
	<!--
		The guitar alone where a pointer hovers, to keep the group narrow: its tooltip names it.
		A touch screen has no tooltip, so the word is drawn there. A screen reader hears the
		group's name either way.
	-->
	{#snippet caption()}<span class="i-ph-guitar"></span><span data-caption-word>Diagrams</span
		>{/snippet}
</Segmented>

<style>
	[data-caption-word] {
		display: none;
	}
	/* Either says no tooltip: some touch browsers claim a hover they do not have. */
	@media (hover: none), (pointer: coarse) {
		[data-caption-word] {
			display: inline;
		}
	}
</style>
