<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import type { PageProps } from './$types';
	import Markdown from '#lib/components/Markdown.svelte';
	import PlaceMap from '#lib/components/PlaceMap.svelte';
	import { bearing, compass, describeDistance, distance } from '#lib/shared/geo.ts';
	import { renderMarkdown } from '#lib/shared/markdown.ts';
	import { megabytes, nearness, readProgress, type Fix, type Phase, type Progress } from '#lib/shared/walk.ts';
	import { pictureUrl, soundUrl, thumbUrl } from '#lib/tour/files.ts';
	import { Keep, type Wanted } from '#lib/tour/keep.svelte.ts';
	import Player from '#lib/tour/Player.svelte';
	import { Sound } from '#lib/tour/sound.svelte.ts';
	import StopParts from '#lib/tour/StopParts.svelte';

	let { data }: PageProps = $props();
	const tour = $derived(data.tour);
	const stops = $derived(data.stops);
	const base = $derived(`/c/${data.collection.slug}/tours/${tour.slug}`);
	const key = $derived(`storywell-walk:${tour.id}`);

	/** Longer than this and a recording is played over the connection instead of loaded first. */
	const LONG = 30_000_000;

	let stage = $state<'start' | 'walk' | 'end'>('start');
	let mode = $state<Progress['mode']>('home');
	let at = $state(0);
	let phase = $state<Phase>('here');
	let auto = $state(false);
	let awake = $state(false);
	let left = $state<Progress | null>(null);
	let fix = $state<Fix | null>(null);
	let finding = $state<'off' | 'asking' | 'on' | 'refused' | 'lost'>('off');
	let said = $state('');
	let ready = $state(false);
	let canStayAwake = $state(false);
	let heading = $state<HTMLElement>();

	const keep = new Keep();
	const sound = new Sound();
	let watcher: number | null = null;
	let lock: WakeLockSentinel | null = null;

	const stop = $derived(stops[at]);
	const before = $derived(stops[at - 1]);
	const after = $derived(stops[at + 1]);
	const near = $derived(mode === 'walk' ? nearness(fix, stop.place.point, stop.arrive) : 'unknown');
	const wanted = $derived.by(() => {
		const files = new Map<string, Wanted>();
		for (const one of stops) {
			if (one.voice && one.voice.bytes <= LONG) files.set(soundUrl(one.voice.media.id), { url: soundUrl(one.voice.media.id), bytes: one.voice.bytes });
			if (one.item?.thumb && one.item.accession !== one.voice?.accession) files.set(thumbUrl(one.item.thumb), { url: thumbUrl(one.item.thumb), bytes: one.thumbBytes });
			for (const picture of [...one.pictures, ...(one.pair ? [one.pair.then, one.pair.now] : []), ...(one.around ? [one.around] : [])]) {
				files.set(pictureUrl(picture.image.id), { url: pictureUrl(picture.image.id), bytes: picture.bytes });
			}
		}
		return [...files.values()];
	});
	const size = $derived(wanted.reduce((sum, { bytes }) => sum + bytes, 0));
	const streamed = $derived(stops.some((one) => one.voice && one.voice.bytes > LONG));
	const voices = $derived(stops.filter((one) => one.voice).length);
	const met = $derived.by(() => {
		const items = new Map<string, { title: string; credit: string }>();
		for (const one of stops) {
			for (const item of [one.voice, ...(one.pair ? [one.pair.then, one.pair.now] : []), one.around, ...one.pictures]) if (item) items.set(item.accession, { title: item.title, credit: item.credit });
			if (one.item && !items.has(one.item.accession)) items.set(one.item.accession, { title: one.item.title, credit: '' });
		}
		return [...items];
	});

	/** How far and which way, in words. */
	const away = $derived.by(() => {
		const point = stop.place.point;
		if (!fix || !point || near === 'unknown' || near === 'lost') return '';
		const words = describeDistance(distance(fix, point));
		if (words === 'far from here') return 'A long way from where you are.';
		if (words === 'here') return 'Within a few steps of you.';
		const way = compass(bearing(fix, point));
		if (point.approximate) return `About ${words} away, roughly ${way}. The exact spot is not shown.`;
		return `${words[0].toUpperCase()}${words.slice(1)} ${way} of you.`;
	});
	const you = $derived(fix && near !== 'lost' && stop.place.point && distance(fix, stop.place.point) < 3000 ? fix : null);
	const points = $derived(
		(stop.place.point?.approximate ? [stop] : stops.filter((one) => one.place.point && !one.place.point.approximate)).map((one) => ({
			id: `${one.place.id}-${one.n}`,
			name: one.n === stop.n ? one.title : '',
			lat: one.place.point!.lat,
			lng: one.place.point!.lng,
			approximate: one.place.point!.approximate,
			n: one.n
		}))
	);

	onMount(() => {
		ready = true;
		canStayAwake = 'wakeLock' in navigator;
		left = readProgress(read(), stops.length);
		const seen = () => {
			if (document.visibilityState === 'visible' && awake && stage === 'walk') stayAwake();
		};
		document.addEventListener('visibilitychange', seen);
		return () => {
			document.removeEventListener('visibilitychange', seen);
			if (watcher !== null) navigator.geolocation.clearWatch(watcher);
			lock?.release().catch(() => {});
			sound.stop();
			keep.letGo();
			if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
		};
	});

	function read() {
		try {
			return sessionStorage.getItem(key);
		} catch {
			return null;
		}
	}
	// A refresh comes back to the same stop. This stays in the browser tab.
	$effect(() => {
		if (stage === 'start') return;
		const progress: Progress = { mode, at, phase, auto, awake, saved: Date.now() };
		try {
			if (stage === 'end') sessionStorage.removeItem(key);
			else sessionStorage.setItem(key, JSON.stringify(progress));
		} catch {
			// A browser that keeps nothing still gets the walk.
		}
	});

	async function say(words: string) {
		said = '';
		await tick();
		said = words;
	}
	async function top() {
		await tick();
		heading?.focus({ preventScroll: true });
		scrollTo({ top: 0, behavior: 'instant' });
	}

	/** Runs inside the tap on Start, because sound and location both need one. */
	function start(chosen: Progress['mode'], from: Progress | null = null) {
		sound.unlock();
		mode = chosen;
		at = from?.at ?? 0;
		phase = from?.phase ?? (chosen === 'walk' ? 'going' : 'here');
		auto = from?.auto ?? false;
		awake = from?.awake ?? false;
		stage = 'walk';
		if (chosen === 'walk') locate();
		if (awake) stayAwake();
		void keep.load(wanted);
		prepare();
		controls();
		void top();
	}

	function locate() {
		if (watcher !== null) navigator.geolocation.clearWatch(watcher);
		if (!navigator.geolocation) {
			finding = 'refused';
			return;
		}
		finding = 'asking';
		watcher = navigator.geolocation.watchPosition(
			({ coords }) => {
				fix = { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy };
				finding = 'on';
			},
			(problem) => {
				finding = problem.code === problem.PERMISSION_DENIED ? 'refused' : 'lost';
				if (finding === 'refused') fix = null;
			},
			{ enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 }
		);
	}

	async function stayAwake() {
		try {
			lock = await navigator.wakeLock.request('screen');
		} catch {
			awake = false;
		}
	}
	function setAwake(on: boolean) {
		awake = on;
		if (on) void stayAwake();
		else {
			lock?.release().catch(() => {});
			lock = null;
		}
	}

	/** Puts this stop's recording in the player, without starting it. */
	function prepare() {
		const voice = stops[at].voice;
		if (voice) sound.put(keep.src(soundUrl(voice.media.id)), voice.start, voice.end);
		else sound.clear();
		if (!('mediaSession' in navigator)) return;
		const picture = stops[at].pair?.then ?? stops[at].pictures[0];
		navigator.mediaSession.metadata = new MediaMetadata({
			title: stops[at].title,
			artist: voice?.title ?? data.collection.title,
			album: tour.title,
			artwork: picture && !picture.note ? [{ src: new URL(keep.src(pictureUrl(picture.image.id)), location.href).href }] : []
		});
	}
	// Once the copy on this page is there, use it, unless the recording is already going.
	$effect(() => {
		if (keep.state !== 'ready' && keep.state !== 'short') return;
		untrack(() => {
			if (stage === 'walk' && !sound.playing && !sound.done && sound.seconds <= sound.start) prepare();
		});
	});

	function controls() {
		if (!('mediaSession' in navigator)) return;
		const set = (action: MediaSessionAction, run: () => void) => {
			try {
				navigator.mediaSession.setActionHandler(action, run);
			} catch {
				// Not every phone has every button.
			}
		};
		set('play', () => void sound.play());
		set('pause', () => sound.pause());
		// On the lock screen, Next is "I'm here" at the next stop.
		set('nexttrack', () => {
			if (phase === 'going') arrive('button', true);
			else if (after) (go(at + 1, 'here'), void sound.play());
		});
		set('previoustrack', () => (sound.seek(sound.start), void sound.play()));
	}

	function arrive(how: 'button' | 'phone', play = auto) {
		phase = 'here';
		void say(`You are at stop ${stop.n}, ${stop.title}.`);
		if (how === 'phone') navigator.vibrate?.(250);
		if (play && stop.voice) void sound.play();
		void top();
	}
	$effect(() => {
		if (stage === 'walk' && phase === 'going' && near === 'here') untrack(() => arrive('phone'));
	});

	function go(to: number, how: Phase = mode === 'walk' ? 'going' : 'here') {
		at = to;
		phase = how;
		prepare();
		void say(how === 'going' ? `Next: ${stop.title}.` : `Stop ${stop.n}, ${stop.title}.`);
		void top();
	}
	function finish() {
		sound.clear();
		if (watcher !== null) navigator.geolocation.clearWatch(watcher);
		watcher = null;
		finding = 'off';
		stage = 'end';
		void top();
	}
