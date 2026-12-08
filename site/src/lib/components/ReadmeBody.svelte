<script lang="ts">
/**
 * A package's README, rendered at build by renderReadme. UnoCSS sees only the classes in
 * source files, so the generated markup is styled here, through this wrapper.
 */
let { html }: { html: string } = $props();

let root: HTMLDivElement | undefined = $state();

/** A scrolling box is a tab stop only while it has something to scroll to. */
function focusable(box: Element) {
	if (box.scrollWidth > box.clientWidth + 1) box.setAttribute("tabindex", "0");
	else box.removeAttribute("tabindex");
}

$effect(() => {
	void html; // a new README (navigating between package pages) has new boxes
	const boxes = [...(root?.querySelectorAll(".readme-scroll") ?? [])];
	for (const box of boxes) focusable(box);
	const observer = new ResizeObserver((entries) => {
		for (const entry of entries) focusable(entry.target);
	});
	for (const box of boxes) observer.observe(box);
	return () => observer.disconnect();
});
</script>

<!-- renderReadme escapes every piece of raw HTML a README holds: this is its own markup only. -->
<div class="readme min-w-0" bind:this={root}>{@html html}</div>

<style>
	.readme {
		--at-apply: "flex flex-col gap-4 leading-relaxed";
	}
	.readme :global(h2) {
		--at-apply: "font-serif text-xl text-ink mt-6 scroll-mt-6";
	}
	.readme :global(h3) {
		--at-apply: "font-serif text-lg text-ink mt-3 scroll-mt-6";
	}
	.readme :global(h4),
	.readme :global(h5),
	.readme :global(h6) {
		--at-apply: "font-600 text-ink mt-2 scroll-mt-6";
	}
	.readme :global(p),
	.readme :global(li),
	.readme :global(blockquote) {
		--at-apply: "opacity-80 max-w-prose";
	}
	.readme :global(li) :global(p),
	.readme :global(li) :global(li) {
		opacity: 1;
	}
	.readme :global(ul) {
		--at-apply: "list-disc pl-6 flex flex-col gap-2";
	}
	.readme :global(ol) {
		--at-apply: "list-decimal pl-6 flex flex-col gap-2";
	}
	.readme :global(blockquote) {
		--at-apply: "border-l-2 border-line pl-4";
	}
	.readme :global(a) {
		--at-apply: "underline decoration-accent/60 underline-offset-3 hover-text-accent focus-visible-(outline-2 outline-accent)";
	}
	.readme :global(code) {
		--at-apply: "font-mono text-accent text-[0.92em] break-words";
	}
	.readme :global(pre) {
		--at-apply: "device-window p-4 font-mono text-sm leading-relaxed whitespace-pre overflow-x-auto [tab-size:2] focus-visible-(outline-2 outline-accent)";
	}
	.readme :global(pre code) {
		--at-apply: "text-ink text-[1em] break-normal";
	}
	.readme :global(div.readme-scroll) {
		--at-apply: "overflow-x-auto max-w-full focus-visible-(outline-2 outline-accent)";
	}
	.readme :global(table) {
		--at-apply: "border-collapse text-left text-sm";
	}
	.readme :global(th),
	.readme :global(td) {
		--at-apply: "border-b border-line px-3 py-2 align-top";
	}
	.readme :global(th) {
		--at-apply: "font-600 text-ink whitespace-nowrap";
	}
	/* A cell of words is never squeezed into a column a few words wide; the table scrolls instead. */
	.readme :global(td) {
		--at-apply: "opacity-80 min-w-[9rem]";
	}
	.readme :global(td:last-child) {
		--at-apply: "min-w-[18rem]";
	}
	.readme :global(hr) {
		--at-apply: "border-line";
	}
	.readme :global(img) {
		--at-apply: "max-w-full h-auto";
	}
	/* Printed (A19): dark on white, as the site's print preflight sets the rest of the page. */
	@media print {
		/* !important: `pre code` on screen outweighs this list. */
		.readme :global(:is(h2, h3, h4, h5, h6, th, code)) {
			color: #000 !important;
		}
		.readme :global(pre) {
			background: #fff;
			border: 1px solid #999;
			white-space: pre-wrap;
			overflow: visible;
			break-inside: avoid;
		}
		.readme :global(div.readme-scroll) {
			overflow: visible;
		}
		.readme :global(:is(th, td, hr, blockquote)) {
			border-color: #999;
		}
	}
</style>
