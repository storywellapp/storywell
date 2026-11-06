<script lang="ts">
	import type { PageProps } from './$types';
	import ItemThumb from '#lib/components/ItemThumb.svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import PlaceMap from '#lib/components/PlaceMap.svelte';
	import { bearing, compass, describeDistance, distance } from '#lib/shared/geo.ts';
	import { renderMarkdown } from '#lib/shared/markdown.ts';
	import { formatTime } from '#lib/shared/transcript.ts';
	import { kindLabel } from '#lib/shared/vocab.ts';

	let { data }: PageProps = $props();
	const stop = $derived(data.stop);
	const base = $derived(`/c/${data.collection.slug}/tours/${data.tour.slug}`);
	const total = $derived(data.stops.length);
	const previous = $derived(data.stops.find((s) => s.n === stop.n - 1));
	const next = $derived(data.stops.find((s) => s.n === stop.n + 1));

	let you = $state<{ lat: number; lng: number } | null>(null);
	let status = $state('');
	let watcher = $state<number | null>(null);

	const away = $derived.by(() => {
		if (!you || !stop.place.point) return '';
		const meters = distance(you, stop.place.point);
		const words = describeDistance(meters);
		if (words === 'here') return 'You are here.';
		if (stop.place.point.approximate) return `About ${words} from you, roughly ${compass(bearing(you, stop.place.point))}.`;
		return `${words[0].toUpperCase()}${words.slice(1)} ${compass(bearing(you, stop.place.point))} of you.`;
	});

	function locate() {
		if (watcher !== null) {
			navigator.geolocation.clearWatch(watcher);
			watcher = null;
			you = null;
			status = '';
			return;
		}
		if (!navigator.geolocation) {
			status = 'This browser cannot find its location.';
			return;
		}
		status = 'Finding where you are…';
		watcher = navigator.geolocation.watchPosition(
			(position) => {
				you = { lat: position.coords.latitude, lng: position.coords.longitude };
				status = '';
			},
			() => {
				status = 'Your location could not be found. You can still follow the stops in order.';
				watcher = null;
			},
			{ enableHighAccuracy: true, maximumAge: 10000 }
		);
	}

	$effect(() => () => {
		if (watcher !== null) navigator.geolocation.clearWatch(watcher);
	});
</script>

