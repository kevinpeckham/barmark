<script lang="ts">
import { GROUPED } from "#lib/packages/index.js";
import { LINKS } from "#lib/site.js";
import type { PageProps } from "./$types";

let { data }: PageProps = $props();

const title = "Packages · Barmark";
const description =
	"Barmark's eleven npm packages: the parser, the renderer and score, the command line, the converters and the audio tools, each with its README.";
const link = "underline decoration-accent/60 underline-offset-3 hover-text-accent";
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={description} />
	<link rel="canonical" href="{LINKS.origin}/packages" />
	<meta property="og:type" content="website" />
	<meta property="og:url" content="{LINKS.origin}/packages" />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
</svelte:head>

<main class="page-x-padding py-10 flex flex-col gap-10 min-w-0">
	<div>
		<h1 class="marketing-headline text-ink">Packages</h1>
		<p class="max-w-prose opacity-80">
			Each package is on npm. The version beside each is the one this site installs; its page has an example and its README.
		</p>
	</div>

	{#each GROUPED as group (group.id)}
		<section class="flex flex-col gap-4 min-w-0" aria-labelledby={group.id} data-group={group.id}>
			<h2 id={group.id} class="font-serif text-xl text-ink">{group.heading}</h2>
			<ul class="grid grid-cols-1 lg:grid-cols-2 gap-4">
				{#each group.packages as pkg (pkg.slug)}
					<li class="flex flex-col gap-2 rounded-lg border border-line bg-row p-4 min-w-0" data-package={pkg.name}>
						<h3 class="flex flex-wrap items-baseline gap-x-3">
							<a href="/packages/{pkg.slug}" class={link}><code class="font-mono text-accent">{pkg.name}</code></a>
							<span class="text-sm opacity-60" data-version>{data.versions[pkg.slug]}</span>
						</h3>
						<p class="opacity-80">{pkg.does}</p>
						<p class="text-sm opacity-80"><span class="text-ink">When to use it:</span> {pkg.when}</p>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</main>
