import { goto } from "$app/navigation";

/** How long the query must stay put before it is written; Safari refuses rapid history writes. */
export const URL_PAUSE_MS = 300;

/**
 * Writes a page's query into its URL, without a history entry, once it has
 * stayed put for URL_PAUSE_MS. Returns the cancel, for an $effect to return.
 */
export function keepQuery(search: string): () => void {
	// Already what the URL says, however it is encoded (the page has just read it, on load):
	// nothing to write. A write here would be a navigation of its own, and one made while a
	// click's navigation is still loading wins over it, so the click was lost.
	if (search === new URLSearchParams(location.search).toString()) return () => {};
	const timer = setTimeout(() => {
		void goto(search ? `?${search}` : location.pathname, { replace: true, shallow: true });
	}, URL_PAUSE_MS);
	return () => clearTimeout(timer);
}
