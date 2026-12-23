<script lang="ts">
	import Translated from '#lib/components/Translated.svelte';
	import type { PageProps } from './$types';
	import Browse from '#lib/components/Browse.svelte';
	import WaysIn from '#lib/components/front/WaysIn.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	const several = $derived(data.collections.length !== 1);
</script>

<svelte:head>
	<title>{data.collection.title} · {data.site.name}</title>
	{#if data.collection.summary}<meta name="description" content={data.collection.summary} />{/if}
</svelte:head>

<div class="page">
	<section class="intro">
		{#if !several}<h1 lang={t.own(data.collection.title)}>{data.collection.title}</h1>{/if}
		{#if data.collection.summary}<p lang={t.own(data.collection.summary)} class="lede">{data.collection.summary}</p>{/if}
		<Translated of={[data.collection.summary]} />
		<p class="links">
			<span>{t.n(data.found.total, '{n} item', '{n} items')}</span>
			{#if data.found.choices.series.length > 1}<a href="/c/{data.collection.slug}/series">{data.collection.seriesWord === 'Series' ? t('All series') : t('All: {name}', { name: data.collection.seriesWord })}</a>{/if}
			{#if data.guide}<a href="/c/{data.collection.slug}/guide">{t('Guide to this collection')}</a>{/if}
		</p>
	</section>
	{#if data.ways.length}
		<section class="ways" aria-labelledby="start-here">
			<h2 id="start-here">{t('Start here')}</h2>
			<WaysIn ways={data.ways} />
		</section>
		<h2 class="every">{t('Every item')}</h2>
	{/if}
	<Browse found={data.found} seriesWord={data.collection.seriesWord} />
</div>

<style>
	.intro {
		padding-block: clamp(1.25rem, 3vw, 2.25rem) clamp(1.25rem, 3vw, 2rem);
	}
	h1 {
		margin-bottom: 1rem;
		max-width: 20ch;
	}
	.lede {
		margin: 0;
		max-width: 60ch;
	}
	h2 {
		margin-bottom: 0.9rem;
		font: 600 1.25rem/1.3 var(--sans);
		letter-spacing: -0.01em;
	}
	.ways {
		margin-bottom: clamp(1.75rem, 4vw, 2.75rem);
	}
	.links {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.25rem;
		margin: 0.8rem 0 0;
		color: var(--ink-3);
	}
	.links a {
		color: var(--ink);
	}
</style>
