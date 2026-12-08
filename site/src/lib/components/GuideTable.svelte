<script lang="ts">
import ChartRender from "#lib/components/ChartRender.svelte";
import { type GuideQuery, matches, sorted } from "#lib/guide/query.js";
import { ROWS } from "#lib/guide/rows.js";
import { scrollRegion } from "#lib/scroll.js";

let {
	query,
	live = true,
}: {
	query: GuideQuery;
	/**
	 * The count is a live region: it answers a search typed into the guide. false when
	 * the page speaks for itself (Try It's own summary), so typing is not announced twice.
	 */
	live?: boolean;
} = $props();

// Rows are never removed, only hidden and moved, so each rendered
// example keeps its shadow root (it attaches only when HTML is parsed).
const ordered = $derived(sorted(ROWS, query.sort));
const shown = $derived(ROWS.filter((row) => matches(row, query)).length);
const cell = "px-3 py-3 align-top lt-sm:(block px-0 py-1)";
/** A row's name for a screen reader, from its id ("bar-line" → "bar line"): its syntax ("/", "...") says little aloud. */
const spoken = (id: string) => id.replaceAll("-", " ");
</script>

<p class="text-sm opacity-70" aria-live={live ? "polite" : undefined}>
	{#if shown === 0}
		Nothing matches “{query.q}”.
	{:else}
		Showing {shown} of {ROWS.length}
	{/if}
</p>

<table class="w-full border-collapse text-left lt-sm:block">
	<thead class="text-xs uppercase tracking-wider opacity-60 border-b border-line lt-sm:sr-only">
		<tr>
			<th scope="col" class="px-3 py-2 font-400">You type</th>
			<th scope="col" class="px-3 py-2 font-400">It means</th>
			<th scope="col" class="px-3 py-2 font-400">Example</th>
			<th scope="col" class="px-3 py-2 font-400">Rendered</th>
		</tr>
	</thead>
	<tbody class="lt-sm:(flex flex-col gap-3)">
		{#each ordered as row (row.id)}
			<tr
				data-row={row.id}
				hidden={!matches(row, query)}
				class="border-b border-line lt-sm:(block rounded-lg border border-line bg-row p-4)"
			>
				<th scope="row" class="{cell} font-400 whitespace-nowrap">
					<code class="font-mono text-accent">{row.syntax}</code>
					<span class="block text-xs opacity-50 capitalize">{row.category} · {row.ref}</span>
				</th>
				<td class="{cell} max-w-sm">{row.meaning}</td>
				<td class="{cell}">
					<pre
							data-example-source
							class="font-mono text-xs leading-relaxed whitespace-pre overflow-x-auto max-w-full focus-visible-(outline-2 outline-accent -outline-offset-2)"
							{@attach scrollRegion(`Example: ${spoken(row.id)}`)}>{row.example}</pre
						>
				</td>
				<td class="{cell} min-w-0 sm:min-w-[25rem]">
					<!--
						A wide example scrolls here; relative keeps the chart's screen-reader labels inside the scroll box.
						A chord's notes open below its bar, past the chart's foot, and a scroll box would clip them: so a
						box that fits (data-fits, once scrollRegion has measured it) is no scroll box at all. Every example
						fits from 320 px up, so none clips; before the script runs, each still scrolls, as before.
					-->
					<div
							data-rendered
							class="relative overflow-x-auto [&[data-fits]]:overflow-visible max-w-[calc(100vw-4rem)] focus-visible-(outline-2 outline-accent -outline-offset-2)"
							{@attach scrollRegion(`Rendered: ${spoken(row.id)}`)}
						>
						<ChartRender text={row.example} />
					</div>
				</td>
			</tr>
		{/each}
	</tbody>
</table>