</script>

<svelte:head>
	<title>{stage === 'walk' ? `${stop.n}. ${stop.title} · ` : ''}{tour.title}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<p class="visually-hidden" role="status">{said}</p>

{#snippet care()}
	{#if tour.care_note}<aside class="care"><p class="label">Before you go</p><p>{tour.care_note}</p></aside>{/if}
{/snippet}

<div class="page walk">
	{#if stage === 'start'}
		<p class="label"><a href={base}>{tour.title}</a></p>
		<h1>{tour.travel === 'anywhere' ? 'Take the tour' : 'How are you taking this walk?'}</h1>
		<p class="facts">
			{stops.length} stops{voices ? `, ${voices} with something to hear` : ''}.{#if tour.length_note}&nbsp;{tour.length_note}.{/if}
		</p>
		{#if left}
			{@const resume = left}
			<div class="notice good resume">
				<p>You were at stop {stops[resume.at].n}, {stops[resume.at].title}.</p>
				<button type="button" class="btn" onclick={() => start(resume.mode, resume)}>Carry on from there</button>
			</div>
		{/if}
		{@render care()}
		<div class="ways" class:one={tour.travel === 'anywhere'}>
			{#if tour.travel !== 'anywhere'}
				<button type="button" class="way" disabled={!ready} onclick={() => start('walk')}>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.4" /></svg>
					<strong>{tour.travel === 'drive' ? 'I’m going there' : 'I’m walking it'}</strong>
					<span>Your phone shows the way to each stop, and tells you when you get there.{tour.travel === 'drive' ? ' Let a passenger hold it while you drive.' : ''}</span>
				</button>
			{/if}
			<button type="button" class="way" disabled={!ready} onclick={() => start('home')}>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11.5 12 5l8 6.5M6.5 10v9h11v-9" /></svg>
				<strong>Take it from here</strong>
				<span>Everything there is to see and hear, one stop after another, wherever you are.</span>
			</button>
		</div>
		<ul class="know">
			{#if size}<li>Starting loads <strong>{megabytes(size)}</strong> of pictures and sound, so the stops still work where the signal is weak.{streamed ? ' Long recordings are not loaded first, and need a signal when you play them.' : ''}</li>{/if}
			{#if tour.travel !== 'anywhere'}<li>If you go there, your phone will ask to use your location. It stays on your phone: this site never receives it. You can say no and still take the walk.</li>{/if}
		</ul>
		<noscript><p class="notice">This page needs JavaScript. <a href="{base}/1">Take the walk one page at a time</a> instead.</p></noscript>
		<p class="muted small">You can also <a href="{base}/1">read it one page at a time</a>, or <a href="{base}/paper">print it</a>.</p>
	{:else if stage === 'walk'}
		<div class="crumbs label"><a href={base}>{tour.title}</a><span>Stop {stop.n} of {stops.length}</span></div>
		<div class="progress" aria-hidden="true"><span style:width="{((at + (phase === 'going' ? 0.5 : 1)) / stops.length) * 100}%"></span></div>

		{#if keep.state === 'loading' && keep.total}
			<p class="loading small">Loading {megabytes(keep.got)} of {megabytes(keep.total)}. You can go on while it loads.</p>
		{:else if keep.state === 'short'}
			<p class="notice small">{keep.failed === 1 ? 'One picture or recording has' : `${keep.failed} pictures or recordings have`} not loaded. The words are all here. <button type="button" class="link-btn" onclick={keep.again}>Try again</button></p>
		{:else if keep.state === 'ready' && mode === 'walk' && at === 0 && phase === 'going'}
			<p class="loading small">Everything is loaded. Keep this page open: if you close or reload it without a signal, it cannot come back.</p>
		{/if}

		{#if phase === 'going'}
			<div class="title" class:close={near === 'near'}>
				<span class="n number" aria-hidden="true">{stop.n}</span>
				<div>
					<p class="label">{near === 'near' ? 'You are near' : at ? 'Next' : 'Your first stop'}</p>
					<h1 tabindex="-1" bind:this={heading}>{stop.title}</h1>
				</div>
			</div>
			{#if away}<p class="away">{away}</p>{/if}
			{#if before?.onward}<p class="onward"><span class="label">From {before.title}</span>{before.onward}</p>{/if}
			{#if stop.landmark}<p class="onward"><span class="label">Look for</span>{stop.landmark}</p>{/if}
			{#if !stop.place.point}<p class="muted">This place is not shown on the map, out of respect for the people closest to it.</p>{/if}

			<div class="act">
				<button type="button" class="btn big" onclick={() => arrive('button')}>I’m here</button>
				{#if at > 0}<button type="button" class="btn quiet" onclick={() => go(at - 1, 'here')}>Back to stop {before.n}</button>{/if}
			</div>
			{#if finding === 'asking'}<p class="muted small">Finding where you are…</p>
			{:else if finding === 'refused'}<p class="muted small">Your location is off, so this page cannot tell when you arrive. Follow the map, and press “I’m here” at each stop.</p>
			{:else if finding === 'lost'}<p class="muted small">Your phone cannot find where it is just now. Press “I’m here” when you get there.</p>
			{:else if near === 'lost'}<p class="muted small">Your phone is only guessing where it is. Press “I’m here” when you get there.</p>
			{:else if near === 'near'}<p class="muted small">Your phone is not sure enough to say you are there. Press “I’m here” when you are.</p>{/if}

			{#if points.length && stop.place.point}
				<div class="map"><PlaceMap {points} streets={data.streets} route current="{stop.place.id}-{stop.n}" {you} height={360} label="The way to the next stop" /></div>
			{/if}
			<fieldset class="settings">
				<legend class="label">On the way</legend>
				{#if voices}<label class="check"><input type="checkbox" bind:checked={auto} /> <span>Start each recording when I arrive</span></label>{/if}
				{#if canStayAwake}<label class="check"><input type="checkbox" checked={awake} onchange={(event) => setAwake(event.currentTarget.checked)} /> <span>Keep the screen on. This uses more battery.</span></label>{/if}
			</fieldset>
		{:else}
			<div class="title">
				<span class="n number" aria-hidden="true">{stop.n}</span>
				<div>
					{#if mode === 'walk'}<p class="label">You are at</p>{/if}
					<h1 tabindex="-1" bind:this={heading}>{stop.title}</h1>
					{#if stop.title !== stop.place.name}<p class="muted place"><a href="/p/{stop.place.id}">{stop.place.name}</a></p>{/if}
				</div>
			</div>
			{#if stop.voice}<Player voice={stop.voice} {sound} />{/if}
			<StopParts {stop} src={keep.src} />
			{#if mode === 'home'}
				{#if points.length && stop.place.point}<div class="map"><PlaceMap {points} streets={data.streets} route current="{stop.place.id}-{stop.n}" height={280} label="Where this stop is" /></div>{/if}
				{#if stop.landmark}<p class="onward"><span class="label">What marks the spot</span>{stop.landmark}</p>{/if}
				{#if stop.onward && after}<p class="onward"><span class="label">On foot from here</span>{stop.onward}</p>{/if}
			{/if}
			<nav class="steps" aria-label="Stops">
				{#if at > 0}<button type="button" class="btn quiet" onclick={() => go(at - 1, 'here')}>← {before.n}. {before.title}</button>{:else}<span></span>{/if}
				{#if after}<button type="button" class="btn" onclick={() => go(at + 1)}>{mode === 'walk' ? 'Go on to' : ''} {after.n}. {after.title} →</button>{:else}<button type="button" class="btn" onclick={finish}>Finish</button>{/if}
			</nav>
		{/if}

		<details class="list">
			<summary>All the stops</summary>
			<ol class="plain">
				{#each stops as one, i (one.n)}
					<li><button type="button" class="link-btn" aria-current={i === at ? 'step' : undefined} onclick={() => go(i)}>{one.n}. {one.title}</button></li>
				{/each}
			</ol>
			<button type="button" class="link-btn quietly" onclick={finish}>End the walk here</button>
		</details>
	{:else}
		<p class="label"><a href={base}>{tour.title}</a></p>
		<h1 tabindex="-1" bind:this={heading}>{tour.travel === 'anywhere' ? 'The end of the tour' : 'The end of the walk'}</h1>
		{#if tour.credits}<div class="credits"><Markdown blocks={renderMarkdown(tour.credits)} /></div>{/if}
		{#if met.length}
			<h2>What you saw and heard</h2>
			<ul class="met">{#each met as [accession, item] (accession)}<li><a href="/i/{accession}">{item.title}</a>{#if item.credit}<span class="muted small">{item.credit}</span>{/if}</li>{/each}</ul>
		{/if}
		<div class="act">
			<button type="button" class="btn quiet" onclick={() => ((left = null), (stage = 'start'))}>Take it again</button>
			<a class="btn quiet" href="/c/{data.collection.slug}/places">All the places</a>
		</div>
	{/if}
</div>

<style>
	.walk {
		max-width: 44rem;
		padding-block: 1.5rem 4rem;
	}
	h1 {
		margin: 0.3rem 0 0;
		font-size: clamp(2.1rem, 8vw, 3.2rem);
		line-height: 1.05;
	}
	h1:focus {
		outline: none;
	}
	.label a,
	.crumbs a {
		color: inherit;
	}
	.facts {
		margin: 0.8rem 0 1.5rem;
		font-size: 1.05rem;
		color: var(--ink-2);
	}
	.ways {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 1rem;
		margin: 1.75rem 0;
	}
	.ways.one {
		grid-template-columns: 1fr;
	}
	.way {
		display: grid;
		align-content: start;
		gap: 0.5rem;
		padding: 1.4rem 1.3rem 1.5rem;
		border: 1.5px solid var(--accent-text);
		border-radius: var(--r-2);
		background: var(--raised);
		color: var(--ink);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.way:hover,
	.way:focus-visible {
		background: color-mix(in srgb, var(--accent-text) 8%, var(--raised));
	}
	.way svg {
		width: 2rem;
		fill: none;
		stroke: var(--accent-text);
		stroke-width: 1.6;
		stroke-linejoin: round;
		stroke-linecap: round;
	}
	.way strong {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.55rem;
		font-weight: 500;
		line-height: 1.15;
	}
	.way span {
		color: var(--ink-2);
		line-height: 1.45;
	}
	.know {
		margin: 0 0 1.5rem;
		padding-left: 1.1rem;
		color: var(--ink-2);
	}
	.know li {
		margin-bottom: 0.5rem;
	}
	.resume {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 0.75rem;
		margin-bottom: 1.5rem;
	}
	.resume p {
		margin: 0;
	}
	.care {
		margin: 0 0 1.5rem;
		padding: 0.9rem 1.2rem;
		border-left: 3px solid var(--warn);
		background: color-mix(in srgb, var(--warn) 6%, transparent);
	}
	.care p {
		margin: 0.2rem 0;
	}
	.crumbs {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	.progress {
		height: 3px;
		margin: 0.6rem 0 1.5rem;
		background: var(--wash);
		border-radius: var(--r);
		overflow: hidden;
	}
	.progress span {
		display: block;
		height: 100%;
		background: var(--accent-text);
		transition: width 0.4s var(--ease);
	}
	.loading {
		margin: -0.75rem 0 1.25rem;
		color: var(--ink-2);
	}
	.title {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 1rem;
		align-items: start;
		margin-bottom: 1.25rem;
	}
	.title p {
		margin: 0.3rem 0 0;
	}
	.title .label {
		margin: 0;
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
	.away {
		margin: 0 0 1.25rem;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: clamp(1.3rem, 5vw, 1.6rem);
		line-height: 1.3;
		color: var(--accent-text);
	}
	.onward {
		margin: 0 0 1.1rem;
		font-family: var(--serif);
		font-size: 1.2rem;
		line-height: 1.5;
	}
	.onward .label {
		display: block;
		margin-bottom: 0.15rem;
	}
	.act {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		margin: 1.5rem 0 1rem;
	}
	.big {
		flex: 1 1 14rem;
		min-height: 3.6rem;
		justify-content: center;
		font-size: 1.15rem;
	}
	.map {
		margin: 1.25rem 0 1.75rem;
	}
	.settings {
		margin: 0 0 1rem;
		padding: 0;
		border: 0;
	}
	.steps {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.75rem;
		margin-top: 2rem;
		padding-top: 1.5rem;
		border-top: 1px solid var(--rule);
	}
	.list {
		margin-top: 1.5rem;
	}
	.list summary {
		padding: 0.6rem 0;
		cursor: pointer;
	}
	.list li button {
		min-height: 2.75rem;
		font-family: var(--serif);
		font-size: 1.1rem;
		text-align: left;
		text-decoration: none;
	}
	.list [aria-current] {
		color: var(--ink);
		font-weight: 600;
	}
	.quietly {
		margin-top: 0.75rem;
	}
	.credits {
		margin: 1.5rem 0;
		font-family: var(--serif);
		font-size: 1.15rem;
	}
	h2 {
		margin: 2rem 0 0.75rem;
		font-size: 1.5rem;
	}
	.met {
		margin: 0 0 2rem;
		padding-left: 1.1rem;
	}
	.met li {
		margin-bottom: 0.7rem;
	}
	.met span {
		display: block;
	}
	@media (max-width: 36rem) {
		.ways {
			grid-template-columns: 1fr;
			gap: 0.75rem;
		}
		.steps .btn {
			flex: 1 1 100%;
			justify-content: center;
			text-align: center;
		}
	}
</style>
