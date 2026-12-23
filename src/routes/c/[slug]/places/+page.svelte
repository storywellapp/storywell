<script lang="ts">
	import type { PageProps } from './$types';
	import ArchiveMap from '#lib/map/ArchiveMap.svelte';

	let { data }: PageProps = $props();
	const onMap = $derived(
		data.places.filter((place) => place.point).map((place) => ({ id: place.id, name: place.name, lat: place.point!.lat, lng: place.point!.lng, approximate: place.point!.approximate, href: `/p/${place.id}` }))
	);
	const hidden = $derived(data.places.filter((place) => !place.point).length);
</script>

<svelte:head><title>Places · {data.collection.title}</title></svelte:head>

<div class="page">
	<header>
		<p class="label"><a href="/c/{data.collection.slug}">{data.collection.title}</a></p>
		<h1>Places</h1>
		<p class="lede">Where the records happened.</p>
	</header>

	{#if data.tours.length}
		<section class="tours" aria-labelledby="tours">
			<h2 id="tours" class="label">Walking tours</h2>
			<ul class="plain tour-list">
				{#each data.tours as tour (tour.slug)}
					<li>
						<a href="/c/{data.collection.slug}/tours/{tour.slug}" class="tour">
							<span class="tour-title">{tour.title}</span>
							{#if tour.summary}<span class="muted">{tour.summary}</span>{/if}
							<span class="label">{tour.stops} stops{tour.length_note ? ` · ${tour.length_note}` : ''}{tour.status !== 'published' ? ' · not public yet' : ''}</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if data.places.length}
		<div class="layout">
			{#if onMap.length}
				<div class="map"><ArchiveMap points={onMap} source={data.map.source} overlays={data.map.overlays} streets={data.streets} height={data.map.source ? 560 : 460} label="Places in this collection" /></div>
			{/if}
			<ul class="plain list">
				{#each data.places as place (place.id)}
					<li>
						<a href="/p/{place.id}" class="place">
							<span class="place-name">{place.name}</span>
							{#if place.summary}<span class="muted clip">{place.summary}</span>{/if}
							<span class="label">{place.point ? (place.point.approximate ? 'Approximate location' : 'On the map') : 'Location not shown'}{place.status !== 'published' ? ' · not public yet' : ''}</span>
						</a>
					</li>
				{/each}
			</ul>
		</div>
		{#if hidden}<p class="muted small note">Some places are not shown on the map, out of respect for graves, sacred sites and private homes.</p>{/if}
	{:else}
		<p class="muted">There are no places here yet.</p>
	{/if}
</div>

<style>
	header {
		padding-block: 3rem 2rem;
	}
	header .label a {
		color: inherit;
	}
	.tours {
		margin-bottom: 2.5rem;
	}
	.tour-list {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr));
		gap: 1rem;
		margin-top: 0.75rem;
	}
	.tour {
		display: grid;
		gap: 0.3rem;
		height: 100%;
		padding: 1.1rem 1.2rem;
		border: 1px solid var(--rule);
		border-left: 3px solid var(--accent-text);
		border-radius: 4px;
		background: var(--raised);
		color: inherit;
		text-decoration: none;
	}
	.tour:hover {
		border-color: var(--accent-text);
	}
	.tour-title {
		font-family: var(--serif);
		font-size: 1.35rem;
	}
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1.6fr) minmax(16rem, 1fr);
		gap: 2rem;
		align-items: start;
	}
	.list li + li {
		border-top: 1px solid var(--rule);
	}
	.place {
		display: grid;
		gap: 0.2rem;
		padding: 0.85rem 0;
		color: inherit;
		text-decoration: none;
	}
	.place-name {
		font-family: var(--serif);
		font-size: 1.2rem;
	}
	.place:hover .place-name {
		color: var(--accent-text);
	}
	.clip {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.note {
		margin-top: 1.5rem;
	}
	@media (max-width: 52rem) {
		.layout {
			grid-template-columns: 1fr;
		}
	}
</style>
