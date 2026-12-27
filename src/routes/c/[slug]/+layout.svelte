<script lang="ts">
	import type { LayoutProps } from './$types';
	import { page } from '$app/state';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data, children }: LayoutProps = $props();
	const root = $derived(`/c/${data.tabs.slug}`);
	/** An exhibit, a tour and a printed sheet are pages of their own. With one collection, the menu at the top already has these. */
	const shown = $derived(data.collections.length !== 1 && !/\/(exhibits|tours|stories|gatherings)\/\[/.test(page.route.id ?? '') && !page.route.id?.endsWith('/guide'));
	const tabs = $derived(
		(
			[
				[root, t('Items'), true],
				[`${root}/exhibits`, t('Exhibits'), data.tabs.exhibits],
				[`${root}/stories`, t('Stories'), data.tabs.stories],
				[`${root}/gatherings`, t('Gatherings'), data.tabs.gatherings],
				[`${root}/places`, t('Places'), data.tabs.map],
				[`${root}/names`, t('Names'), data.tabs.names],
				[`${root}/findings`, t('Findings'), data.tabs.findings],
				[`${root}/about`, t('About'), true]
			] as [string, string, boolean][]
		).filter(([, , on]) => on)
	);
	const home = $derived(page.url.pathname === root);
	let bar = $state<HTMLElement>();
	/** On a phone the row of tabs is wider than the screen, so the open one is brought into view. */
	$effect(() => {
		void page.url.pathname;
		const open = bar?.querySelector<HTMLElement>('[aria-current]');
		if (bar && open) bar.scrollLeft = open.offsetLeft - (bar.clientWidth - open.offsetWidth) / 2;
	});
</script>

{#if shown}
	<div class={['page top', { home }]}>
		{#if home}<h1 lang={t.own(data.tabs.title)}>{data.tabs.title}</h1>{:else}<p class="title"><a lang={t.own(data.tabs.title)} href={root}>{data.tabs.title}</a></p>{/if}
		<nav aria-label={data.tabs.title} bind:this={bar}>
			{#each tabs as [href, label] (href)}<a {href} aria-current={(href === root ? home || page.url.pathname.startsWith(`${root}/series`) : page.url.pathname.startsWith(href)) ? 'page' : undefined}>{label}</a>{/each}
		</nav>
	</div>
{/if}
{@render children()}

<style>
	.top {
		padding-top: 1.5rem;
	}
	.home {
		padding-top: clamp(2rem, 5vw, 4rem);
	}
	h1 {
		max-width: 20ch;
	}
	.title {
		margin: 0;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-stretch: var(--title-width);
		font-size: calc(1.35rem * var(--title-size));
		letter-spacing: calc(var(--title-track) * 0.7);
		line-height: 1.1;
	}
	.title a {
		text-decoration: none;
	}
	nav {
		display: flex;
		gap: 0.25rem;
		margin: 0.9rem calc(var(--gutter) * -1) 0;
		padding-inline: var(--gutter);
		overflow-x: auto;
		scrollbar-width: none;
	}
	.home nav {
		margin-top: 1.75rem;
	}
	nav a {
		flex: none;
		padding: 0.6rem 1.1rem;
		font-weight: 600;
		color: var(--ink-2);
		text-decoration: none;
		border: 1.5px solid transparent;
		border-radius: var(--r);
	}
	nav a:first-child {
		margin-left: -1.1rem;
	}
	nav a:first-child[aria-current] {
		margin-left: 0;
	}
	nav a:hover {
		background: var(--wash);
		color: var(--ink);
	}
	nav a[aria-current] {
		color: var(--ink);
		background: var(--wash);
	}
	@media print {
		.top {
			display: none;
		}
	}
</style>
