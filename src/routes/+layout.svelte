<script lang="ts">
	import type { LayoutProps } from './$types';
	import '../app.css';
	import { page } from '$app/state';
	import Mark from '#lib/components/Mark.svelte';
	import { useTimeZone } from '#lib/shared/dates.ts';
	import { PRODUCT_URL, SOURCE_URL } from '#lib/shared/product.ts';

	let { data, children }: LayoutProps = $props();
	// svelte-ignore state_referenced_locally
	useTimeZone(data.site.timeZone);
	const single = $derived(data.collections.length === 1 ? data.collections[0] : null);
	const homeHost = $derived(data.site.homeUrl ? new URL(data.site.homeUrl).host.replace(/^www\./, '') : '');
	const inDesk = $derived(page.url.pathname.startsWith('/desk'));
	const bare = $derived(page.url.pathname.startsWith('/setup'));
</script>

<a class="skip" href="#main">Skip to content</a>

{#if !bare}
	<header class="site" class:desk={inDesk}>
		<div class="page bar">
			<a class="name" href="/">
				{#if data.site.logo}
					<img class="logo" src="/logo/{data.site.logo.sha256}" alt={data.site.logo.alone ? data.site.name : ''} width={data.site.logo.width} height={data.site.logo.height} />
				{:else}
					<Mark size={20} />
				{/if}
				{#if !data.site.logo?.alone}<span>{data.site.name}</span>{/if}
			</a>
			{#if !inDesk}
				<form class="find" action="/search" role="search">
					<label class="visually-hidden" for="site-search">Search the archive</label>
					<input id="site-search" name="q" type="search" placeholder="Search names, places, words" value={page.url.pathname === '/search' ? (page.url.searchParams.get('q') ?? '') : ''} />
				</form>
			{/if}
			<nav aria-label="Main">
				{#if single}
					<a href="/c/{single.slug}">Browse</a>
					{#if single.features.names}<a href="/c/{single.slug}/names">Names</a>{/if}
					{#if single.features.findings}<a href="/c/{single.slug}/findings">Findings</a>{/if}
					<a href="/c/{single.slug}/about">About</a>
				{:else if data.collections.length > 1}
					<a href="/collections">Collections</a>
				{/if}
				{#if data.site.homeUrl && !inDesk}
					<a href={data.site.homeUrl}>{homeHost}</a>
				{/if}
				{#if data.viewer.hasDesk}
					<a class="desk-link" href="/desk">Desk</a>
				{/if}
			</nav>
		</div>
	</header>
{/if}

<main id="main">
	{@render children()}
</main>

{#if !bare}
	<footer class="site">
		<div class="page foot">
			<p class="label">
				{data.site.name} keeps no visitor records and runs no trackers.
				<a href="/principles">How this archive works</a>
			</p>
			<p class="label">
				{#if data.viewer.signedIn}
					<a href="/account">{data.viewer.name}</a>
				{:else}
					<a href="/signin">Sign in</a>
				{/if}
				· Built with <a href={PRODUCT_URL} rel="noreferrer">Storywell</a> ·
				<a href={SOURCE_URL} rel="noreferrer">Source</a>
			</p>
		</div>
	</footer>
{/if}

<style>
	header.site {
		border-bottom: 1px solid var(--rule);
	}
	.bar {
		display: flex;
		align-items: center;
		gap: 0.75rem 1.75rem;
		min-height: 3.75rem;
		flex-wrap: wrap;
		padding-block: 0.6rem;
	}
	.name {
		display: inline-flex;
		align-items: center;
		gap: 0.55rem;
		font-family: var(--serif);
		font-size: 1.3rem;
		line-height: 1.1;
		text-decoration: none;
	}
	.name :global(svg) {
		color: var(--accent-text);
		flex: none;
	}
	.logo {
		width: auto;
		height: 2.35rem;
		max-width: min(14rem, 50vw);
		object-fit: contain;
		object-position: left center;
	}
	@media (prefers-color-scheme: dark) {
		/* Most logos are drawn in dark ink, so they keep a pale ground under them. */
		.logo {
			padding: 0.2rem 0.35rem;
			background: #fbfbf9;
		}
	}
	.find {
		flex: 1 1 14rem;
		max-width: 26rem;
	}
	.find input {
		min-height: 2.35rem;
		padding-block: 0.3rem;
		background: transparent;
		border-color: var(--rule);
		font-size: 0.95rem;
	}
	nav {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem 1.25rem;
		margin-left: auto;
		font-size: 0.975rem;
	}
	nav a {
		text-decoration: none;
		color: var(--ink-2);
	}
	nav a:hover {
		color: var(--ink);
	}
	.desk-link {
		color: var(--accent-text);
	}
	main {
		min-height: 70vh;
	}
	footer.site {
		margin-top: 5rem;
		border-top: 1px solid var(--rule);
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.25rem 2rem;
		padding-block: 1.25rem 1.75rem;
	}
	.foot p {
		margin: 0;
		max-width: none;
	}
</style>
