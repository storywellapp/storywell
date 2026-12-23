<script lang="ts">
	import type { PageProps } from './$types';
	import Markdown from '#lib/components/Markdown.svelte';
	import ArchiveMap from '#lib/map/ArchiveMap.svelte';
	import { renderMarkdown } from '#lib/shared/markdown.ts';
	import Shown from '#lib/tour/Shown.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	const tour = $derived(data.tour);
	const points = $derived(
		data.stops.filter((stop) => stop.place.point).map((stop) => ({ id: `${stop.place.id}-${stop.n}`, name: stop.title, lat: stop.place.point!.lat, lng: stop.place.point!.lng, approximate: stop.place.point!.approximate, n: stop.n }))
	);
</script>

<svelte:head>
	<title>{t('{title}, on paper', { title: tour.title })} · {data.collection.title}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page paper">
	<div class="screen-only spread">
		<p class="muted">{t('This is what prints. The buttons and menus stay behind.')}</p>
		<div class="row"><a class="btn quiet" href="/c/{data.collection.slug}/tours/{tour.slug}">{t('Back to the tour')}</a><button class="btn" onclick={() => print()}>{t('Print')}</button></div>
	</div>

	<div class="opening">
		<div>
			<p lang={t.own(data.collection.title)} class="label">{data.collection.title}</p>
			<h1 lang={t.own(tour.title)}>{tour.title}</h1>
			{#if tour.summary}<p lang={t.own(tour.summary)} class="lede">{tour.summary}</p>{/if}
			<p>{t.n(data.stops.length, '{n} stop', '{n} stops')}{tour.length_note ? `. ${tour.length_note}` : ''}.</p>
			{#if tour.care_note}<p class="care"><strong>{t('Before you go.')}</strong> <span lang={t.own(tour.care_note)}>{tour.care_note}</span></p>{/if}
		</div>
		<div class="code">
			<svg viewBox="-2 -2 {data.qr.size + 4} {data.qr.size + 4}" role="img" aria-label={t('QR code for {address}', { address: data.address })} shape-rendering="crispEdges">
				<rect x="-2" y="-2" width={data.qr.size + 4} height={data.qr.size + 4} fill="#fff" />
				<path d={data.qr.d} fill="#111" />
			</svg>
			<p>{t('To hear the recordings: {address}', { address: data.address.replace(/^https?:\/\//, '') })}</p>
		</div>
	</div>

	{#if points.length}<div class="map"><ArchiveMap {points} streets={data.streets} source={data.map.source} route={data.map.route} walked={1} height={420} label={t('The route')} controls={false} paper /></div>{/if}

	{#each data.stops as stop (stop.n)}
		<section>
			<h2><span class="n number">{stop.n}</span> {stop.title}</h2>
			{#if stop.landmark}<p class="find"><strong>{t('Look for:')}</strong> <span lang={t.own(stop.landmark)}>{stop.landmark}</span></p>{/if}
			{#if stop.body}<Markdown words={stop.body} blocks={renderMarkdown(stop.body)} />{/if}
			{#if stop.voice?.lines.length}
				<blockquote>{#each stop.voice.lines as line, i (line.at)}<p lang={t.own()}>{#if line.speaker && line.speaker !== stop.voice.lines[i - 1]?.speaker}<strong>{line.speaker}:</strong>{/if} {line.text}</p>{/each}</blockquote>
			{/if}
			<div class="pictures">{#each [...(stop.pair ? [stop.pair.then, stop.pair.now] : []), ...stop.pictures, ...(stop.around ? [stop.around] : [])] as picture (picture.accession)}<Shown {picture} small />{/each}</div>
			{#if stop.sources.length}<div class="sources">{#each stop.sources as line, i (i)}<Markdown blocks={renderMarkdown(line)} />{/each}</div>{/if}
			{#if stop.onward && stop.n < data.stops.length}<p class="find onward"><strong>{t('To stop {n}:', { n: stop.n + 1 })}</strong> <span lang={t.own(stop.onward)}>{stop.onward}</span></p>{/if}
		</section>
	{/each}
	{#if tour.credits}<section class="sources"><Markdown blocks={renderMarkdown(tour.credits)} /></section>{/if}
</div>

<style>
	/* Paper is white whatever the look, so that what is on the screen is what comes out of the printer. */
	.paper {
		--ink: #15161c;
		--ink-2: #454753;
		--ink-3: #55575f;
		--rule: #cfd0d6;
		--rule-2: #9a9ca6;
		--wash: #f1f1ee;
		--ground: #fff;
		color: var(--ink);
		background: #fff;
		max-width: 50rem;
		margin-block: 1.5rem 3rem;
		padding: clamp(1.25rem, 5vw, 3rem);
		border-radius: var(--r-2);
		box-shadow: var(--lift);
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
		font-size: calc(clamp(2.4rem, 7vw, 3.6rem) * var(--title-size));
		line-height: 1;
	}
	.code p {
		margin: 0.4rem 0 0;
		font-size: 0.72rem;
		overflow-wrap: anywhere;
	}
	.care {
		padding-left: 0.8rem;
		border-left: 3px solid var(--accent);
	}
	.map {
		max-width: 42.5rem;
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
		font-size: calc(1.7rem * var(--title-size));
		break-after: avoid;
	}
	.n {
		display: grid;
		flex: none;
		place-items: center;
		width: 2.1rem;
		height: 2.1rem;
		color: #fff;
		background: var(--ink);
		border-radius: 50%;
		font-size: 1rem;
		print-color-adjust: exact;
		-webkit-print-color-adjust: exact;
	}
	section :global(p) {
		line-height: 1.55;
	}
	blockquote {
		margin: 1rem 0;
		padding-left: 1rem;
		border-left: 2px solid var(--rule-2);
		font-family: var(--read);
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
			margin: 0;
			padding: 0;
			box-shadow: none;
		}
	}
</style>
