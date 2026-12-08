<script lang="ts" generics="T extends string">
let {
	label,
	name,
	options,
	value = $bindable(),
	disabled = false,
	title,
	onreach,
}: {
	/** The group's accessible name. */
	label: string;
	/** The radios' shared name. */
	name: string;
	options: readonly { id: T; label: string; title?: string }[];
	value: T;
	/** Sets the whole group aside, dimmed. */
	disabled?: boolean;
	/**
	 * Why the group is set aside: its tooltip, and the text that describes each radio
	 * (A17), so a keyboard and a screen reader reach it too.
	 */
	title?: string;
	/** The reader reached for an option (pointer, focus or touch), before choosing it. */
	onreach?: (id: T) => void;
} = $props();

const reasonId = $props.id();
/** Set aside, a radio stays reachable (aria-disabled) and a click or an arrow key changes nothing. */
const hold = (e: Event) => {
	if (disabled) e.preventDefault();
};
</script>

<div
	role="radiogroup"
	aria-label={label}
	aria-disabled={disabled ? "true" : undefined}
	{title}
	class="inline-flex flex-wrap rounded-md border border-white/45 text-xs overflow-hidden{disabled ? ' opacity-40' : ''}"
>
	{#each options as o (o.id)}
		<!-- The group clips an outside ring, so the ring is inset: accent on the dark items, dark on the accent-filled one. -->
		<label
			title={o.title}
			class="relative px-2.5 py-1 cursor-pointer opacity-80 hover-opacity-100 has-[:checked]:(bg-accent text-on-accent opacity-100) has-[:focus-visible]:(outline-2 outline-accent -outline-offset-2) [&:has(:checked:focus-visible)]:outline-on-accent"
			onpointerenter={() => onreach?.(o.id)}
			ontouchstart={() => onreach?.(o.id)}
		>
			<input
				type="radio"
				{name}
				value={o.id}
				bind:group={value}
				aria-disabled={disabled ? "true" : undefined}
				aria-describedby={disabled && title ? reasonId : undefined}
				onclick={hold}
				onfocus={() => onreach?.(o.id)}
				class="absolute inset-0 m-0 opacity-0 cursor-pointer aria-disabled:cursor-not-allowed"
			/>{o.label}
		</label>
	{/each}
	{#if disabled && title}<span id={reasonId} class="sr-only">{title}</span>{/if}
</div>

<style>
	/* Forced colours drop the accent fill that marks the chosen option: mark it with the system's own. */
	@media (forced-colors: active) {
		/* Not forced, or the browser's text backplate (Canvas) hides HighlightText on Highlight. */
		label:has(:checked) {
			forced-color-adjust: none;
			background-color: Highlight;
			color: HighlightText;
		}
		/* Its inset focus ring sits on the Highlight fill; out of forcing it kept the site's navy. */
		label:has(:checked:focus-visible) {
			outline-color: HighlightText;
		}
	}
</style>
