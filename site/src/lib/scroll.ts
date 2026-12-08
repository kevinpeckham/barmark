import type { Attachment } from "svelte/attachments";

/**
 * A box that scrolls sideways becomes a named, focusable group, so a keyboard
 * can reach and scroll it (WCAG 2.1.1); a box that fits is neither a tab stop
 * nor named. A group, not a region: twenty code windows at phone width would
 * flood landmark navigation. Rechecked when the box or its content changes
 * size, when its text changes (Try It's canonical text grows as you type),
 * and when a font arrives, since a swap from the fallback changes the width
 * of the text without resizing the box. A box that fits is marked `data-fits`
 * once measured, for a page that would rather not clip it (the guide's
 * examples, whose chord notes open below the chart).
 */
export function scrollRegion(label: string): Attachment<HTMLElement> {
	return (box) => {
		const update = () => {
			const scrolls = box.scrollWidth > box.clientWidth + 1;
			box.toggleAttribute("data-fits", !scrolls);
			if (scrolls) {
				box.tabIndex = 0;
				box.setAttribute("role", "group");
				box.setAttribute("aria-label", label);
			} else for (const name of ["tabindex", "role", "aria-label"]) box.removeAttribute(name);
		};
		update();
		const resized = new ResizeObserver(update);
		resized.observe(box);
		for (const child of box.children) resized.observe(child);
		const changed = new MutationObserver(update);
		changed.observe(box, { childList: true, subtree: true, characterData: true });
		const fonts = box.ownerDocument.fonts;
		let live = true;
		void fonts.ready.then(() => live && update());
		fonts.addEventListener("loadingdone", update);
		return () => {
			live = false;
			resized.disconnect();
			changed.disconnect();
			fonts.removeEventListener("loadingdone", update);
		};
	};
}
