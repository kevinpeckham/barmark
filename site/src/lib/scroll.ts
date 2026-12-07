import type { Attachment } from "svelte/attachments";

/**
 * A box that scrolls sideways becomes a named, focusable region, so a keyboard
 * can reach and scroll it (WCAG 2.1.1); a box that fits is neither a tab stop
 * nor a landmark. The package pages' README boxes follow the same rule
 * (ReadmeBody.svelte). Rechecked when the box or its content changes size and
 * when its text changes (Try It's canonical text grows as you type).
 */
export function scrollRegion(label: string): Attachment<HTMLElement> {
	return (box) => {
		const update = () => {
			if (box.scrollWidth > box.clientWidth + 1) {
				box.tabIndex = 0;
				box.setAttribute("role", "region");
				box.setAttribute("aria-label", label);
			} else for (const name of ["tabindex", "role", "aria-label"]) box.removeAttribute(name);
		};
		update();
		const resized = new ResizeObserver(update);
		resized.observe(box);
		for (const child of box.children) resized.observe(child);
		const changed = new MutationObserver(update);
		changed.observe(box, { childList: true, subtree: true, characterData: true });
		return () => {
			resized.disconnect();
			changed.disconnect();
		};
	};
}
