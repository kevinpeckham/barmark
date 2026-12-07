<script lang="ts">
import { LINKS } from "#lib/site.js";
import { page } from "$app/state";

const link = "opacity-80 hover-(opacity-100 text-accent) focus-visible-(outline-2 outline-accent)";

const PAGES = [
	{ href: "/get-started", label: "Get Started" },
	{ href: "/packages", label: "Packages" },
	{ href: "/syntax", label: "Syntax Guide" },
	{ href: "/try", label: "Try It" },
	{ href: "/faq", label: "FAQ" },
] as const;

/** "page" on the link to this page; "true" on the section a page is inside (a package's own page). */
function current(href: string): "page" | "true" | undefined {
	const path = page.url.pathname.replace(/\/$/, "");
	if (path === href) return "page";
	return path.startsWith(`${href}/`) ? "true" : undefined;
}
</script>

<nav aria-label="Site" class="page-x-padding flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4 border-b border-line">
	<a href="/" class="font-mono font-700 text-lg tracking-tight text-accent">barmark</a>
	<ul class="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
		{#each PAGES as p (p.href)}
			<li><a href={p.href} class={link} aria-current={current(p.href)}>{p.label}</a></li>
		{/each}
		<li>
			<a href={LINKS.github} class="{link} inline-flex items-center gap-1.5">
				<span class="i-ph-github-logo" aria-hidden="true"></span>GitHub
			</a>
		</li>
		<li><a href={LINKS.npm} class={link}>npm</a></li>
	</ul>
</nav>
