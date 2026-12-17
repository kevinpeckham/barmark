<script lang="ts" generics="T extends string">
import type { Snippet } from "svelte";

let {
	label,
	name,
	options,
	value = $bindable(),
	disabled = false,
	title,
	onreach,
	caption,
	captionTitle,
}: {
	/** The group's accessible name. */
	label: string;
	/**
	 * What the options are of, drawn before them inside the group, for a sighted reader:
	 * hidden from a screen reader, which hears `label`.
	 */
	caption?: Snippet;
	/** The caption's tooltip, for a caption a pointer cannot read (an icon alone). */
	captionTitle?: string;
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

/**
 * Set aside, the group is dimmed by its parts, not by opacity on the group or a label: a
 * label draws its option's focus ring, and opacity would dim it too (A17: 2.45:1, under the
 * 3:1 a ring needs). The parts are as dim as before, when the group's 40% multiplied a
 * label's 80% (100% chosen): the border at 40%, the chosen fill at 40%, other options' text
 * at 32%. The chosen text stays dark: the dark ink at 40% over the dark page was dark too,
 * and over a 40% fill it would fade. The chosen option's ring stays the accent: dark on a
 * 40% fill would be as faint as before.
 */
const item = $derived(
	disabled
		? "has-[:checked]:(bg-accent/40 text-on-accent)"
		: "opacity-80 hover-opacity-100 has-[:checked]:(bg-accent text-on-accent opacity-100) [&:has(:checked:focus-visible)]:outline-on-accent",
);
const text = $derived(disabled ? "opacity-32 [label:has(:checked)>&]:opacity-100" : "");
</script>

<div
	role="radiogroup"
	aria-label={label}
	aria-disabled={disabled ? "true" : undefined}
	{title}
	class="inline-flex flex-wrap rounded-md border text-xs overflow-hidden {disabled ? 'border-white/18' : 'border-white/45'}"
>
	{#if caption}
		<!-- Not an option: no fill, a rule after it, as dim as an unchosen option's text (set aside, as dim as theirs). -->
		<span
			data-caption
			aria-hidden="true"
			title={captionTitle}
			class="inline-flex items-center gap-1.5 px-2 py-1 border-r {disabled
				? 'border-white/18 opacity-32'
				: 'border-white/45 opacity-80'}">{@render caption()}</span
		>
	{/if}
	{#each options as o (o.id)}
		<!-- The group clips an outside ring, so the ring is inset: accent on the dark items, dark on the accent-filled one. -->
		<!-- Set aside, an option has no title of its own: the group's reason is the tooltip wherever the pointer is. -->
		<label
			title={disabled ? undefined : o.title}
			class="relative px-2.5 py-1 cursor-pointer {item} has-[:focus-visible]:(outline-2 outline-accent -outline-offset-2)"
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
			/><span class={text}>{o.label}</span>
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
