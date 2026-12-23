<script lang="ts">
	import type { PageProps } from './$types';
	import Icon from '#lib/components/Icon.svelte';
	import ArchiveMap from '#lib/map/ArchiveMap.svelte';
	import { FAR, HERE, bearing, compass, describeDistance, distance } from '#lib/shared/geo.ts';
	import { soundUrl } from '#lib/tour/files.ts';
	import StopParts from '#lib/tour/StopParts.svelte';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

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
		const words = describeDistance(meters, t);
		if (meters < HERE) return t('You are here.');
		if (stop.place.point.approximate) return t('About {distance} from you, roughly {direction}.', { distance: words, direction: compass(bearing(you, stop.place.point), t) });
		return meters > FAR ? t('A long way from where you are.') : t('{distance} {direction} of you.', { distance: words, direction: compass(bearing(you, stop.place.point), t) });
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
			status = t('This browser cannot find its location.');
			return;
		}
		status = t('Finding where you are…');
		watcher = navigator.geolocation.watchPosition(
			(position) => {
				you = { lat: position.coords.latitude, lng: position.coords.longitude };
				status = '';
			},
			() => {
				status = t('Your location could not be found. You can still follow the stops in order.');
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
	<nav class="crumbs" aria-label={t('Tour')}>
		<a href={base}><Icon name="left" size={18} /> {data.tour.title}</a>
		<span>{t('Stop {n} of {total}', { n: stop.n, total })}</span>
	</nav>

	<header>
		<p class="n" aria-hidden="true">{stop.n}</p>
		<h1 lang={t.own(stop.title)}>{stop.title}</h1>
		{#if stop.title !== stop.place.name}<p><a href="/p/{stop.place.id}">{stop.place.name}</a></p>{/if}
		{#if stop.landmark}<p class="find">{t('Look for: {landmark}', { landmark: stop.landmark })}</p>{/if}
	</header>

	<StopParts {stop} wide>
		{#if stop.voice}
			<section class="voice" aria-label={t('The recording at this stop')}>
				{#if stop.voice.note}<p><strong>{t('Before you listen:')}</strong> <span lang={t.own(stop.voice.note)}>{stop.voice.note}</span></p>{/if}
				<!-- The part to play is in the address, which browsers understand without any help. -->
				<audio controls preload="none" src="{soundUrl(stop.voice.media.id)}#t={stop.voice.start}{stop.voice.end === null ? '' : `,${stop.voice.end}`}" aria-label={stop.voice.title}></audio>
				{#if stop.voice.lines.length}
					<details>
						<summary>{t('Read what is said in the recording')}</summary>
						{#each stop.voice.lines as line (line.at)}<p lang={t.own()}>{#if line.speaker}<span class="label">{line.speaker}</span>{/if}{line.text}</p>{/each}
					</details>
				{/if}
				<p class="muted small"><T of={'From <a>{title}</a>, {accession}'} values={{ title: stop.voice.title, accession: stop.voice.accession }}>{#snippet a(words)}<a href="/i/{stop.voice!.accession}{stop.voice!.start ? `?t=${stop.voice!.start}` : ''}">{words}</a>{/snippet}</T></p>
			</section>
		{/if}
	</StopParts>

	{#if stop.place.point}
		<div class="finding">
			<div class="map">
				<ArchiveMap
					points={(stop.place.point.approximate ? [stop] : data.stops.filter((s) => s.place.point && !s.place.point.approximate)).map((s) => ({ id: `${s.place.id}-${s.n}`, name: s.title, lat: s.place.point!.lat, lng: s.place.point!.lng, approximate: s.place.point!.approximate, n: s.n, href: `${base}/${s.n}` }))}
					current="{stop.place.id}-{stop.n}"
					source={data.map.source}
					route={data.map.route}
					walked={1}
					streets={data.streets}
					you={you && stop.place.point && distance(you, stop.place.point) < 3000 ? { ...you, accuracy: 20 } : null}
					height={data.map.source ? 400 : 260}
					label={t('Where this stop is')}
				/>
			</div>
			<div class="where">
				<h2>{t('Getting there')}</h2>
				<button class="btn quiet" type="button" onclick={locate}><Icon name="aim" size={18} /> {watcher !== null ? t('Stop using my location') : t('Use my location')}</button>
				{#if away}<p class="away">{away}</p>{/if}
				{#if status}<p class="muted">{status}</p>{/if}
				{#if !stop.place.point.approximate}<p><a href="https://www.openstreetmap.org/directions?to={stop.place.point.lat}%2C{stop.place.point.lng}" rel="noreferrer noopener" target="_blank">{t('Directions in OpenStreetMap')}</a></p>{/if}
				<p class="muted small">{t('Your location stays on your phone.')}</p>
				{#if stop.onward && next}<h2>{t('On to {title}', { title: next.title })}</h2><p lang={t.own(stop.onward)}>{stop.onward}</p>{/if}
			</div>
		</div>
	{:else if stop.onward && next}
		<div class="where"><h2>{t('On to {title}', { title: next.title })}</h2><p lang={t.own(stop.onward)}>{stop.onward}</p></div>
	{/if}

	<nav class="steps" aria-label={t('Stops')}>
		{#if previous}<a class="btn quiet" href="{base}/{previous.n}" rel="prev"><Icon name="left" size={18} /> {previous.n}. {previous.title}</a>{:else}<a class="btn quiet" href={base}>{t('The whole tour')}</a>{/if}
		{#if next}<a class="btn" href="{base}/{next.n}" rel="next">{next.n}. {next.title} <Icon name="right" size={18} /></a>{:else}<a class="btn" href={base}>{t('The end. Back to the tour')}</a>{/if}
	</nav>
</div>

<style>
	.stop-page {
		max-width: 82rem;
		padding-block: 1.25rem 4rem;
	}
	.crumbs {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		align-items: center;
	}
	.crumbs a {
		display: inline-flex;
		gap: 0.35rem;
		align-items: center;
		min-height: 2.75rem;
		font-weight: 600;
		color: inherit;
		text-decoration: none;
	}
	.crumbs a:hover {
		text-decoration: underline;
	}
	header {
		margin: clamp(1.5rem, 5vw, 3.5rem) 0 clamp(1.5rem, 4vw, 2.75rem);
	}
	header p {
		margin: 0.7rem 0 0;
	}
	.n {
		margin: 0;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: calc(clamp(2.6rem, 6vw, 4.6rem) * var(--title-size));
		line-height: 0.95;
		color: var(--accent-text);
	}
	h1 {
		margin: 0.2rem 0 0;
		font-size: calc(clamp(2.5rem, 7vw, 5.2rem) * var(--title-size));
		line-height: 0.98;
		text-wrap: balance;
	}
	.find {
		max-width: 46ch;
		font-size: 1.12rem;
	}
	.voice {
		margin: 0 0 1.75rem;
		padding: 1rem 1.1rem;
		background: var(--wash);
		border-radius: var(--r-2);
	}
	.voice audio {
		width: 100%;
	}
	.voice p {
		margin: 0 0 0.6rem;
	}
	.voice summary {
		min-height: 2.75rem;
		padding-block: 0.6rem;
		font-weight: 600;
		cursor: pointer;
	}
	.voice details p {
		font-family: var(--read);
		font-size: 1.1rem;
		line-height: 1.6;
	}
	.voice details .label {
		display: block;
	}
	.finding {
		display: grid;
		grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr);
		gap: clamp(1.25rem, 3vw, 2.5rem);
		align-items: start;
		margin-top: 2.5rem;
	}
	.where p {
		margin: 0.6rem 0 0;
	}
	.where h2 {
		margin: 0 0 0.6rem;
		font-size: calc(1.35rem * var(--title-size));
	}
	.where p + h2 {
		margin-top: 1.5rem;
	}
	.away {
		font-size: 1.25rem;
		font-weight: 600;
	}
	.steps {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.75rem;
		margin-top: 3rem;
	}
	@media (max-width: 48rem) {
		.finding {
			grid-template-columns: minmax(0, 1fr);
		}
		.steps .btn {
			flex: 1 1 100%;
		}
	}
</style>
