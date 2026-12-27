<script lang="ts">
	/**
	 * A tour taken on the street, with a phone in the hand. On the way the map fills
	 * the window; at a stop its pictures do. Where the walker is never leaves the phone.
	 */
	import { onMount, tick, untrack } from 'svelte';
	import type { PageProps } from './$types';
	import Markdown from '#lib/components/Markdown.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ArchiveMap from '#lib/map/ArchiveMap.svelte';
	import { FAR, HERE, bearing, compass, describeDistance, distance } from '#lib/shared/geo.ts';
	import { renderMarkdown } from '#lib/shared/markdown.ts';
	import { formatTime } from '#lib/shared/transcript.ts';
	import { lineAt, megabytes, nearness, readProgress, type Fix, type Phase, type Progress } from '#lib/shared/walk.ts';
	import { pictureUrl, soundUrl, thumbUrl } from '#lib/tour/files.ts';
	import Frames, { framesOf } from '#lib/tour/Frames.svelte';
	import { Keep, type Wanted } from '#lib/tour/keep.svelte.ts';
	import { forgetOldWalks, keepWalk } from '#lib/tour/offline.ts';
	import { Sound } from '#lib/tour/sound.svelte.ts';
	import StopParts from '#lib/tour/StopParts.svelte';
	import { legWords } from '#lib/tour/tell.ts';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	const tour = $derived(data.tour);
	const stops = $derived(data.stops);
	const base = $derived(`/c/${data.collection.slug}/tours/${tour.slug}`);
	const key = $derived(`storywell-walk:${tour.id}`);

	/** Longer than this and a recording is played over the connection instead of loaded first. */
	const LONG = 30_000_000;

	let stage = $state<'start' | 'walk' | 'end'>('start');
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
	/** The name on the way, the name at the stop, and the end: where the keyboard goes when each one appears. */
	let headings = $state<{ going?: HTMLElement; here?: HTMLElement; end?: HTMLElement }>({});
	let map = $state<ArchiveMap>();
	let panel = $state<HTMLElement>();
	let options = $state<HTMLDialogElement>();
	let story = $state<HTMLElement>();
	let reading = $state(false);
	let frame = $state(0);
	let wide = $state(false);

	const keep = new Keep();
	/** Whether the walk can be opened again without a signal. Null until it is known. */
	let kept = $state<boolean | null>(null);
	const sound = new Sound();
	let watcher: number | null = null;
	let lock: WakeLockSentinel | null = null;

	const stop = $derived(stops[at]);
	const before = $derived(stops[at - 1]);
	const after = $derived(stops[at + 1]);
	const near = $derived(nearness(fix, stop.place.point, stop.arrive));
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
		const meters = distance(fix, point);
		const words = describeDistance(meters, t);
		if (meters > FAR) return t('A long way from where you are.');
		if (meters < HERE) return t('Within a few steps of you.');
		const way = compass(bearing(fix, point), t);
		if (point.approximate) return t('About {distance} away, roughly {direction}. The exact spot is not shown.', { distance: words, direction: way });
		return t('{distance} {direction} of you.', { distance: words, direction: way });
	});
	const you = $derived(fix && near !== 'lost' && stop.place.point && distance(fix, stop.place.point) < 3000 ? fix : null);
	const points = $derived(
		(stop.place.point?.approximate ? [stop] : stops.filter((one) => one.place.point && !one.place.point.approximate)).map((one) => ({
			id: String(one.n),
			name: one.title,
			lat: one.place.point!.lat,
			lng: one.place.point!.lng,
			approximate: one.place.point!.approximate,
			n: one.n
		}))
	);
	const leg = $derived((before && data.map.legs.find((one) => one.from === before.place.id && one.to === stop.place.id)) ?? null);
	/** The part of the way already behind the walker, by the stops they have reached. */
	const walked = $derived(stage === 'end' ? 1 : (leg?.start ?? data.map.legs.filter((one) => stops.findIndex((s) => s.place.id === one.to) <= at).at(-1)?.end ?? 0));
	/** Today's streets are what a walker needs, so an old map starts out hidden. */
	const old = $derived(data.map.overlays.map((one) => ({ ...one, opacity: 0 })));
	const frames = $derived(framesOf(stop));
	const cover = $derived(stops.flatMap((one) => framesOf(one).slice(one.pair ? 1 : 0, one.pair ? 2 : 1))[0] ?? null);
	const line = $derived(stop.voice && (sound.playing || sound.seconds > sound.start + 0.2) && !sound.done ? stop.voice.lines[lineAt(stop.voice.lines, sound.seconds)] : undefined);
	const ends = $derived(stop.voice ? (stop.voice.end ?? sound.length) : null);
	const clock = (seconds: number) => formatTime(Math.max(0, seconds) * 1000);

	/* ---- The map keeps the walker and the next stop in sight, with the way ahead pointing up. ---- */
	let shownFrom: Fix | null = null;
	function show(duration = 1400) {
		const point = stop.place.point;
		if (!map || !point || phase !== 'going') return;
		const from = you ?? before?.place.point ?? null;
		shownFrom = you;
		map.span([point, ...(from ? [from] : [])], { bearing: from && distance(from, point) > 25 ? bearing(from, point) : 0, duration });
	}
	$effect(() => {
		void [at, phase, stage];
		if (stage === 'walk' && phase === 'going') untrack(() => requestAnimationFrame(() => show()));
	});
	$effect(() => {
		if (!you) return;
		untrack(() => {
			if (shownFrom && distance(shownFrom, you) < 15) return;
			const point = stop.place.point;
			if (phase === 'going' && point) map?.span([point, you], { gently: Boolean(shownFrom), bearing: distance(you, point) > 25 ? bearing(you, point) : undefined, duration: 1200 });
			shownFrom = you;
		});
	});

	onMount(() => {
		ready = true;
		canStayAwake = 'wakeLock' in navigator;
		left = readProgress(read(), stops.length);
		const size = matchMedia('(min-width: 62rem)');
		wide = size.matches;
		const resized = () => (wide = size.matches);
		size.addEventListener('change', resized);
		const calm = matchMedia('(prefers-reduced-motion: reduce)');
		const turns = setInterval(() => {
			if (stage === 'walk' && phase === 'here' && !reading && !calm.matches && frames.length > 1 && !document.hidden) frame = (frame + 1) % frames.length;
		}, 6500);
		const signal = () => keep.state === 'short' && void load(true);
		if ('caches' in window) void forgetOldWalks().catch(() => {});
		addEventListener('online', signal);
		const seen = () => {
			if (document.visibilityState === 'visible' && awake && stage === 'walk') stayAwake();
		};
		document.addEventListener('visibilitychange', seen);
		return () => {
			removeEventListener('online', signal);
			document.removeEventListener('visibilitychange', seen);
			size.removeEventListener('change', resized);
			clearInterval(turns);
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
		const progress: Progress = { mode: 'walk', at, phase, auto, awake, saved: Date.now() };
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
		headings[stage === 'end' ? 'end' : phase === 'going' ? 'going' : 'here']?.focus({ preventScroll: true });
		scrollTo({ top: 0, behavior: 'instant' });
	}

	/** What came of loading everything. */
	const loaded = $derived(
		keep.state === 'short'
			? t.n(keep.failed, 'One picture or recording has not loaded. The words are all here.', '{n} pictures or recordings have not loaded. The words are all here.')
			: keep.state === 'ready' && kept !== null && at === 0 && phase === 'going'
				? kept
					? t('Everything is loaded. You can open this page again without a signal, until this time tomorrow.')
					: t('Everything is loaded. Keep this page open: if you close it where there is no signal, it cannot come back.')
				: ''
	);
	/** Why the phone does not show the way. */
	const astray = $derived(
		finding === 'refused'
			? t('Your location is off, so this page cannot tell when you arrive. Follow the map, and press “I’m here” at each stop.')
			: finding === 'lost'
				? t('Your phone cannot find where it is just now. Press “I’m here” when you get there.')
				: ''
	);
	// Each of these is said once, when it happens, and not again at every stop.
	$effect(() => void (loaded && untrack(() => say(loaded))));
	$effect(() => {
		if (!astray) return;
		// A phone often loses its place for a second or two. That is not worth a word.
		const soon = setTimeout(() => void say(astray), finding === 'lost' ? 8000 : 0);
		return () => clearTimeout(soon);
	});

	/** Runs inside the tap on Start, because sound and location both need one. */
	function start(from: Progress | null = null) {
		sound.unlock();
		at = from?.at ?? 0;
		phase = from?.phase ?? 'going';
		auto = from?.auto ?? voices > 0;
		awake = from?.awake ?? false;
		stage = 'walk';
		locate();
		if (awake) stayAwake();
		void load();
		prepare();
		controls();
		void top();
	}

	async function load(again = false) {
		await (again ? keep.again() : keep.load(wanted));
		kept = await keepWalk(keep.files, data.map.source && data.map.overlays.map((one) => one.src));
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
		frame = 0;
		reading = false;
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
		// Whoever pressed the button hears the name when the keyboard moves to it.
		if (how === 'phone') void say(t('You are at stop {n}, {title}.', { n: stop.n, title: stop.title }));
		if (how === 'phone') navigator.vibrate?.(250);
		// A recording with something to read first waits for a tap.
		if (play && stop.voice && !stop.voice.note) void sound.play();
		void top();
	}
	$effect(() => {
		if (stage === 'walk' && phase === 'going' && near === 'here') untrack(() => arrive('phone'));
	});

	// Said once on the way to each stop, however much the phone's idea of the place moves about.
	let told = -1;
	$effect(() => {
		if (stage !== 'walk' || phase !== 'going' || near !== 'near') return;
		untrack(() => {
			if (told !== at) void say(t('You are near'));
			told = at;
		});
	});

	function go(to: number, how: Phase = 'going') {
		at = to;
		phase = how;
		told = -1;
		prepare();
		// From the buttons on a locked phone the keyboard does not move, so this is said.
		if (how === 'here') void say(t('Stop {n}, {title}.', { n: stop.n, title: stop.title }));
		void top();
	}
	const readOn = () => story?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
	const scrolled = () => (reading = stage === 'walk' && phase === 'here' && scrollY > innerHeight * 0.28);
	function finish() {
		options?.close();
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
<svelte:window onscroll={scrolled} />

<p class="visually-hidden" role="status">{said}</p>

{#snippet bar()}
	<div class={['look bar', { solid: reading || stage === 'end' }]} data-tone="dark">
		<a class="back" href={base}><Icon name="left" size={18} /> <span lang={t.own(tour.title)}>{tour.title}</span></a>
		{#if stage === 'walk'}<button type="button" class="chip" onclick={() => options?.showModal()} aria-haspopup="dialog"><Icon name="list" size={18} /> <span>{t('{n} of {total}', { n: stop.n, total: stops.length })}</span></button>{/if}
	</div>
{/snippet}
{#snippet loading()}
	<div class="toasts">
	{#if keep.state === 'loading' && keep.total}
		<p class="toast">{t('Loading {got} of {total}. You can go on while it loads.', { got: megabytes(keep.got, t), total: megabytes(keep.total, t) })}</p>{/if}
	{#if keep.state === 'short'}<p class="toast">{loaded} <button type="button" class="link-btn" onclick={() => load(true)}>{t('Try again')}</button></p>
	{:else if loaded}<p class="toast brief">{loaded}</p>{/if}
	</div>
{/snippet}

{#if stage === 'start'}
	{@render bar()}
	<div class="look scene" data-tone="dark">
		<div class="stage" aria-hidden="true">
			{#if cover}<Frames pictures={[cover]} />{/if}
			<div class="shade first"></div>
		</div>
		<div class="opening">
			<h1>{tour.travel === 'drive' ? t('Go and see it') : t('Walk it')}</h1>
			<p class="lede">
				{t('Your phone shows the way to each stop, and starts the story when you get there.')} {tour.travel === 'drive' ? t('Let a passenger hold it while you drive.') : ''}
			</p>
			{#if left}
				{const resume = $derived(left)}
				<button type="button" class="btn big" onclick={() => start(resume)}>{t('Carry on at stop {n}, {title}', { n: stops[resume.at].n, title: stops[resume.at].title })}</button>
				<button type="button" class="btn big quiet" onclick={() => start()}>{t('Begin again')}</button>
			{:else}
				<button type="button" class="btn big" disabled={!ready} onclick={() => start()}><Icon name="walk" size={20} /> {t('Start at stop {n}, {title}', { n: stops[0].n, title: stops[0].title })}</button>
			{/if}
			<ul class="plain know">
				<li>{t.n(stops.length, '{n} stop', '{n} stops')}{voices ? `, ${t.n(voices, '{n} with something to hear', '{n} with something to hear')}` : ''}.{#if tour.length_note}&nbsp;<span lang={t.own(tour.length_note)}>{tour.length_note}</span>.{/if}</li>
				{#if tour.care_note}<li><strong>{t('Before you go.')}</strong> <span lang={t.own(tour.care_note)}>{tour.care_note}</span></li>{/if}
				<li>{t('Your phone will ask to use your location. It stays on your phone: this site never receives it. If you say no, you can still take the walk and press a button at each stop.')}</li>
				{#if size}<li><T of={'Starting loads <strong>{size}</strong> of pictures, sound and map. They stay on your phone for a day, so the walk still works where the signal is weak.'} values={{ size: megabytes(size + (data.map.source?.bytes ?? 0), t) }}>{#snippet strong(words)}<strong>{words}</strong>{/snippet}</T> {streamed ? t('Long recordings are not loaded first, and need a signal when you play them.') : ''}</li>{/if}
			</ul>
			<noscript><p class="notice"><T of="This page needs JavaScript. <a>Take the walk one page at a time</a> instead.">{#snippet a(words)}<a href="{base}/1">{words}</a>{/snippet}</T></p></noscript>
			<p class="other"><T of="Not there? <a>See the whole tour from where you are</a>, or <a2>print it</a2>.">{#snippet a(words)}<a href={base}>{words}</a>{/snippet}{#snippet a2(words)}<a href="{base}/paper">{words}</a>{/snippet}</T></p>
		</div>
	</div>
{:else if stage === 'walk'}
	{@render bar()}
	<!-- The map stays loaded for the whole walk, behind the pictures of each stop. -->
	<div class={['going', { hidden: phase !== 'going' }]} inert={phase !== 'going'}>
		<div class="map">
			{#if stop.place.point || points.length}
				<ArchiveMap
					bind:this={map}
					{points}
					route={data.map.route}
					{walked}
					source={data.map.source}
					overlays={old}
					streets={data.streets}
					current={String(stop.n)}
					{you}
					tilt
					whole
					height="100%"
					inPage={false}
					padding={{ top: 64, left: wide ? 440 : 0, bottom: old.length && !wide ? 100 : 0 }}
					label={t('The way to the next stop')}
					onselect={(id) => go(stops.findIndex((one) => String(one.n) === id))}
					onready={() => show(0)}
				/>
			{/if}
		</div>
		{@render loading()}
		<section class="look panel" data-tone="dark" bind:this={panel} aria-label={t('The next stop')}>
			<div class="top">
				<div>
					<p class="label">{near === 'near' ? t('You are near') : at ? t('Next') : t('First stop')}</p>
					<h1 tabindex="-1" bind:this={headings.going}><b aria-hidden="true">{stop.n}</b> {stop.title}</h1>
				</div>
				{#if frames[0]}<img class="looks" src={keep.src(pictureUrl(frames[0].image.id))} alt="" onerror={(event) => ((event.currentTarget as HTMLElement).hidden = true)} onload={(event) => ((event.currentTarget as HTMLElement).hidden = false)} />{/if}
			</div>
			{#if away}<p class="away">{away}</p>{:else if leg}<p class="away">{legWords(leg, t)}</p>{/if}
			{#if before?.onward}<p lang={t.own(before.onward)}>{before.onward}</p>{/if}
			{#if stop.landmark}<p><strong>{t('Look for:')}</strong> <span lang={t.own(stop.landmark)}>{stop.landmark}</span></p>{/if}
			{#if !stop.place.point}<p>{t('This place is not shown on the map, out of respect for the people closest to it.')}</p>{/if}
			<div class="act">
				<button type="button" class="btn big" onclick={() => arrive('button')}>{t('I’m here')}</button>
				{#if you}<button type="button" class="round" onclick={() => show()} aria-label={t('Show me and the next stop on the map')}><Icon name="aim" /></button>{/if}
			</div>
			{#if finding === 'asking'}<p class="small">{t('Finding where you are…')}</p>
			{:else if astray}<p class="small">{astray}</p>
			{:else if near === 'lost'}<p class="small">{t('Your phone is only guessing where it is. Press “I’m here” when you get there.')}</p>
			{:else if near === 'near'}<p class="small">{t('Your phone is not sure enough to tell that you are there. Press “I’m here” when you are.')}</p>{/if}
		</section>
	</div>
	{#if phase !== 'going'}
		<div class="look scene" data-tone="dark">
			<div class="stage" aria-hidden="true">
				{#key stop.n}<Frames pictures={frames} pair={stop.pair} {frame} src={keep.src} />{/key}
				<div class={['shade', { reading }]}></div>
			</div>
			<div class="over">
				<div class="arrival">
					<p class="n" aria-hidden="true">{stop.n}</p>
					<h1 lang={t.own(stop.title)} tabindex="-1" bind:this={headings.here}>{stop.title}</h1>
					{#if line && !reading}
						<p class="spoken" aria-hidden="true">{#key line.at}<span lang={t.own(line.text)}>{line.text}</span>{/key}</p>
					{:else}
						{#if stop.title !== stop.place.name}<p class="place"><a href="/p/{stop.place.id}">{stop.place.name}</a></p>{/if}
						{#if stop.voice?.note}<p class="place"><strong>{t('Before you listen:')}</strong> <span lang={t.own(stop.voice.note)}>{stop.voice.note}</span></p>{/if}
					{/if}
					<button type="button" class="btn quiet down" onclick={readOn}>{t('Read and see more')} <Icon name="down" size={18} /></button>
				</div>
				<div class="story" bind:this={story}>
					<StopParts {stop} wide src={keep.src}>
						{#if stop.voice}
							<div class="heard">
								{#if stop.voice.lines.length}
									<details open={sound.trouble || undefined}>
										<summary>{t('Read what is said in the recording')}</summary>
										{#each stop.voice.lines as one (one.at)}<p lang={t.own()}>{#if one.speaker}<span class="label">{one.speaker}</span>{/if}{one.text}</p>{/each}
									</details>
								{/if}
								<p class="from"><T of={'From <a>{title}</a>. {credit}'} values={{ title: stop.voice.title, credit: stop.voice.credit }}>{#snippet a(words)}<a href="/i/{stop.voice!.accession}{stop.voice!.start ? `?t=${stop.voice!.start}` : ''}">{words}</a>{/snippet}</T></p>
							</div>
						{/if}
					</StopParts>
				</div>
			</div>
		</div>
		<div class="look rail" data-tone="dark">
			{#if stop.voice}
				<button type="button" class="round play" onclick={sound.toggle} aria-label="{sound.playing ? t('Pause') : sound.done ? t('Play again') : t('Play')}: {stop.voice.title}"><Icon name={sound.playing ? 'pause' : 'play'} size={24} /></button>
				<div class="time">
					{#if sound.trouble}<p role="alert">{t('This recording could not be played. The words are on the page.')}</p>
					{:else if ends !== null}
						<input type="range" min={stop.voice.start} max={ends} step="0.1" value={sound.seconds} oninput={(event) => sound.seek(Number(event.currentTarget.value))} aria-label={t('Place in the recording')} aria-valuetext={t('{time} of {total}', { time: clock(sound.seconds - stop.voice.start), total: clock(ends - stop.voice.start) })} />
						<p class="number" aria-hidden="true">{t('{time} of {total}', { time: clock(sound.seconds - stop.voice.start), total: clock(ends - stop.voice.start) })}</p>
					{/if}
				</div>
			{:else}<span lang={t.own(stop.title)} class="time">{stop.title}</span>{/if}
			{#if after}<button type="button" class={['btn on', { calling: sound.done }]} onclick={() => go(at + 1)} aria-label={t('Go on to stop {n}, {title}', { n: after.n, title: after.title })}>{t('Next stop')} <Icon name="right" size={18} /></button>
			{:else}<button type="button" class={['btn on', { calling: sound.done }]} onclick={finish}>{t('Finish')}</button>{/if}
		</div>
	{/if}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
	<dialog class="options" bind:this={options} aria-label={t('Stops and settings')} onclick={(event) => event.target === options && options?.close()}>
		<div class="head"><h2>{t('Stops')}</h2><button type="button" class="round" onclick={() => options?.close()} aria-label={t('Close')}><Icon name="close" /></button></div>
		<ol class="plain">
			{#each stops as one, i (one.n)}
				<li><button type="button" aria-current={i === at ? 'step' : undefined} onclick={() => (options?.close(), go(i))}><b>{one.n}</b> {one.title}</button></li>
			{/each}
		</ol>
		<h2>{t('On the way')}</h2>
		{#if voices}<label class="check"><input type="checkbox" bind:checked={auto} /> <span>{t('Start each recording when I arrive')}</span></label>{/if}
		{#if canStayAwake}<label class="check"><input type="checkbox" checked={awake} onchange={(event) => setAwake(event.currentTarget.checked)} /> <span>{t('Keep the screen on. This uses more battery.')}</span></label>{/if}
		<button type="button" class="btn quiet" onclick={finish}>{t('End the walk here')}</button>
	</dialog>
{:else}
	{@render bar()}
	<div class="look scene" data-tone="dark">
		<div class="stage" aria-hidden="true">
			{#if frames.length}<Frames pictures={frames.slice(0, 1)} src={keep.src} />{/if}
			<div class="shade reading"></div>
		</div>
		<div class="over ending">
			<div class="card">
				<h1 tabindex="-1" bind:this={headings.end}>{t('The end of the walk')}</h1>
				{#if met.length}
					<p class="label">{t('What you saw and heard')}</p>
					<ul class="plain met">{#each met as [accession, item] (accession)}<li><a lang={t.own(item.title)} href="/i/{accession}">{item.title}</a>{#if item.credit}<span class="muted" lang={t.own(item.credit)}>{item.credit}</span>{/if}</li>{/each}</ul>
				{/if}
				{#if tour.credits}<div class="credits"><p class="label">{t('Credits')}</p><Markdown blocks={renderMarkdown(tour.credits)} /></div>{/if}
				<p class="last">
					<a class="btn" href="/c/{data.collection.slug}/places">{t('All the places')}</a>
					<button type="button" class="btn quiet" onclick={() => ((left = null), (stage = 'start'))}>{t('Take it again')}</button>
				</p>
			</div>
		</div>
	</div>
{/if}

<style>
	/* Safari on a phone shows the page behind its own bars. */
	:global(:is(html, body):has(.scene, .going)) {
		background: #0b0c18;
	}
	.scene {
		position: relative;
		min-height: 100svh;
		color: var(--ink);
		background: var(--ground);
	}
	h1,
	h2 {
		margin: 0;
		text-wrap: balance;
	}
	h1:focus {
		outline: none;
	}

	/* ---- The bar at the top ---- */
	.bar {
		position: fixed;
		inset: 0 0 auto;
		z-index: 30;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		height: calc(4rem + env(safe-area-inset-top));
		padding: env(safe-area-inset-top) var(--gutter) 0;
		pointer-events: none;
	}
	.bar::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		background: rgb(9 10 20 / 90%);
		opacity: 0;
		transition: opacity 0.4s;
	}
	.bar.solid::before {
		opacity: 1;
	}
	.back,
	.bar .chip {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
		min-height: 2.75rem;
		padding: 0.4rem 1rem;
		font: 600 0.98rem/1.2 var(--sans);
		color: #fff;
		text-decoration: none;
		background: rgb(12 13 24 / 78%);
		border: 1px solid rgb(255 255 255 / 22%);
		border-radius: 99px;
		pointer-events: auto;
		backdrop-filter: blur(10px);
	}
	.back span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.bar .chip {
		flex: none;
	}
	.back:hover,
	.bar .chip:hover {
		color: #14152a;
		background: #fff;
	}

	/* ---- The pictures behind ---- */
	.stage {
		position: sticky;
		top: 0;
		height: 100svh;
		overflow: hidden;
		pointer-events: none;
	}
	.shade {
		position: absolute;
		inset: 0;
		background:
			linear-gradient(to top, rgb(6 7 14 / 92%), rgb(6 7 14 / 50%) 46%, rgb(6 7 14 / 12%) 78%),
			linear-gradient(to right, rgb(6 7 14 / 42%), rgb(6 7 14 / 0%) 62%);
		transition: background-color 0.6s;
	}
	.shade.first {
		background-color: rgb(8 9 18 / 38%);
	}
	.shade.reading {
		background-color: rgb(8 9 18 / 88%);
	}
	.over,
	.opening {
		position: relative;
		z-index: 2;
		margin-top: -100svh;
	}

	/* ---- Before starting ---- */
	.opening {
		display: grid;
		align-content: end;
		justify-items: start;
		gap: 1rem;
		min-height: 100svh;
		padding: 6rem var(--gutter) clamp(1.75rem, 6vh, 4rem);
		color: #fff;
	}
	.opening h1 {
		font-size: calc(clamp(3.4rem, 11vw, 8rem) * var(--title-size));
		line-height: 0.95;
	}
	.lede {
		color: #fff;
		max-width: 34ch;
		margin: 0;
		font-size: clamp(1.2rem, 2vw, 1.5rem);
		line-height: 1.45;
	}
	.big {
		min-height: 3.5rem;
		padding-inline: 1.5rem;
		font-size: 1.1rem;
	}
	.know {
		display: grid;
		gap: 0.55rem;
		max-width: 58ch;
		margin: 0.4rem 0 0;
		padding: 1rem 1.2rem;
		line-height: 1.45;
		background: rgb(12 13 24 / 66%);
		border-radius: var(--r-2);
	}
	.other {
		margin: 0;
	}
	.other a,
	.place a {
		color: inherit;
	}

	/* ---- On the way ---- */
	.going {
		position: relative;
		display: grid;
		grid-template-rows: minmax(44svh, 1fr) auto;
		height: 100svh;
		min-height: 34rem;
	}
	.going.hidden {
		position: fixed;
		inset: 0;
		z-index: -1;
		visibility: hidden;
	}
	.map {
		position: relative;
		margin-bottom: -1.25rem;
		--map-foot: 1.25rem;
	}
	.map > :global(*) {
		position: absolute;
		inset: 0;
		height: 100%;
		border-radius: 0;
	}
	/* The map's own buttons stand clear of the bar at the top and of the card. */
	.map :global(.tools) {
		top: calc(4.5rem + env(safe-area-inset-top));
	}
	.map :global(.tools > button:first-child) {
		display: none;
	}
	.map :global(.then) {
		bottom: 2rem;
	}
	.panel {
		position: relative;
		z-index: 3;
		display: grid;
		gap: 0.55rem;
		padding: 1.15rem var(--gutter) max(1.15rem, env(safe-area-inset-bottom));
		color: var(--ink);
		background: var(--ground);
		border-radius: var(--r-3) var(--r-3) 0 0;
		box-shadow: 0 -0.5rem 2rem rgb(6 7 14 / 35%);
	}
	.panel p {
		margin: 0;
		line-height: 1.45;
	}
	.panel .top {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 1rem;
		align-items: start;
	}
	.panel h1 {
		font-size: calc(clamp(1.7rem, 7vw, 2.4rem) * var(--title-size));
		line-height: 1.05;
	}
	.panel b {
		margin-right: 0.15rem;
		color: color-mix(in oklab, var(--accent) 82%, #fff);
	}
	.looks {
		width: 5.2rem;
		aspect-ratio: 1;
		object-fit: cover;
		border-radius: var(--r-2);
	}
	.panel .away {
		font-size: 1.25rem;
		font-weight: 600;
	}
	.act {
		display: flex;
		gap: 0.7rem;
		align-items: center;
		margin-top: 0.35rem;
	}
	.act .big {
		flex: 1;
	}
	.act .round {
		width: 3.5rem;
		height: 3.5rem;
	}
	.panel .small {
		color: var(--ink-2);
	}
	.toasts {
		position: absolute;
		top: calc(4.4rem + env(safe-area-inset-top));
		left: 50%;
		z-index: 4;
		width: max-content;
		max-width: calc(100% - 7.5rem);
		translate: -50% 0;
	}
	.toast {
		margin: 0;
		padding: 0.55rem 1rem;
		font-size: 0.92rem;
		line-height: 1.35;
		text-align: center;
		color: #fff;
		background: rgb(12 13 24 / 84%);
		border-radius: var(--r-2);
	}
	.brief {
		animation: leave 0.6s 9s both;
	}
	@keyframes leave {
		to {
			opacity: 0;
			visibility: hidden;
		}
	}
	.toast .link-btn {
		color: inherit;
	}

	/* ---- At a stop ---- */
	.arrival {
		display: grid;
		align-content: end;
		justify-items: start;
		gap: 0.7rem;
		min-height: 100svh;
		padding: 6rem var(--gutter) calc(7.2rem + env(safe-area-inset-bottom));
		color: #fff;
	}
	.n {
		margin: 0;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: calc(clamp(3.2rem, 7vw, 6rem) * var(--title-size));
		line-height: 0.9;
		color: color-mix(in oklab, var(--accent) 82%, #fff);
	}
	.arrival h1 {
		max-width: 16ch;
		font-size: calc(clamp(2.6rem, 7.6vw, 6.4rem) * var(--title-size));
		line-height: 0.98;
	}
	.place {
		max-width: 46ch;
		margin: 0;
		font-size: 1.12rem;
	}
	/* The words being spoken keep their room, so that nothing jumps when a line ends. */
	.spoken {
		min-height: 6.6rem;
		margin: 0;
	}
	.spoken span {
		display: block;
		max-width: 34ch;
		font-size: clamp(1.3rem, 2.4vw, 1.75rem);
		font-weight: 600;
		line-height: 1.35;
		text-wrap: balance;
		text-shadow: 0 0 1.2rem rgb(6 7 14 / 90%);
		animation: up 0.4s var(--ease) both;
	}
	@keyframes up {
		from {
			opacity: 0;
			translate: 0 0.6rem;
		}
	}
	.down {
		color: #fff;
		background: rgb(12 13 24 / 55%);
		border-color: rgb(255 255 255 / 40%);
	}
	.story {
		max-width: 92rem;
		padding: 5.5rem var(--gutter) 9rem;
		scroll-margin-top: 0;
	}
	.heard {
		max-width: 42rem;
	}
	.heard summary {
		min-height: 2.75rem;
		padding-block: 0.6rem;
		font-weight: 600;
		cursor: pointer;
	}
	.heard details p {
		font-family: var(--read);
		font-size: 1.12rem;
		line-height: 1.6;
	}
	.heard .label {
		display: block;
	}
	.from {
		color: var(--ink-2);
	}
	.rail {
		position: fixed;
		bottom: max(0.75rem, env(safe-area-inset-bottom));
		left: 50%;
		z-index: 26;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 0.75rem;
		width: min(38rem, 100% - 1.25rem);
		min-height: 4.75rem;
		padding: 0.6rem 0.7rem;
		color: #fff;
		background: rgb(14 15 28 / 90%);
		border: 1px solid rgb(255 255 255 / 14%);
		border-radius: 99px;
		translate: -50% 0;
		backdrop-filter: blur(16px);
	}
	.rail > .time:first-child {
		grid-column: 1 / 3;
		padding-left: 0.9rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.play {
		width: 3.5rem;
		height: 3.5rem;
		color: var(--on-accent);
		background: var(--accent);
		border-color: transparent;
	}
	.time input {
		width: 100%;
		min-height: 1.6rem;
		margin: 0;
		accent-color: var(--accent);
	}
	.time p {
		margin: 0;
		font-size: 0.9rem;
		line-height: 1.3;
	}
	.on {
		min-height: 3.5rem;
		padding-inline: 1.15rem;
	}
	.rail .on {
		color: #fff;
		background: rgb(255 255 255 / 14%);
		border-radius: 99px;
	}
	.rail .on:hover,
	.rail .on.calling {
		color: #14152a;
		background: #fff;
	}

	/* ---- The end, and the list of stops ---- */
	.ending {
		display: grid;
		place-items: center;
		min-height: 100svh;
		padding: 6rem var(--gutter) 3rem;
	}
	.card {
		width: min(48rem, 100%);
	}
	.card h1 {
		margin-bottom: 1.5rem;
		font-size: calc(clamp(2.4rem, 7vw, 4.4rem) * var(--title-size));
		line-height: 1;
	}
	.met {
		margin-bottom: 1.75rem;
	}
	.met li {
		display: grid;
		gap: 0.1rem;
		padding: 0.6rem 0;
		border-bottom: 1px solid var(--rule);
	}
	.credits {
		margin-bottom: 1.5rem;
	}
	.last {
		display: flex;
		flex-wrap: wrap;
		gap: 0.7rem;
	}
	.options {
		width: min(30rem, 100vw - 1.25rem);
		max-width: none;
		max-height: calc(100dvh - 1.25rem);
		margin: auto auto 0.6rem;
		padding: 1.1rem;
		overflow: auto;
		color: var(--ink);
		background: var(--ground);
		border: 0;
		border-radius: var(--r-3);
	}
	.options::backdrop {
		background: rgb(6 7 14 / 62%);
	}
	.options h2 {
		font-size: calc(1.4rem * var(--title-size));
	}
	.options h2:not(:first-child) {
		margin: 1.1rem 0 0.5rem;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.options li button {
		display: grid;
		grid-template-columns: 1.7rem minmax(0, 1fr);
		width: 100%;
		min-height: 2.9rem;
		padding: 0.6rem 0.75rem;
		font: 500 1.05rem/1.35 var(--sans);
		color: inherit;
		text-align: left;
		background: none;
		border: 0;
		border-radius: var(--r);
		cursor: pointer;
	}
	.options li button:hover {
		background: var(--wash);
	}
	.options li button[aria-current] {
		background: var(--tile-1);
	}
	.options .btn {
		width: 100%;
		margin-top: 0.8rem;
	}
	@media (min-width: 62rem) {
		.options {
			margin: auto;
		}
		.going {
			display: block;
		}
		.map {
			height: 100%;
			margin: 0;
		}
		.map :global(.then) {
			bottom: 2rem;
			left: calc(var(--gutter) + 27.5rem);
		}
		.panel {
			position: absolute;
			bottom: 2rem;
			left: var(--gutter);
			width: 26rem;
			padding: 1.4rem;
			border-radius: var(--r-3);
		}
	}
</style>
