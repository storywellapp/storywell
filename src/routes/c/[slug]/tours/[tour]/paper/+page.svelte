<script lang="ts">
	import type { PageProps } from './$types';
	import Markdown from '#lib/components/Markdown.svelte';
	import PlaceMap from '#lib/components/PlaceMap.svelte';
	import { renderMarkdown } from '#lib/shared/markdown.ts';
	import Shown from '#lib/tour/Shown.svelte';

	let { data }: PageProps = $props();
	const tour = $derived(data.tour);
	const points = $derived(
		data.stops.filter((stop) => stop.place.point).map((stop) => ({ id: `${stop.place.id}-${stop.n}`, name: stop.title, lat: stop.place.point!.lat, lng: stop.place.point!.lng, approximate: stop.place.point!.approximate, n: stop.n }))
	);
</script>

<svelte:head>
	<title>{tour.title}, on paper · {data.collection.title}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page paper">
	<div class="screen-only spread">
		<p class="muted">The whole walk on paper. It prints without the buttons and menus.</p>
		<div class="row"><a class="btn quiet" href="/c/{data.collection.slug}/tours/{tour.slug}">Back</a><button class="btn" onclick={() => print()}>Print</button></div>
	</div>

	<div class="opening">
		<div>
			<p class="label">{data.collection.title}</p>
			<h1>{tour.title}</h1>
			{#if tour.summary}<p class="lede">{tour.summary}</p>{/if}
			<p>{data.stops.length} stops{tour.length_note ? `. ${tour.length_note}` : ''}.</p>
			{#if tour.care_note}<p class="care"><strong>Before you go.</strong> {tour.care_note}</p>{/if}
		</div>
		<div class="code">
			<svg viewBox="-2 -2 {data.qr.size + 4} {data.qr.size + 4}" role="img" aria-label="QR code for {data.address}" shape-rendering="crispEdges">
				<rect x="-2" y="-2" width={data.qr.size + 4} height={data.qr.size + 4} fill="#fff" />
				<path d={data.qr.d} fill="#111" />
			</svg>
			<p>To hear the recordings: {data.address.replace(/^https?:\/\//, '')}</p>
		</div>
	</div>

	{#if points.length}<div class="map"><PlaceMap {points} streets={data.streets} route height={420} label="The route" /></div>{/if}

	{#each data.stops as stop (stop.n)}
		<section>
			<h2><span class="n number">{stop.n}</span> {stop.title}</h2>
			{#if stop.landmark}<p class="find"><strong>Look for:</strong> {stop.landmark}</p>{/if}
			{#if stop.body}<Markdown blocks={renderMarkdown(stop.body)} />{/if}
			{#if stop.voice?.lines.length}
				<blockquote>{#each stop.voice.lines as line (line.at)}<p>{#if line.speaker}<strong>{line.speaker}:</strong>{/if} {line.text}</p>{/each}</blockquote>
			{/if}
			<div class="pictures">{#each [...(stop.pair ? [stop.pair.then, stop.pair.now] : []), ...stop.pictures, ...(stop.around ? [stop.around] : [])] as picture (picture.accession)}<Shown {picture} small />{/each}</div>
			{#if stop.sources.length}<div class="sources">{#each stop.sources as line, i (i)}<Markdown blocks={renderMarkdown(line)} />{/each}</div>{/if}
			{#if stop.onward && stop.n < data.stops.length}<p class="find onward"><strong>To stop {stop.n + 1}:</strong> {stop.onward}</p>{/if}
		</section>
	{/each}
	{#if tour.credits}<section class="sources"><Markdown blocks={renderMarkdown(tour.credits)} /></section>{/if}
</div>

<style>
	.paper {
		max-width: 48rem;
		padding-block: 2rem 4rem;
	}
	.screen-only {
		margin-bottom: 2rem;
		align-items: center;
	}
	.opening {
		display: grid;
		grid-template-columns: 1fr 8rem;
		gap: 2rem;
	}
	h1 {
		margin: 0.3rem 0 0.8rem;
		font-size: 2.6rem;
		line-height: 1.05;
	}
	.code p {
		margin: 0.4rem 0 0;
		font-size: 0.72rem;
		overflow-wrap: anywhere;
	}
	.care {
		padding-left: 0.8rem;
		border-left: 3px solid var(--warn);
	}
	.map {
		margin: 1.5rem 0;
	}
	section {
		margin-top: 1.75rem;
		padding-top: 1.25rem;
		border-top: 1px solid var(--rule);
	}
	h2 {
		display: flex;
		align-items: center;
		gap: 0.7rem;
		margin: 0 0 0.6rem;
		font-size: 1.6rem;
		break-after: avoid;
	}
	.n {
		display: grid;
		flex: none;
		place-items: center;
		width: 2rem;
		height: 2rem;
		border: 1.5px solid currentColor;
		border-radius: 50%;
		font-size: 0.85rem;
	}
	section :global(p) {
		line-height: 1.55;
	}
	blockquote {
		margin: 1rem 0;
		padding-left: 1rem;
		border-left: 2px solid var(--rule-2);
		font-family: var(--serif);
	}
	blockquote p {
		margin: 0 0 0.4rem;
	}
	.pictures {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1.25rem;
	}
	.pictures > :global(figure) {
		flex: 1 1 14rem;
		break-inside: avoid;
	}
	.sources {
		font-size: 0.85rem;
		color: var(--ink-2);
	}
	.sources :global(p) {
		margin: 0 0 0.25rem;
	}
	.onward {
		font-weight: 500;
	}
	@media (max-width: 34rem) {
		.opening {
			grid-template-columns: 1fr;
		}
		.code svg {
			width: 7rem;
		}
	}
	@media print {
		.screen-only {
			display: none !important;
		}
		.paper {
			max-width: none;
			padding: 0;
		}
	}
</style>
