<script lang="ts">
	import type { PageProps } from './$types';
	import PlaceMap from '#lib/components/PlaceMap.svelte';
	import { bearing, compass, describeDistance, distance } from '#lib/shared/geo.ts';
	import { soundUrl } from '#lib/tour/files.ts';
	import StopParts from '#lib/tour/StopParts.svelte';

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
					streets={data.streets}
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

	{#if stop.landmark}<p class="find"><span class="label">Look for</span>{stop.landmark}</p>{/if}

	{#if stop.voice}
		<section class="voice" aria-label="The recording at this stop">
			<p class="label">Listen · {stop.voice.title}</p>
			{#if stop.voice.note}<p><strong>Before you listen:</strong> {stop.voice.note}</p>{/if}
			<!-- The part to play is in the address, which browsers understand without any help. -->
			<audio controls preload="none" src="{soundUrl(stop.voice.media.id)}#t={stop.voice.start}{stop.voice.end === null ? '' : `,${stop.voice.end}`}" aria-label={stop.voice.title}></audio>
			{#if stop.voice.lines.length}
				<details>
					<summary>Read the words</summary>
					{#each stop.voice.lines as line (line.at)}<p>{#if line.speaker}<span class="label">{line.speaker}</span>{/if}{line.text}</p>{/each}
				</details>
			{/if}
			<p class="muted small">From <a href="/i/{stop.voice.accession}{stop.voice.start ? `?t=${stop.voice.start}` : ''}">the whole recording</a>, {stop.voice.accession}</p>
		</section>
	{/if}

	<StopParts {stop} />
	{#if stop.onward && next}<p class="find"><span class="label">On to {next.title}</span>{stop.onward}</p>{/if}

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
		border-radius: var(--r);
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
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.25rem;
		line-height: 1.3;
	}
	.tiny {
		font-size: 0.8rem;
	}
	.find {
		margin: 0 0 1.5rem;
		font-family: var(--serif);
		font-size: 1.2rem;
		line-height: 1.5;
	}
	.find .label,
	.voice details .label {
		display: block;
	}
	.voice {
		margin: 0 0 2rem;
		padding: 1rem 1.2rem;
		border: 1px solid var(--rule);
		border-radius: var(--r-2);
		background: var(--raised);
	}
	.voice audio {
		width: 100%;
	}
	.voice p {
		margin: 0 0 0.6rem;
	}
	.voice summary {
		padding: 0.5rem 0;
		cursor: pointer;
		color: var(--accent-text);
	}
	.voice details p {
		font-family: var(--serif);
		font-size: 1.1rem;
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
