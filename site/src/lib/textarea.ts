/**
 * Keeps a prerendered textarea as the reader left it before the page's script
 * ran: call it from the component's script, which runs before its markup is
 * hydrated.
 *
 * Svelte hydrates a `bind:value` textarea by emptying it of its text (its
 * default value) and writing the value back, which sends the caret to the end:
 * a caret or selection placed before the script ran is lost, and the next key
 * lands at the end. Assigning the value to itself marks the textarea edited
 * without moving the caret (the value does not change), so hydration leaves it
 * alone: Svelte adopts what the textarea holds and never rewrites it.
 *
 * What it adopts is the browser's value, which drops a leading newline and
 * turns CR LF into LF: a prerendered text with either would look edited
 * (tests hold the examples to neither). On a navigation inside the site there
 * is no prerendered textarea, and this does nothing.
 */
export function keepBeforeHydration(id: string): void {
	if (typeof document === "undefined") return;
	const box = document.getElementById(id);
	if (box instanceof HTMLTextAreaElement) {
		// biome-ignore lint/correctness/noSelfAssign: the assignment marks the textarea edited.
		box.value = box.value;
	}
}
