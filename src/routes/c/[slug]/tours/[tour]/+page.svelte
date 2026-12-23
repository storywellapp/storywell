<script lang="ts">
	import type { PageProps } from './$types';
	import Markdown from '#lib/components/Markdown.svelte';
	import PlaceMap from '#lib/components/PlaceMap.svelte';
	import { distance } from '#lib/shared/geo.ts';
	import { renderMarkdown } from '#lib/shared/markdown.ts';

	let { data }: PageProps = $props();
	const tour = $derived(data.tour);
	const base = $derived(`/c/${data.collection.slug}/tours/${tour.slug}`);
	const points = $derived(
		data.stops
			.filter((stop) => stop.place.point)
			.map((stop) => ({ id: `${stop.place.id}-${stop.n}`, name: stop.title, lat: stop.place.point!.lat, lng: stop.place.point!.lng, approximate: stop.place.point!.approximate, n: stop.n, href: `${base}/${stop.n}` }))
	);
	const voices = $derived(data.stops.filter((stop) => stop.voice).length);
	const walk = $derived.by(() => {
		const exact = points.filter((p) => !p.approximate);
		let meters = 0;
		for (let i = 1; i < exact.length; i++) meters += distance(exact[i - 1], exact[i]);
		return meters > 50 && tour.travel !== 'anywhere' ? `${(meters / 1609.34).toFixed(1)} miles between stops, as the crow flies` : '';
	});
</script>

<svelte:head>
	<title>{tour.title} · {data.collection.title}</title>
	{#if tour.summary}<meta name="description" content={tour.summary.slice(0, 200)} />{/if}
	{#if tour.status !== 'published' || tour.access !== 'public'}<meta name="robots" content="noindex" />{/if}
</svelte:head>

<div class="page">
	{#if tour.status !== 'published'}<p class="notice banner">Not public yet.{#if data.steward} <a href="/desk/places/tours/{tour.id}">Edit</a>{/if}</p>{/if}
	<header>
		<p class="label">{tour.travel === 'walk' ? 'Walking tour' : 'Tour'} · <a href="/c/{data.collection.slug}/places">{data.collection.title}</a></p>
		<h1>{tour.title}</h1>
		{#if tour.summary}<p class="lede">{tour.summary}</p>{/if}
		<p class="facts label">{data.stops.length} stops{voices ? ` · ${voices} with something to hear` : ''}{tour.length_note ? ` · ${tour.length_note}` : ''}{walk ? ` · ${walk}` : ''}</p>
		{#if data.stops.length}
			<p class="row"><a class="btn start" href="{base}/walk">{tour.travel === 'walk' ? 'Start the walk' : 'Start the tour'}</a> <span class="muted">On foot or from home. <a href="{base}/paper">Print it</a></span></p>
		{/if}
	</header>

	{#if tour.care_note}
		<aside class="care">
			<p class="label">Before you go</p>
			<p>{tour.care_note}</p>
		</aside>
	{/if}

	<div class="layout">
		{#if points.length}<div class="map"><PlaceMap {points} streets={data.streets} route height={420} label="The route" /></div>{/if}
		<ol class="plain stops">
			{#each data.stops as stop (stop.n)}
				<li>
					<a href="{base}/{stop.n}">
						<span class="n number">{stop.n}</span>
						<span>
							<span class="stop-title">{stop.title}</span>
							{#if stop.title !== stop.place.name}<span class="muted small">{stop.place.name}</span>{/if}
						</span>
					</a>
				</li>
			{/each}
		</ol>
	</div>
	{#if tour.credits}<section class="credits"><h2 class="label">Credits</h2><Markdown blocks={renderMarkdown(tour.credits)} /></section>{/if}
	<p class="muted small privacy">If you use your location on the walk, it stays on your phone. This site never receives it.</p>
</div>

<style>
	header {
		max-width: 44rem;
		padding-block: 3rem 1.5rem;
	}
	header .label a {
		color: inherit;
	}
	h1 {
		margin: 0.5rem 0 1rem;
		font-size: clamp(2.5rem, 6.5vw, 4rem);
		line-height: 1.02;
	}
	.facts {
		margin-bottom: 1.5rem;
	}
	.start {
		min-height: 3rem;
		padding-inline: 1.5rem;
	}
	.care {
		max-width: 44rem;
		margin-bottom: 2rem;
		padding: 1rem 1.25rem;
		border-left: 3px solid var(--warn);
		background: color-mix(in srgb, var(--warn) 6%, transparent);
	}
	.care p {
		margin: 0.2rem 0;
	}
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1.5fr) minmax(15rem, 1fr);
		gap: 2rem;
		align-items: start;
	}
	.stops li + li {
		border-top: 1px solid var(--rule);
	}
	.stops a {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.9rem;
		align-items: center;
		padding: 0.8rem 0;
		color: inherit;
		text-decoration: none;
	}
	.stops a > span:last-child {
		display: grid;
	}
	.n {
		display: grid;
		place-items: center;
		width: 2rem;
		height: 2rem;
		border-radius: 50%;
		background: var(--accent-text);
		color: var(--on-accent);
		font-size: 0.82rem;
	}
	.stop-title {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.2rem;
	}
	.stops a:hover .stop-title {
		color: var(--accent-text);
	}
	.credits {
		max-width: 44rem;
		margin-top: 2.5rem;
	}
	.privacy {
		margin-top: 2rem;
	}
	@media (max-width: 52rem) {
		.layout {
			grid-template-columns: 1fr;
		}
	}
</style>
