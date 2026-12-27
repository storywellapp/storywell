<script lang="ts">
	import Translated from '#lib/components/Translated.svelte';
	import type { PageProps } from './$types';
	import EmbedDiscovery from '#lib/components/EmbedDiscovery.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import Wall from '#lib/components/Wall.svelte';
	import ArchiveMap from '#lib/map/ArchiveMap.svelte';
	import { FAR, HERE, describeDistance } from '#lib/shared/geo.ts';
	import { renderMarkdown } from '#lib/shared/markdown.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	const place = $derived(data.place);
	const base = $derived(`/c/${data.collection?.slug}`);
	const points = $derived([
		...(data.point ? [{ id: place.id, name: place.name, ...data.point }] : []),
		...data.near.map((one) => ({ id: one.id, name: one.name, ...one.point, href: `/p/${one.id}` }))
	]);
	let map = $state<ArchiveMap>();
	const near = (meters: number) => {
		const words = describeDistance(meters, t);
		return meters < HERE ? t('next to it') : meters > FAR ? '' : t('{distance} away', { distance: words });
	};
</script>

<svelte:head>
	<title>{place.name} · {data.collection?.title}</title>
	{#if place.summary}<meta name="description" content={place.summary.slice(0, 200)} />{/if}
	{#if place.status !== 'published' || place.access !== 'public'}<meta name="robots" content="noindex" />{/if}
</svelte:head>
<EmbedDiscovery on={data.shareable} />

<div class={['top', { alone: !data.point }]}>
	<header>
		{#if place.status !== 'published'}<p class="notice">{t('Not public yet.')}{#if data.steward} <a href="/desk/places/{place.id}">{t('Edit')}</a>{/if}</p>{/if}
		<p class="label"><a href="{base}/places">{t('Places')}</a> · <a lang={t.own(data.collection?.title)} href={base}>{data.collection?.title}</a></p>
		<h1>{place.name}</h1>
		<Translated of={[place.summary]} />
		{#if place.summary}<div class="text"><Markdown words={place.summary} blocks={renderMarkdown(place.summary)} /></div>{/if}
		{#each data.tours as tour (tour.slug)}
			<a class="btn quiet" href="{base}/tours/{tour.slug}#stop-{tour.n}"><Icon name="walk" size={18} /> {t('Stop {n} on {title}', { n: tour.n, title: tour.title })}</a>
		{/each}
		{#if data.point}
			{#if data.point.approximate}
				<p class="muted small">{t('The map shows the area within about a kilometer, not the exact spot.')}</p>
			{:else}
				<p class="small"><a href="https://www.openstreetmap.org/?mlat={data.point.lat}&mlon={data.point.lng}#map=18/{data.point.lat}/{data.point.lng}" rel="noreferrer noopener" target="_blank">{t('Open in OpenStreetMap')}</a> <span class="muted">· {data.point.lat.toFixed(5)}, {data.point.lng.toFixed(5)}</span></p>
			{/if}
		{:else}
			<div class="unshown">
				<Icon name="lock" size={22} />
				<div>
					<p><strong>{t('The location is not shown.')}</strong></p>
					<p>{t('Some places, such as graves, sacred sites and homes, are kept off maps out of respect for the people closest to them.')}</p>
				</div>
			</div>
		{/if}
	</header>
	{#if data.point}
		<div class="map">
			<ArchiveMap bind:this={map} {points} current={place.id} source={data.map.source} streets={data.streets} height="max(24rem, 62svh)" label={t('Where it is')} onready={() => map?.fly(place.id, { duration: 0 })} />
		</div>
	{/if}
</div>

<div class="page">
	{#if data.items.length}
		<section aria-labelledby="from">
			<h2 id="from">{t('From here')}</h2>
			<Wall items={data.items} heading="h3" />
			{#if data.notes.length}
				<ul class="plain notes">{#each data.notes as one (one.accession)}<li><a lang={t.own(one.title)} href="/i/{one.accession}">{one.title}</a>. <span lang={t.own(one.note)}>{one.note}</span></li>{/each}</ul>
			{/if}
		</section>
	{/if}
	{#if data.near.length}
		<section aria-labelledby="near">
			<h2 id="near">{t('Other places nearby')}</h2>
			<ul class="plain others">
				{#each data.near as one (one.id)}<li><a href="/p/{one.id}"><Icon name="pin" size={20} /> <span>{one.name}{#if near(one.meters)}<small>{near(one.meters)}</small>{/if}</span></a></li>{/each}
			</ul>
		</section>
	{/if}
</div>

<style>
	.top {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
		gap: clamp(1.5rem, 4vw, 3.5rem);
		padding-left: max(var(--gutter), calc((100vw - var(--page)) / 2 + var(--gutter)));
		margin-bottom: clamp(2rem, 5vw, 4rem);
	}
	.top.alone {
		grid-template-columns: minmax(0, 46rem);
		padding-right: var(--gutter);
	}
	header {
		display: grid;
		align-content: center;
		justify-items: start;
		gap: 0.9rem;
		padding-block: clamp(2rem, 5vw, 4rem);
	}
	header > * {
		margin: 0;
	}
	header .label a {
		color: inherit;
	}
	h1 {
		font-size: calc(clamp(2.6rem, 6vw, 5rem) * var(--title-size));
		line-height: 0.98;
		text-wrap: balance;
	}
	.text :global(p) {
		font-family: var(--read);
		font-size: 1.2rem;
		line-height: 1.65;
	}
	.map > :global(.room) {
		border-radius: 0 0 0 var(--r-3);
	}
	.map > :global(.frame) {
		height: 100%;
		min-height: 62svh;
		border-radius: 0 0 0 var(--r-3);
	}
	.unshown {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 0.9rem;
		padding: 1.1rem 1.25rem;
		background: var(--wash);
		border-radius: var(--r-2);
	}
	.unshown p {
		margin: 0 0 0.25rem;
	}
	section {
		margin-bottom: clamp(2.5rem, 6vw, 4.5rem);
	}
	section h2 {
		margin: 0 0 1.25rem;
		font-size: calc(clamp(1.6rem, 3vw, 2.3rem) * var(--title-size));
	}
	.notes {
		max-width: 46rem;
		margin-top: 1.5rem;
	}
	.notes li {
		padding: 0.6rem 0;
		border-top: 1px solid var(--rule);
	}
	.others {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr));
		gap: 0.6rem;
	}
	.others a {
		display: flex;
		gap: 0.7rem;
		align-items: center;
		height: 100%;
		padding: 0.85rem 1rem;
		font-weight: 600;
		color: inherit;
		text-decoration: none;
		background: var(--wash);
		border-radius: var(--r-2);
		transition: background 0.18s;
	}
	.others a:hover {
		background: var(--tile-1);
	}
	small {
		display: block;
		font-size: 0.9rem;
		font-weight: 400;
		color: var(--ink-2);
	}
	@media (max-width: 56rem) {
		.top {
			grid-template-columns: minmax(0, 1fr);
			gap: 0;
			padding-inline: var(--gutter);
		}
		header {
			padding-block: 1.75rem 1.5rem;
		}
		.map > :global(.frame) {
			min-height: 0;
			height: 52svh;
			border-radius: var(--r-2);
		}
	}
</style>
