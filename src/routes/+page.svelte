<script lang="ts">
	import type { PageProps } from './$types';
	import CollectionList from '#lib/components/CollectionList.svelte';
	import ExhibitCovers from '#lib/components/ExhibitCovers.svelte';
	import Wall from '#lib/components/Wall.svelte';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.site.name}</title>
	{#if data.site.tagline}<meta name="description" content={data.site.tagline} />{/if}
</svelte:head>

<div class="page">
	<section class="hero">
		<h1>{data.site.name}</h1>
		{#if data.site.tagline}<p class="lede">{data.site.tagline}</p>{/if}
	</section>

	{#if data.list}
		<CollectionList list={data.list} />
	{:else}
	{#each data.sections as section (section.id)}
		<section class="collection">
			<div class="spread head">
				<h2><a href="/c/{section.slug}">{section.title}</a></h2>
				<a class="label" href="/c/{section.slug}">
					{section.count} {section.count === 1 ? 'item' : 'items'}
				</a>
			</div>
			{#if section.summary}<p class="muted summary">{section.summary}</p>{/if}
			{#if section.exhibits.length}<ExhibitCovers exhibits={section.exhibits} collection={section.slug} heading="h3" />{/if}
			{#if section.items.length}
				<Wall items={section.items} />
			{:else}
				<p class="muted">Nothing has been published here yet.</p>
			{/if}
		</section>
	{:else}
		<p class="muted">Nothing has been published yet.</p>
	{/each}
	{/if}
</div>

<style>
	.hero {
		padding-block: clamp(3rem, 9vw, 7rem) clamp(2rem, 5vw, 4rem);
	}
	.hero h1 {
		max-width: 16ch;
	}
	.hero .lede {
		margin-top: 1.25rem;
	}
	.collection {
		padding-block: 1.25rem 3.5rem;
		border-top: 1px solid var(--rule);
	}
	.head {
		margin-bottom: 0.5rem;
	}
	h2 a {
		text-decoration: none;
	}
	.summary {
		margin-bottom: 2rem;
	}
	.label {
		text-decoration: none;
	}
</style>
