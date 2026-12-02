<script lang="ts">
import ChartRender from "#lib/components/ChartRender.svelte";
import Code from "#lib/components/Code.svelte";
import ReadmeBody from "#lib/components/ReadmeBody.svelte";
import Window from "#lib/components/Window.svelte";
import { jsonLdScript, packageBreadcrumbs, packageSourceCode } from "#lib/jsonld.js";
import { INSTALL, packageLinks } from "#lib/packages/index.js";
import { LINKS } from "#lib/site.js";
import {
	CLI_CHECK_CHART,
	CLI_CHECK_TRANSCRIPT,
	LYRICSHEET_CHART,
	LYRICSHEET_SAMPLE,
	SAMPLE_CHART,
	SYNC_DETECTIONS,
} from "#lib/start.js";
import type { PageProps } from "./$types";

let { data }: PageProps = $props();

const pkg = $derived(data.pkg);
const example = $derived(data.example);
const links = $derived(packageLinks(pkg, data.version));
const title = $derived(`${pkg.name} · Barmark`);
const url = $derived(`${LINKS.origin}/packages/${pkg.slug}`);
// Structured data: the trail to this page, and the package itself at the version installed.
const structured = $derived(
	jsonLdScript(packageBreadcrumbs(pkg.name, url)) +
		jsonLdScript(
			packageSourceCode({
				name: pkg.name,
				description: pkg.does,
				version: data.version,
				license: data.license,
				url,
				npm: links.npm,
				source: links.source,
			}),
		),
);
const link = "underline decoration-accent/60 underline-offset-3 hover-text-accent";
const code = "font-mono text-accent";
const label = "text-xs uppercase tracking-wider opacity-60";
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={pkg.does} />
	<link rel="canonical" href={url} />
	<meta property="og:type" content="website" />
	<meta property="og:url" content={url} />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={pkg.does} />
	{@html structured}
</svelte:head>

