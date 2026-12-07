<script lang="ts">
import { page } from "$app/state";

/** A missing page, or anything else that went wrong, said in words rather than a bare number. */
const heading = $derived(page.status === 404 ? "Page not found" : "Something went wrong");
const link = "underline decoration-accent/60 underline-offset-3 hover-text-accent";
</script>

<svelte:head>
	<title>{heading} · Barmark</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main class="page-x-padding py-10 flex flex-col gap-6 min-w-0">
	<div>
		<h1 class="marketing-headline text-ink">{heading}</h1>
		<p class="max-w-prose opacity-80">
			{#if page.status === 404}
				There is no page at <code class="font-mono text-accent break-all">{page.url.pathname}</code>.
			{:else}
				The page could not be shown ({page.status}).
			{/if}
		</p>
	</div>
	<p class="flex flex-wrap gap-x-6 gap-y-2 text-sm">
		<a href="/" class={link}>Go to the home page</a>
		<a href="/syntax" class={link}>Syntax Guide</a>
		<a href="/try" class={link}>Try It</a>
	</p>
</main>
