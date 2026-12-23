<script lang="ts">
	import type { PageProps } from './$types';
	import Browse from '#lib/components/Browse.svelte';

	let { data }: PageProps = $props();
	const several = $derived(data.collections.length !== 1);
</script>

<svelte:head>
	<title>{data.collection.title} · {data.site.name}</title>
	{#if data.collection.summary}<meta name="description" content={data.collection.summary} />{/if}
</svelte:head>

<div class="page">
	<section class="intro">
		{#if !several}<h1>{data.collection.title}</h1>{/if}
		{#if data.collection.summary}<p class="lede">{data.collection.summary}</p>{/if}
		<p class="links">
			<span>{data.found.total} {data.found.total === 1 ? 'item' : 'items'}</span>
			{#if data.found.choices.series.length > 1}<a href="/c/{data.collection.slug}/series">All {data.collection.seriesWord.toLowerCase()}</a>{/if}
			{#if data.guide}<a href="/c/{data.collection.slug}/guide">Guide to this collection</a>{/if}
		</p>
	</section>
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
