/**
 * /try's one inline script: a shared link (?q=) keeps the page hidden until the page's own script
 * has read the query, so the link never shows the first example; JavaScript that never arrives
 * shows the page after 4 s. It runs before the first paint, so it is inline, and the
 * Content-Security-Policy in vite.config.ts allows it by its hash.
 */

export const SHARED_LINK_SCRIPT = `if (/[?&]q=/.test(location.search)) {
	document.documentElement.dataset.tryLink = "";
	setTimeout(() => delete document.documentElement.dataset.tryLink, 4000);
}`;

/** The element /try writes into its head (here, not in the .svelte file, whose own script block
 * a closing script tag would end: FINDINGS.md). */
export const SHARED_LINK = `<script>${SHARED_LINK_SCRIPT}</script>`;