<main class="page-x-padding py-10 flex flex-col gap-10 min-w-0">
	<div class="flex flex-col gap-4">
		<p class="text-sm opacity-80"><a href="/packages" class={link}>Packages</a></p>
		<h1 class="text-2xl lg:text-3xl break-words"><code class="font-mono text-accent">{pkg.name}</code></h1>
		<p class="max-w-prose opacity-80">{pkg.does}</p>
		<p class="max-w-prose opacity-80"><span class="text-ink">When to use it:</span> {pkg.when}</p>

		<dl class="flex flex-wrap gap-x-10 gap-y-4 pt-2">
			<div class="flex flex-col gap-1">
				<dt class={label}>Version</dt>
				<dd><code class={code} data-fact="version">{data.version}</code></dd>
			</div>
			<div class="flex flex-col gap-1 min-w-0">
				<dt class={label}>Install</dt>
				<dd><code class="{code} break-words" data-fact="install">{INSTALL[pkg.slug]}</code></dd>
			</div>
			<div class="flex flex-col gap-1">
				<dt class={label}>Links</dt>
				<dd>
					<ul class="flex flex-wrap gap-x-4 gap-y-1" data-fact="links">
						<li><a href={links.npm} class={link}>npm</a></li>
						<li><a href={links.source} class={link}>Source on GitHub</a></li>
						<li><a href={links.changelog} class={link}>Changelog</a></li>
						<li><a href={links.step} class={link}>Its step in Get Started</a></li>
					</ul>
				</dd>
			</div>
		</dl>
	</div>

	<section class="flex flex-col gap-4 min-w-0" aria-labelledby="example">
		<h2 id="example" class="font-serif text-xl text-ink scroll-mt-6">Example</h2>
		{#if pkg.slug === "barmark" && example?.kind === "transpose"}
			<p class="max-w-prose opacity-80">
				The example song, and the same chart from <code class={code}>transposeChart(text, {"{"} to: "E" {"}"})</code>.
			</p>
			<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
				<Code title="example-song.chart.md" code={SAMPLE_CHART} />
				<Code title="Transposed to E" code={example.transposed} />
			</div>
		{:else if pkg.slug === "render"}
			<p class="max-w-prose opacity-80">The example song, drawn by the renderer on this page.</p>
			<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
				<Code title="example-song.chart.md" code={SAMPLE_CHART} />
				<Window title="Rendered">
					<div class="p-4 min-w-[26rem]">
						<ChartRender text={SAMPLE_CHART} label="The example song, rendered" />
					</div>
				</Window>
			</div>
		{:else if pkg.slug === "score"}
			<p class="max-w-prose opacity-80">
				The example song in <code class={code}>&lt;barmark-score&gt;</code>. Press Score to engrave it.
			</p>
			<Window title="The example song · press Score">
				<div class="p-4 min-w-[26rem]">
					<ChartRender text={SAMPLE_CHART} score label="The example song, as a grid or a score" />
				</div>
			</Window>
		{:else if pkg.slug === "engraver"}
			<p class="max-w-prose opacity-80">
				The engraver draws the score in <code class={code}>&lt;barmark-score&gt;</code>: the
				<a href="/packages/score" class={link}>score package's page</a> shows it at work.
			</p>
		{:else if pkg.slug === "fretboard"}
			<p class="max-w-prose opacity-80">
				The example song drawn with <code class={code}>chord-diagrams="guitar"</code>: the renderer takes
				each shape from this package.
			</p>
			<Window title="With guitar chord diagrams">
				<div class="p-4 min-w-[26rem]">
					<ChartRender text={SAMPLE_CHART} diagrams label="The example song, with guitar chord diagrams" />
				</div>
			</Window>
		{:else if pkg.slug === "musicxml" && example?.kind === "musicxml"}
			<p class="max-w-prose opacity-80">
				The start of what <code class={code}>exportMusicXml</code> writes for the example song, shown
				one element a line (the file itself has the score on one line).
			</p>
			<Code title="example-song.musicxml" code={example.excerpt} />
		{:else if pkg.slug === "midi" && example?.kind === "midi"}
			<p class="max-w-prose opacity-80">
				What <code class={code}>exportMidi</code> writes for the example song:
				<a href={example.href} download="example.mid" class={link} data-example="midi">Download example.mid</a>
				(<span data-example="midi-bytes">{example.bytes}</span> bytes).
			</p>
		{:else if pkg.slug === "cli"}
			<p class="max-w-prose opacity-80">
				The example song with one mistake, and what <code class={code}>barmark check</code> prints for it.
			</p>
			<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
				<Code title="example-song.chart.md" code={CLI_CHECK_CHART} />
				<Code title="Terminal" code={CLI_CHECK_TRANSCRIPT} />
			</div>
		{:else if pkg.slug === "sync" && example?.kind === "sync"}
			<p class="max-w-prose opacity-80">
				A chord detector's bars and chord runs, and the chart <code class={code}>chartFromDetections</code>
				writes from them.
			</p>
			<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
				<Code title="detections.json" code={JSON.stringify(SYNC_DETECTIONS, null, 2)} />
				<Code title="The chart" code={example.chart} />
			</div>
		{:else if pkg.slug === "listen"}
			<p class="max-w-prose opacity-80">
				This package works from a recording, or a beat tracker's reading of one, so this page has no
				example of its own.
			</p>
		{:else if pkg.slug === "lyricsheet"}
			<p class="max-w-prose opacity-80">
				A verse with its words, and the sheet <code class={code}>exportLyricsheet</code> writes for it with
				guitar diagrams.
			</p>
			<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
				<Code title="ferry-lights.chart.md" code={LYRICSHEET_CHART} />
				<Code title="ferry-lights.cho" code={LYRICSHEET_SAMPLE} />
			</div>
		{/if}
	</section>

	{#if data.readme.headings.length}
		<nav class="flex flex-col gap-3" aria-labelledby="on-this-page">
			<h2 id="on-this-page" class="font-serif text-xl text-ink">On this page</h2>
			<ul class="flex flex-col gap-1.5 text-sm">
				{#each data.readme.headings as heading (heading.id)}
					<li><a href="#{heading.id}" class={link}>{heading.text}</a></li>
				{/each}
			</ul>
		</nav>
	{/if}

	<ReadmeBody html={data.readme.html} />
</main>