<svelte:head>
	<title>{stop.n}. {stop.title} · {data.tour.title}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page stop-page">
	<nav class="crumbs label" aria-label="Tour">
		<a href={base}>{data.tour.title}</a>
		<span>Stop {stop.n} of {total}</span>
	</nav>
	<div class="progress" aria-hidden="true"><span style:width="{(stop.n / total) * 100}%"></span></div>

	<header>
		<span class="n number" aria-hidden="true">{stop.n}</span>
		<div>
			<h1>{stop.title}</h1>
			{#if stop.title !== stop.place.name}<p class="muted"><a href="/p/{stop.place.id}">{stop.place.name}</a></p>{/if}
		</div>
	</header>

	{#if stop.place.point}
		<div class="finding">
			<div class="map">
				<PlaceMap
					points={(stop.place.point.approximate ? [stop] : data.stops.filter((s) => s.place.point && !s.place.point.approximate)).map((s) => ({ id: `${s.place.id}-${s.n}`, name: s.n === stop.n ? s.title : '', lat: s.place.point!.lat, lng: s.place.point!.lng, approximate: s.place.point!.approximate, n: s.n, href: `${base}/${s.n}` }))}
					current="{stop.place.id}-{stop.n}"
					route
					you={you && stop.place.point && distance(you, stop.place.point) < 3000 ? you : null}
					height={260}
					label="Where this stop is"
				/>
			</div>
			<div class="where">
				<button class="btn quiet" type="button" onclick={locate}>{watcher !== null ? 'Stop using my location' : 'Use my location'}</button>
				{#if away}<p class="away">{away}</p>{/if}
				{#if status}<p class="muted small">{status}</p>{/if}
				{#if !stop.place.point.approximate}<p class="small"><a href="https://www.openstreetmap.org/directions?to={stop.place.point.lat}%2C{stop.place.point.lng}" rel="noreferrer noopener" target="_blank">Directions in a map</a></p>{/if}
				<p class="muted tiny">Your location stays on your phone.</p>
			</div>
		</div>
	{/if}

	{#if stop.body}<div class="text"><Markdown blocks={renderMarkdown(stop.body)} /></div>{/if}

	{#if stop.item}
		<a class="item" href="/i/{stop.item.accession}{stop.at !== null ? `?t=${stop.at}` : ''}">
			<span class="thumb">
				{#if stop.item.thumb}<ItemThumb thumb={stop.item.thumb} title={stop.item.title} kind={stop.item.kind} />
				{:else}<span class="tile" aria-hidden="true">{#if stop.at !== null}<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z" /></svg>{:else}<span class="label">{kindLabel(stop.item.kind)}</span>{/if}</span>{/if}
			</span>
			<span class="words">
				<span class="label">{stop.at !== null ? 'Listen' : 'From the archive'} · {stop.item.accession}</span>
				<span class="item-title">{stop.item.title}</span>
				{#if stop.at !== null}<span class="listen">▶ Play from {formatTime(stop.at * 1000)}</span>{/if}
			</span>
		</a>
	{/if}

	<nav class="steps" aria-label="Stops">
		{#if previous}<a class="btn quiet" href="{base}/{previous.n}" rel="prev">← {previous.n}. {previous.title}</a>{:else}<a class="btn quiet" href={base}>The route</a>{/if}
		{#if next}<a class="btn" href="{base}/{next.n}" rel="next">{next.n}. {next.title} →</a>{:else}<a class="btn" href={base}>End of the walk</a>{/if}
	</nav>
</div>

<style>
	.stop-page {
		max-width: 44rem;
		padding-block: 1.5rem 4rem;
	}
	.crumbs {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	.crumbs a {
		color: inherit;
	}
	.progress {
		height: 3px;
		margin: 0.6rem 0 2rem;
		background: var(--wash);
		border-radius: 2px;
		overflow: hidden;
	}
	.progress span {
		display: block;
		height: 100%;
		background: var(--accent-text);
	}
	header {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 1rem;
		align-items: start;
		margin-bottom: 1.5rem;
	}
	.n {
		display: grid;
		place-items: center;
		width: 2.6rem;
		height: 2.6rem;
		margin-top: 0.35rem;
		border-radius: 50%;
		background: var(--accent-text);
		color: var(--on-accent);
	}
	h1 {
		margin: 0;
		font-size: clamp(2rem, 7vw, 3rem);
		line-height: 1.05;
	}
	header p {
		margin: 0.4rem 0 0;
	}
	.finding {
		display: grid;
		grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
		gap: 1.25rem;
		align-items: start;
		margin-bottom: 2rem;
	}
	.where p {
		margin: 0.6rem 0 0;
	}
	.away {
		font-family: var(--serif);
		font-size: 1.25rem;
		line-height: 1.3;
	}
	.tiny {
		font-size: 0.8rem;
	}
	.text :global(p) {
		font-family: var(--serif);
		font-size: 1.22rem;
		line-height: 1.68;
	}
	.item {
		display: grid;
		grid-template-columns: 4.5rem 1fr;
		gap: 1.1rem;
		align-items: center;
		margin: 2rem 0;
		padding: 1rem;
		border: 1px solid var(--rule);
		border-radius: 6px;
		background: var(--raised);
		color: inherit;
		text-decoration: none;
	}
	.item:hover {
		border-color: var(--accent-text);
	}
	.tile {
		display: grid;
		place-items: center;
		aspect-ratio: 1;
		border-radius: 50%;
		background: color-mix(in srgb, var(--accent-text) 10%, transparent);
		color: var(--accent-text);
		text-align: center;
	}
	.tile svg {
		width: 40%;
		fill: currentColor;
	}
	.words {
		display: grid;
		gap: 0.25rem;
	}
	.item-title {
		font-family: var(--serif);
		font-size: 1.2rem;
		line-height: 1.25;
	}
	.listen {
		color: var(--accent-text);
		font-weight: 500;
	}
	.steps {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.75rem;
		margin-top: 2.5rem;
		padding-top: 1.5rem;
		border-top: 1px solid var(--rule);
	}
	@media (max-width: 36rem) {
		.finding {
			grid-template-columns: 1fr;
		}
		.steps .btn {
			flex: 1 1 100%;
			text-align: center;
		}
	}
</style>
