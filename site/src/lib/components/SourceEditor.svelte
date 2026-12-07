<script lang="ts">
import { onMount } from "svelte";

let { value = $bindable(), label }: { value: string; label: string } = $props();

const ID = "barmark-source";

/**
 * The prerendered textarea's caret or selection, if the reader was in it before
 * this script ran (it may have left since: a textarea keeps its selection).
 * Hydration empties an unedited textarea and writes its value back, which sends
 * the caret to the end, so the next key would land there: read here, before the
 * markup is hydrated, and put back once it is.
 */
const before =
	typeof document === "undefined"
		? null
		: (document.getElementById(ID) as HTMLTextAreaElement | null);
const held =
	before &&
	(document.activeElement === before || before.selectionStart !== 0 || before.selectionEnd !== 0)
		? {
				value: before.value,
				start: before.selectionStart,
				end: before.selectionEnd,
				direction: before.selectionDirection,
			}
		: null;

let box: HTMLTextAreaElement;

onMount(() => {
	if (held && box === before && box.value === held.value) {
		box.setSelectionRange(held.start, held.end, held.direction);
	}
});
</script>

<label class="sr-only" for={ID}>{label}</label>
<textarea
	bind:this={box}
	id={ID}
	bind:value
	spellcheck="false"
	autocapitalize="off"
	autocomplete="off"
	wrap="off"
	class="block w-full h-full min-h-80 resize-y bg-transparent p-4 font-mono text-sm leading-relaxed text-ink outline-none focus-visible-(outline-solid outline-2 outline-accent -outline-offset-2)"
></textarea>
