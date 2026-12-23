<script lang="ts">
	import type { PageProps } from './$types';
	import EmbedDiscovery from '#lib/components/EmbedDiscovery.svelte';
	import ItemThumb from '#lib/components/ItemThumb.svelte';
	import ArchiveMap from '#lib/map/ArchiveMap.svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import { renderMarkdown } from '#lib/shared/markdown.ts';

	let { data }: PageProps = $props();
	const place = $derived(data.place);
</script>

<svelte:head>
	<title>{place.name} · {data.collection?.title}</title>
	{#if place.summary}<meta name="description" content={place.summary.slice(0, 200)} />{/if}
	{#if place.status !== 'published' || place.access !== 'public'}<meta name="robots" content="noindex" />{/if}
</svelte:head>
<EmbedDiscovery on={data.shareable} />

<div class="page">
	{#if place.status !== 'published'}<p class="notice banner">Not public yet.{#if data.steward} <a href="/desk/places/{place.id}">Edit</a>{/if}</p>{/if}
	<div class="top">
		<header>
			<p class="label"><a href="/c/{data.collection?.slug}/places">Places</a> · <a href="/c/{data.collection?.slug}">{data.collection?.title}</a></p>
			<h1>{place.name}</h1>
			{#if place.summary}<div class="text"><Markdown blocks={renderMarkdown(place.summary)} /></div>{/if}
			{#if data.tours.length}
				<p class="tours">On the walk{data.tours.length > 1 ? 's' : ''}: {#each data.tours as tour, i (tour.slug)}{i ? ', ' : ''}<a href="/c/{data.collection?.slug}/tours/{tour.slug}/{tour.n}">{tour.title}</a>{/each}</p>
			{/if}
		</header>
		<aside class="where">
			{#if data.point}
				<ArchiveMap points={[{ id: place.id, name: place.name, lat: data.point.lat, lng: data.point.lng, approximate: data.point.approximate }]} source={data.map.source} streets={data.streets} height={data.map.source ? 380 : 300} names={false} label="Where it is" />
				{#if data.point.approximate}
					<p class="muted small">Shown within about a kilometer, at the stewards’ choice.</p>
				{:else}
					<p class="small"><a href="https://www.openstreetmap.org/?mlat={data.point.lat}&mlon={data.point.lng}#map=18/{data.point.lat}/{data.point.lng}" rel="noreferrer noopener" target="_blank">Open in a map</a> <span class="muted">· {data.point.lat.toFixed(5)}, {data.point.lng.toFixed(5)}</span></p>
				{/if}
			{:else}
				<div class="unshown">
					<p>The location is not shown.</p>
					<p class="muted small">Some places, such as graves, sacred sites and homes, are kept off maps out of respect for the people closest to them.</p>
				</div>
			{/if}
		</aside>
	</div>

	{#if data.items.length}
		<section class="ledger">
			<div class="margin label">From the archive</div>
			<div class="body">
				<ul class="plain items">
					{#each data.items as item (item.accession)}
						<li>
							<a href="/i/{item.accession}">
								<ItemThumb thumb={item.thumb} title={item.title} kind={item.kind} date={item.date_text} noted={item.noted} />
								<span class="item-title">{item.title}</span>
								{#if item.note}<span class="muted small">{item.note}</span>{/if}
							</a>
						</li>
					{/each}
				</ul>
			</div>
		</section>
	{/if}
</div>

<style>
	.top {
		display: grid;
		grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
		gap: clamp(1.5rem, 4vw, 3.5rem);
		padding-block: 3rem 2.5rem;
		align-items: start;
	}
	header .label a {
		color: inherit;
	}
	h1 {
		margin: 0.5rem 0 1rem;
		font-size: clamp(2.4rem, 6vw, 3.75rem);
		line-height: 1.04;
	}
	.text :global(p) {
		font-family: var(--serif);
		font-size: 1.2rem;
		line-height: 1.65;
	}
	.tours {
		margin-top: 1.25rem;
		font-size: 0.95rem;
	}
	.where .small {
		margin-top: 0.5rem;
	}
	.unshown {
		padding: 1.5rem;
		border: 1px dashed var(--rule-2);
		border-radius: var(--r);
	}
	.unshown p {
		margin: 0.2rem 0;
	}
	.items {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
		gap: 1.5rem;
	}
	.items a {
		display: grid;
		gap: 0.5rem;
		color: inherit;
		text-decoration: none;
		align-content: start;
	}
	.item-title {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.02rem;
		line-height: 1.3;
	}
	.items a:hover .item-title {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	@media (max-width: 48rem) {
		.top {
			grid-template-columns: 1fr;
		}
	}
</style>
