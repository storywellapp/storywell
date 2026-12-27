<script lang="ts">
	/**
	 * A tour to take from anywhere: one page, with the streets or a picture always
	 * filling the window and the words passing over it. Scrolling moves the camera
	 * along the way from stop to stop. Without JavaScript it is all there to read.
	 */
	import Translated from '#lib/components/Translated.svelte';
	import { onMount, tick } from 'svelte';
	import type { PageProps } from './$types';
	import { replaceState } from '$app/navigation';
	import EmbedDiscovery from '#lib/components/EmbedDiscovery.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import PlaceMap from '#lib/components/PlaceMap.svelte';
	import { dock } from '#lib/client/dock.svelte.ts';
	import ArchiveMap from '#lib/map/ArchiveMap.svelte';
	import { renderMarkdown } from '#lib/shared/markdown.ts';
	import { formatTime } from '#lib/shared/transcript.ts';
	import { lineAt } from '#lib/shared/walk.ts';
	import { soundUrl } from '#lib/tour/files.ts';
	import Frames, { framesOf } from '#lib/tour/Frames.svelte';
	import Line from '#lib/tour/Line.svelte';
	import { Sound } from '#lib/tour/sound.svelte.ts';
	import StopParts from '#lib/tour/StopParts.svelte';
	import { captionsFrom, legWords, minutes } from '#lib/tour/tell.ts';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	const tour = $derived(data.tour);
	const stops = $derived(data.stops);
	const base = $derived(`/c/${data.collection.slug}/tours/${tour.slug}`);
	const onFoot = $derived(tour.travel !== 'anywhere');

	const frames = $derived(stops.map(framesOf));
	const cover = $derived(frames.flatMap((list, i) => list.slice(stops[i].pair ? 1 : 0, stops[i].pair ? 2 : 1))[0] ?? null);
	const told = $derived(stops.map((stop) => captionsFrom(stop.body)));
	const spots = $derived(stops.filter((stop) => stop.place.point && !stop.place.point.approximate).map((stop) => ({ ...stop.place.point!, n: stop.n })));
	const points = $derived(
		stops
			.filter((stop) => stop.place.point)
			.map((stop) => ({ id: String(stop.n), name: stop.title, lat: stop.place.point!.lat, lng: stop.place.point!.lng, approximate: stop.place.point!.approximate, n: stop.n, href: `#stop-${stop.n}` }))
	);
	const legs = $derived(stops.map((stop, i) => (i ? (data.map.legs.find((leg) => leg.from === stops[i - 1].place.id && leg.to === stop.place.id) ?? null) : null)));
	const far = $derived(data.map.legs.reduce((sum, leg) => sum + leg.meters, 0));
	const voices = $derived(stops.filter((stop) => stop.voice).length);
	const lasts = $derived(stops.reduce((sum, stop, i) => sum + 6 + (stop.voice && stop.voice.end !== null ? stop.voice.end - stop.voice.start : (told[i].at(-1)?.end ?? 5)), 0));
	const met = $derived.by(() => {
		const items = new Map<string, { title: string; credit: string }>();
		for (const one of stops) {
			for (const item of [one.voice, one.pair?.then, one.pair?.now, one.around, ...one.pictures]) if (item) items.set(item.accession, { title: item.title, credit: item.credit });
			if (one.item && !items.has(one.item.accession)) items.set(one.item.accession, { title: one.item.title, credit: '' });
		}
		return [...items];
	});

	let live = $state(false);
	let calm = $state(false);
	/** The stop on the stage, or -1 at the opening. */
	let at = $state(-1);
	let scene = $state<'open' | 'way' | 'stop' | 'end'>('open');
	let reading = $state(false);
	let walked = $state(0);
	let frame = $state(0);
	let auto = $state(false);
	/** How much of the old map covers today's streets. */
	let past = $state(0);
	let said = $state('');
	/** Seconds into a stop that is told in words alone. */
	let clock = $state<number | null>(null);
	let map = $state<ArchiveMap>();
	/** The street map cannot run in this browser. The way is drawn as a line instead. */
	let plain = $state(false);
	let sheet = $state<HTMLDialogElement>();
	let sheetOpen = $state(false);
	let ways = $state<HTMLElement[]>([]);
	let arrivals = $state<HTMLElement[]>([]);
	let ending = $state<HTMLElement>();
	const sound = new Sound();
	let loaded = $state(-1);

	const stop = $derived(at >= 0 ? stops[at] : null);
	const layer = $derived(data.map.overlays.find((one) => !one.note) ?? null);
	const caption = $derived.by(() => {
		if (!stop) return '';
		if (sound.playing && stop.voice && loaded === at) return stop.voice.lines[lineAt(stop.voice.lines, sound.seconds)]?.text ?? '';
		if (clock !== null) return told[at].find((line) => clock! >= line.at && clock! < line.end)?.text ?? '';
		return '';
	});
	const busy = $derived(auto || sound.playing || clock !== null);

	/* ---- What is on the stage follows from how far the page is scrolled. ---- */
	let waiting = 0;
	function look() {
		waiting = 0;
		const line = innerHeight * 0.62;
		let [now, where, part]: [number, typeof scene, number] = [-1, 'open', 0];
		for (let i = 0; i < stops.length; i++) {
			const way = ways[i]?.getBoundingClientRect();
			const arrival = arrivals[i]?.getBoundingClientRect();
			if (!way || !arrival || way.top > line) break;
			if (arrival.top <= line) [now, where, part] = [i, 'stop', 1];
			else [now, where, part] = [i, 'way', Math.max(0, Math.min(1, (line - way.top) / Math.max(1, way.height)))];
		}
		if (ending && ending.getBoundingClientRect().top <= line) [now, where] = [stops.length - 1, 'end'];
		reading = where === 'stop' && arrivals[now].firstElementChild!.getBoundingClientRect().bottom < innerHeight * 0.86;
		if (now !== at || where !== scene) enter(now, where);
		const leg = legs[now];
		const before = data.map.legs.filter((one) => stops.findIndex((s) => s.place.id === one.to) < now).at(-1);
		const start = leg?.start ?? before?.end ?? 0;
		walked = now < 0 ? 0 : leg ? leg.start + (leg.end - leg.start) * part : start;
		if (where === 'way' && leg && map) map.follow(leg.start + (leg.end - leg.start) * part, { zoom: 16.6, pitch: 58 });
	}
	const moved = () => (waiting ||= requestAnimationFrame(look));

	function enter(now: number, where: typeof scene) {
		const arrived = now !== at;
		[at, scene] = [now, where];
		if (arrived) {
			frame = 0;
			if (!auto && now >= 0 && loaded !== now) (sound.clear(), (clock = null));
			const hash = now >= 0 ? `#stop-${stops[now].n}` : '';
			if (location.hash !== hash) replaceState(`${location.pathname}${location.search}${hash}`, {});
		}
		if (!map) return;
		if (where === 'open' || where === 'end') map.fit({ duration: 1600 });
		else if (stops[now].place.point && (where === 'stop' || !legs[now])) map.fly(String(stops[now].n), { zoom: stops[now].place.point!.approximate ? 13.6 : 17, pitch: 58, duration: calm ? 0 : 1800 });
	}

	/* ---- Moving the page. ---- */
	let ticket = 0;
	let gliding = 0;
	/** Takes the page to a height, gently. The answer is whether it got there. */
	function glide(to: number, ms: number): Promise<boolean> {
		cancelAnimationFrame(gliding);
		const mine = ++ticket;
		if (calm || ms <= 0) {
			scrollTo({ top: to, behavior: 'instant' });
			return Promise.resolve(true);
		}
		const from = scrollY;
		const start = performance.now();
		return new Promise((done) => {
			const step = (now: number) => {
				if (mine !== ticket) return done(false);
				const part = Math.min(1, (now - start) / ms);
				scrollTo({ top: from + (to - from) * (part < 0.5 ? 4 * part ** 3 : 1 - (-2 * part + 2) ** 3 / 2), behavior: 'instant' });
				if (part < 1) gliding = requestAnimationFrame(step);
				else done(true);
			};
			gliding = requestAnimationFrame(step);
		});
	}
	const heightOf = (node: HTMLElement) => node.getBoundingClientRect().top + scrollY;
	const travel = (to: number) => (legs[to] ? Math.max(3400, Math.min(7500, 2600 + legs[to]!.meters * 7)) : 2600);

	async function go(to: number, focus = true) {
		if (to < 0) return void glide(0, 900);
		if (to >= stops.length) return void (ending && glide(heightOf(ending), 1400));
		const next = to === at + 1 && !(at < 0 && !data.map.source);
		const there = await glide(heightOf(arrivals[to]), next ? travel(to) : 700);
		if (!there) return;
		// Moving the keyboard to the name reads it aloud.
		if (!focus) said = t('Stop {n}, {title}', { n: stops[to].n, title: stops[to].title });
		else arrivals[to].querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
	}

	/* ---- Sound, and playing the whole tour. ---- */
	let run = 0;
	const rest = (ms: number) => new Promise((done) => setTimeout(done, ms));

	/** Tells one stop: its recording, or its words over the picture for as long as they take to read. */
	async function tell(i: number, mine: number): Promise<void> {
		const { voice } = stops[i];
		frame = 0;
		if (voice && !voice.note) {
			loaded = i;
			sound.put(soundUrl(voice.media.id), voice.start, voice.end);
			await sound.play();
			await rest(400);
			if (sound.playing) {
				while (mine === run && !sound.done && !sound.trouble) await rest(150);
				return;
			}
			if (mine !== run) return;
		}
		loaded = -1;
		const began = performance.now();
		const long = told[i].at(-1)?.end ?? 4;
		while (mine === run && (performance.now() - began) / 1000 < long) {
			clock = (performance.now() - began) / 1000;
			await rest(100);
		}
		if (mine === run) clock = null;
	}
	async function playAll(from = Math.max(0, at)) {
		sound.unlock();
		dock.pause();
		const mine = ++run;
		auto = true;
		for (let i = from; i < stops.length && mine === run; i++) {
			if (!(i === at && scene === 'stop' && !reading) && !(await glide(heightOf(arrivals[i]), travel(i)))) return;
			if (mine !== run) return;
			said = t('Stop {n}, {title}', { n: stops[i].n, title: stops[i].title });
			await rest(calm ? 300 : 1500);
			if (mine === run) await tell(i, mine);
			if (mine === run) await rest(900);
		}
		if (mine !== run) return;
		auto = false;
		if (ending) void glide(heightOf(ending), 1800);
	}
	function halt() {
		run++;
		ticket++;
		auto = false;
		clock = null;
		sound.pause();
	}
	/** One stop's recording, for somebody who is going through the page by themselves. */
	async function hear(i: number) {
		if (loaded === i && (sound.playing || sound.seconds > sound.start)) return void sound.toggle();
		sound.unlock();
		dock.pause();
		loaded = i;
		sound.put(soundUrl(stops[i].voice!.media.id), stops[i].voice!.start, stops[i].voice!.end);
		await sound.play();
	}
	/** Somebody who starts to scroll takes over. A recording goes on under them. */
	function taken() {
		ticket++;
		if (!auto) return;
		run++;
		auto = false;
		clock = null;
	}
	function keys(event: KeyboardEvent) {
		if (event.metaKey || event.ctrlKey || event.altKey || sheetOpen) return;
		if (/^(input|textarea|select)$/i.test((event.target as HTMLElement).tagName)) return;
		if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
			event.preventDefault();
			halt();
			void go(event.key === 'ArrowRight' ? at + 1 : at - 1);
		} else if (event.key === 'Escape' && busy) halt();
		else if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', ' ', 'Home', 'End'].includes(event.key) && (event.target as HTMLElement).tagName !== 'BUTTON') taken();
	}
	async function openMap() {
		halt();
		sheetOpen = true;
		await tick();
		sheet?.showModal();
	}

	onMount(() => {
		const motion = matchMedia('(prefers-reduced-motion: reduce)');
		calm = motion.matches;
		live = true;
		look();
		// While a stop is on the stage, its pictures take turns. The words of the page hold them still.
		const turns = setInterval(() => {
			if (scene === 'stop' && !reading && !calm && frames[at]?.length > 1 && !document.hidden) frame = (frame + 1) % frames[at].length;
		}, 6500);
		return () => {
			clearInterval(turns);
			run++;
			ticket++;
			cancelAnimationFrame(waiting);
			sound.stop();
		};
	});
</script>

<svelte:head>
	<title>{tour.title} · {data.collection.title}</title>
	{#if tour.summary}<meta name="description" content={tour.summary.slice(0, 200)} />{/if}
	{#if tour.status !== 'published' || tour.access !== 'public'}<meta name="robots" content="noindex" />{/if}
</svelte:head>
<EmbedDiscovery on={data.shareable} />
<svelte:window onscroll={moved} onresize={moved} onwheel={taken} ontouchmove={taken} onkeydown={keys} />

<p class="visually-hidden" role="status">{said}</p>

<div class={['look tour', { live }]} data-tone="dark">
	<div class={['bar', { solid: reading || scene === 'end' }]}>
		<a class="back" href="/c/{data.collection.slug}/places"><Icon name="left" size={18} /> <span lang={t.own(data.collection.title)}>{data.collection.title}</span></a>
		<span class="grow"></span>
		{#if onFoot && stops.length}<a class="chip strong" href="{base}/walk"><Icon name="walk" size={18} /> <span><T of="Walk it<more> with your phone</more>">{#snippet more(words)}<span class="more">{words}</span>{/snippet}</T></span></a>{/if}
	</div>

	<div class="stage" aria-hidden="true" inert>
		<div class={['ground', { seen: !live || scene === 'way' || (scene === 'stop' && !frames[at]?.length) || (scene === 'open' && !cover) || scene === 'end' }]}>
			{#if data.map.source}
				<ArchiveMap bind:this={map} {points} route={data.map.route} {walked} source={data.map.source} current={stop ? String(stop.n) : null} overlay={layer && { src: layer.src, corners: layer.corners, opacity: past }} tilt height="100svh" inPage={false} controls={false} names={false} label={t('The way')} onready={() => (enter(at, scene), look())} onplain={(on) => (plain = on)} />
			{/if}
			{#if (plain || !data.map.source) && spots.length > 1}
				<div class="drawn"><Line stops={spots} route={data.map.route} at={stop?.n} {walked} /></div>
			{/if}
		</div>
		{#if cover}<Frames pictures={[cover]} on={scene === 'open'} />{/if}
		{#each stops as one, i (one.n)}
			{#if live && Math.abs(i - at) < 2 && frames[i].length}
				<Frames pictures={frames[i]} pair={one.pair} on={scene === 'stop' && i === at} frame={i === at ? frame : 0} />
			{/if}
		{/each}
		<div class={[`shade ${scene}`, { reading }]}></div>
	</div>

	<div class="over">
		<header class="opening">
			{#if tour.status !== 'published'}<p class="notice">{t('Not public yet.')}{#if data.steward} <a href="/desk/places/tours/{tour.id}">{t('Edit')}</a>{/if}</p>{/if}
			<h1 lang={t.own(tour.title)}>{tour.title}</h1>
			{#if tour.summary}<p lang={t.own(tour.summary)} class="lede">{tour.summary}</p>{/if}
			<Translated of={[tour.title, tour.summary, ...stops.map((stop) => stop.body)]} />
			{#if stops.length}
				<div class="ways">
					{#if live}<button type="button" class="btn big" onclick={() => playAll(0)}><Icon name="play" size={20} /> {t('Play the tour')}</button>{/if}
					<a class="btn big quiet" href="#stop-{stops[0].n}" onclick={(event) => live && (event.preventDefault(), halt(), go(0))}>{t('Go through it yourself')} <Icon name="down" size={20} /></a>
				</div>
			{/if}
			<p class="facts">
				{[
					t.n(stops.length, '{n} stop', '{n} stops'),
					voices ? t.n(voices, '{n} with something to hear', '{n} with something to hear') : '',
					tour.length_note || (far > 80 && onFoot ? t('{n} miles on foot', { n: (far / 1609.34).toFixed(1) }) : ''),
					stops.length ? t('{time} to play', { time: minutes(lasts, t) }) : ''
				].filter(Boolean).join(' · ')}
			</p>
			{#if tour.care_note}<p class="care"><strong>{t('Before you go.')}</strong> <span lang={t.own(tour.care_note)}>{tour.care_note}</span></p>{/if}
		</header>
		{#if points.length}<noscript><div class="unmoving"><PlaceMap {points} streets={data.streets} route height={440} label={t('The route')} /></div></noscript>{/if}

		{#each stops as one, i (one.n)}
			<section class={['way', { first: !i, short: !legs[i] && !data.map.source }]} bind:this={ways[i]} aria-label={i ? t('On the way to {title}', { title: one.title }) : undefined}>
				<div class="held">
					{#if i ? legs[i] || stops[i - 1].onward : layer}
						<div class="cue">
							<p class="label">{i ? t('On to {title}', { title: one.title }) : t('The first stop is {title}', { title: one.title })}</p>
							{#if legs[i]}<p class="far">{legWords(legs[i]!, t)}</p>{/if}
							{#if i && stops[i - 1].onward}<p lang={t.own(stops[i - 1].onward)}>{stops[i - 1].onward}</p>{/if}
							{#if live && layer && !plain}
								<label class="fade"><span>{t('Today')}</span><input type="range" min="0" max="1" step="0.01" bind:value={past} aria-valuetext={new Intl.NumberFormat(t.lang, { style: 'percent' }).format(past)} aria-label={layer.date ? t('From today’s streets to the map of {date}', { date: layer.date }) : t('From today’s streets to the old map')} /><span>{layer.date || t('Then')}</span></label>
							{/if}
						</div>
					{/if}
				</div>
			</section>
			<section class="stop" id="stop-{one.n}" bind:this={arrivals[i]} aria-label={t('Stop {n}, {title}', { n: one.n, title: one.title })}>
				<div class={['arrival', { telling: caption && i === at && !reading }]}>
					<p class="n" aria-hidden="true">{one.n}</p>
					<h2 lang={t.own(one.title)} id="name-{one.n}" tabindex="-1">{one.title}</h2>
					{#if one.title !== one.place.name}<p class="place"><a href="/p/{one.place.id}">{one.place.name}</a></p>{/if}
					{#if one.landmark}<p lang={t.own(one.landmark)} class="place">{one.landmark}</p>{/if}
					{#if live && one.voice && !one.voice.note}
						<button type="button" class={['btn big hear', { on: loaded === i && sound.playing }]} aria-describedby="name-{one.n}" onclick={() => (auto ? halt() : hear(i))}>
							<Icon name={loaded === i && sound.playing ? 'pause' : 'play'} size={20} />
							{loaded === i && sound.playing ? t('Pause') : t('Listen')}{#if one.voice.end !== null}<span class="long">{formatTime((one.voice.end - one.voice.start) * 1000)}</span>{/if}
						</button>
					{/if}
				</div>
				<div class={['story', { gone: live && scene === 'way' && i !== at }]}>
					<StopParts stop={one} wide>
						{#if one.voice}
							<div class="heard">
								{#if one.voice.note}<p><strong>{t('Before you listen:')}</strong> <span lang={t.own(one.voice.note)}>{one.voice.note}</span></p>{/if}
								{#if live && one.voice.note}<button type="button" class="btn quiet" aria-describedby="name-{one.n}" onclick={() => hear(i)}><Icon name={loaded === i && sound.playing ? 'pause' : 'play'} size={18} /> {loaded === i && sound.playing ? t('Pause') : t('Listen')}</button>{/if}
								<noscript><audio controls preload="none" src="{soundUrl(one.voice.media.id)}#t={one.voice.start}{one.voice.end === null ? '' : `,${one.voice.end}`}" aria-label={one.voice.title}></audio></noscript>
								{#if one.voice.lines.length}
									<details>
										<summary>{t('Read what is said in the recording')}</summary>
										{#each one.voice.lines as line (line.at)}<p lang={t.own()} class={{ said: loaded === i && sound.playing && line.text === caption }}>{#if line.speaker}<span class="label">{line.speaker}</span>{/if}{line.text}</p>{/each}
									</details>
								{/if}
								<p class="from"><T of={'From <a>{title}</a>. {credit}'} values={{ title: one.voice.title, credit: one.voice.credit }}>{#snippet a(words)}<a href="/i/{one.voice!.accession}{one.voice!.start ? `?t=${one.voice!.start}` : ''}">{words}</a>{/snippet}</T></p>
							</div>
						{/if}
					</StopParts>
				</div>
			</section>
		{/each}

		<section class="ending" bind:this={ending} aria-labelledby="the-end">
			<div class="card">
				<h2 id="the-end">{onFoot ? t('The end of the walk') : t('The end of the tour')}</h2>
				{#if met.length}
					<p class="label">{t('What you saw and heard')}</p>
					<ul class="plain met">{#each met as [accession, item] (accession)}<li><a lang={t.own(item.title)} href="/i/{accession}">{item.title}</a>{#if item.credit}<span class="muted" lang={t.own(item.credit)}>{item.credit}</span>{/if}</li>{/each}</ul>
				{/if}
				{#if tour.credits}<div class="credits"><p class="label">{t('Credits')}</p><Markdown blocks={renderMarkdown(tour.credits)} /></div>{/if}
				<p class="last">
					{#if onFoot}<a class="btn" href="{base}/walk">{t('Walk it with your phone')}</a>{/if}
					<a class="btn quiet" href="{base}/paper">{t('Print it')}</a>
					<a class="btn quiet" href="/c/{data.collection.slug}/places">{t('All the places')}</a>
				</p>
			</div>
		</section>
	</div>

	{#if live && stops.length}
		{#if caption && !reading && scene !== 'end'}<p class="caption" aria-hidden="true">{#key caption}<span>{caption}</span>{/key}</p>{/if}
		<nav class={['rail', { away: scene === 'open' }]} aria-label={t('Stops')}>
			<button type="button" class="round" onclick={() => (halt(), go(at - 1))} aria-label={at > 0 ? t('Back to {title}', { title: stops[at - 1].title }) : t('Back to the start')}><Icon name="left" /></button>
			<div class="middle">
				<ol class="plain">
					{#each stops as one, i (one.n)}
						<li><a href="#stop-{one.n}" onclick={(event) => (event.preventDefault(), halt(), go(i))} aria-current={i === at ? 'step' : undefined} aria-label="{one.n}. {one.title}" title={one.title} class={{ past: i < at || scene === 'end' }}><i style:width="{i < at || scene === 'end' ? 100 : i === at ? (loaded === i && sound.end !== null && sound.playing ? Math.max(8, ((sound.seconds - sound.start) / (sound.end - sound.start)) * 100) : 100) : 0}%"></i></a></li>
					{/each}
				</ol>
				<p>{#if scene === 'end'}{t('The end')}{:else if stop}<b>{stop.n}</b> {stop.title}{:else}{tour.title}{/if}</p>
			</div>
			<button type="button" class="round play" onclick={() => (busy ? halt() : playAll())} aria-label={busy ? t('Pause') : t('Play the tour from here')}><Icon name={busy ? 'pause' : 'play'} /></button>
			<button type="button" class="round" disabled={scene === 'end'} onclick={() => (halt(), go(at + 1))} aria-label={at + 1 < stops.length ? t('On to {title}', { title: stops[at + 1].title }) : t('To the end')}><Icon name="right" /></button>
		</nav>
		{#if points.length}
			<button type="button" class={['corner', { away: scene === 'open', reading: reading || scene === 'end' }]} onclick={openMap} aria-label={t('Open the map')}>
				{#if spots.length > 1}<Line stops={spots} route={data.map.route} at={stop?.n} {walked} />{:else}<Icon name="pin" size={28} />{/if}
				<span>{t('Map')}</span>
			</button>
		{/if}
	{/if}
</div>

{#if sheetOpen}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
	<dialog class="sheet" bind:this={sheet} aria-label={t('The map of the tour')} onclose={() => (sheetOpen = false)} onclick={(event) => event.target === sheet && sheet?.close()}>
		<div class="top"><h2 lang={t.own(tour.title)}>{tour.title}</h2><button type="button" class="round" onclick={() => sheet?.close()} aria-label={t('Close the map')}><Icon name="close" /></button></div>
		<div class="both">
			<ArchiveMap {points} route={data.map.route} walked={1} source={data.map.source} overlays={data.map.overlays} streets={data.streets} current={stop ? String(stop.n) : null} height="min(72svh, 46rem)" inPage={false} label={t('The map of the tour')} onselect={(id) => (sheet?.close(), go(stops.findIndex((one) => String(one.n) === id)))} />
			<ol class="plain">
				{#each stops as one, i (one.n)}
					<li><button type="button" aria-current={i === at ? 'step' : undefined} onclick={() => (sheet?.close(), go(i))}><b>{one.n}</b><span>{one.title}{#if !one.place.point}<small>{t('Not shown on the map, out of respect for the people closest to it')}</small>{:else if one.place.point.approximate}<small>{t('The area is shown, not the spot')}</small>{/if}</span></button></li>
				{/each}
			</ol>
		</div>
	</dialog>
{/if}

<style>
	:global(html:has(.tour)) {
		background: #0b0c18;
	}
	.tour {
		--rail: 4.4rem;
		/* The streets at night, in the colors of the archive. */
		--map-ground: color-mix(in oklab, var(--d-ground) 78%, #27324a);
		--map-water: #14384f;
		--map-park: color-mix(in oklab, var(--d-ground) 62%, #2c5a45);
		--map-street: color-mix(in oklab, var(--d-ground) 48%, #8b94a8);
		--map-building: color-mix(in oklab, var(--d-ground) 58%, #5d6780);
		--map-ink: #fff;
		--map-label: #c9cede;
		--map-accent: var(--accent);
		position: relative;
		color: var(--ink);
		background: var(--ground);
	}
	/* ---- The bar at the top ---- */
	.bar {
		position: sticky;
		top: 0;
		z-index: 30;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		height: 4.25rem;
		margin-bottom: -4.25rem;
		padding: 0 var(--gutter);
		background: linear-gradient(rgb(6 7 14 / 72%), rgb(6 7 14 / 0%));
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
	.back {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
		min-height: 2.75rem;
		font-weight: 600;
		color: #fff;
		text-decoration: none;
	}
	.back span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.back:hover span {
		text-decoration: underline;
	}
	.grow {
		flex: 1;
	}
	.chip {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 0.4rem;
		min-height: 2.75rem;
		padding: 0.4rem 1.05rem;
		font: 600 0.98rem/1.2 var(--sans);
		color: #fff;
		background: rgb(12 13 24 / 58%);
		border: 1px solid rgb(255 255 255 / 34%);
		border-radius: 99px;
		text-decoration: none;
		cursor: pointer;
		backdrop-filter: blur(10px);
	}
	.chip:hover {
		color: #14152a;
		background: #fff;
	}

	/* ---- The stage, which stays while the page passes over it ---- */
	.stage {
		position: sticky;
		top: 0;
		height: 100svh;
		overflow: hidden;
		pointer-events: none;
	}
	.stage > div {
		position: absolute;
		inset: 0;
	}
	.ground {
		opacity: 0;
		transition: opacity 0.9s var(--ease);
	}
	.ground.seen {
		opacity: 1;
	}
	.ground :global(.frame) {
		height: 100svh;
		border-radius: 0;
	}
	.ground :global(.frame .drawn),
	.ground :global(.frame::after) {
		display: none;
	}
	.drawn {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		padding: 16vh 12vw;
		background: radial-gradient(90% 80% at 60% 40%, color-mix(in oklab, var(--accent) 26%, var(--ground)), var(--ground));
	}
	.drawn :global(svg) {
		max-width: 70svh;
	}
	.shade {
		background:
			linear-gradient(to top, rgb(6 7 14 / 90%), rgb(6 7 14 / 42%) 42%, rgb(6 7 14 / 8%) 72%),
			linear-gradient(to right, rgb(6 7 14 / 48%), rgb(6 7 14 / 0%) 62%);
		transition:
			background-color 0.7s,
			opacity 0.7s;
	}
	.shade.way {
		opacity: 0.35;
	}
	.shade.end,
	.shade.reading {
		background-color: rgb(8 9 18 / 86%);
	}

	/* ---- What passes over it ---- */
	.over {
		position: relative;
		z-index: 2;
		margin-top: -100svh;
	}
	.opening {
		display: grid;
		align-content: end;
		justify-items: start;
		gap: 1.1rem;
		min-height: 100svh;
		padding: 6rem var(--gutter) clamp(2.5rem, 7vh, 5rem);
	}
	h1,
	h2 {
		margin: 0;
		color: #fff;
		text-wrap: balance;
	}
	h1 {
		max-width: 13ch;
		font-size: calc(clamp(3.1rem, 10vw, 8.5rem) * var(--title-size));
		line-height: 0.95;
	}
	.lede {
		max-width: 40ch;
		margin: 0;
		font-size: clamp(1.15rem, 1.9vw, 1.5rem);
		line-height: 1.45;
		color: rgb(255 255 255 / 90%);
	}
	.ways,
	.last {
		display: flex;
		flex-wrap: wrap;
		gap: 0.7rem;
		margin: 0.4rem 0 0;
	}
	.big {
		min-height: 3.4rem;
		padding-inline: 1.5rem;
		font-size: 1.1rem;
	}
	.ways .quiet {
		color: #fff;
		background: rgb(12 13 24 / 50%);
		border-color: rgb(255 255 255 / 45%);
		backdrop-filter: blur(10px);
	}
	.ways .quiet:hover {
		color: #14152a;
		background: #fff;
	}
	.facts {
		margin: 0;
		color: rgb(255 255 255 / 80%);
	}
	.care {
		max-width: 60ch;
		margin: 0;
		padding: 0.8rem 1.1rem;
		color: #fff;
		background: rgb(12 13 24 / 62%);
		border-radius: var(--r-2);
	}
	.unmoving {
		max-width: 60rem;
		margin: 2rem var(--gutter);
		padding: 1rem;
		background: var(--ground);
		border-radius: var(--r-2);
	}
	.way {
		position: relative;
		height: 170svh;
		pointer-events: none;
	}
	.way.first {
		height: 140svh;
	}
	.way.short {
		height: 75svh;
	}
	/* The card stays above the bar at the bottom for as long as the way lasts, however long its words are. */
	.held {
		position: sticky;
		top: 0;
		display: grid;
		align-content: end;
		height: 100svh;
		padding: 0 var(--gutter) calc(var(--rail) + 2rem);
	}
	.cue {
		display: grid;
		gap: 0.35rem;
		width: fit-content;
		max-width: min(27rem, 100%);
		padding: 1rem 1.25rem;
		color: #fff;
		background: rgb(12 13 24 / 80%);
		border-radius: var(--r-2);
		pointer-events: auto;
		backdrop-filter: blur(14px);
	}
	.fade {
		display: grid;
		grid-template-columns: auto minmax(8rem, 1fr) auto;
		align-items: center;
		gap: 0.7rem;
		margin-top: 0.35rem;
		padding-top: 0.35rem;
		font-weight: 600;
		border-top: 1px solid rgb(255 255 255 / 18%);
	}
	.fade input {
		min-height: 2.75rem;
		accent-color: var(--accent);
	}
	.cue p {
		margin: 0;
	}
	.cue .label {
		color: rgb(255 255 255 / 78%);
	}
	.far {
		font-size: 1.2rem;
		font-weight: 600;
	}
	.arrival {
		display: grid;
		align-content: end;
		justify-items: start;
		gap: 0.6rem;
		min-height: 100svh;
		padding: 6rem var(--gutter) calc(var(--rail) + 3.5rem);
	}
	.n {
		margin: 0;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: calc(clamp(3rem, 7vw, 6rem) * var(--title-size));
		line-height: 0.9;
		color: color-mix(in oklab, var(--accent) 82%, #fff);
	}
	.arrival h2 {
		max-width: 16ch;
		font-size: calc(clamp(2.6rem, 7.6vw, 6.4rem) * var(--title-size));
		line-height: 0.98;
		outline: none;
	}
	.place {
		max-width: 46ch;
		margin: 0;
		font-size: 1.12rem;
		color: rgb(255 255 255 / 88%);
	}
	.place a {
		color: inherit;
	}
	.hear {
		margin-top: 0.5rem;
	}
	/* While a stop is told, its words take the place of the lines under its name. */
	.arrival .place,
	.hear {
		transition: opacity 0.4s;
	}
	.telling .place,
	.telling .hear {
		opacity: 0;
	}
	.long {
		margin-left: 0.2rem;
		font-weight: 500;
		opacity: 0.8;
	}
	.story {
		max-width: 92rem;
		padding: 4vh var(--gutter) 24vh;
		transition: opacity 0.45s;
	}
	.story.gone {
		opacity: 0;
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
	.said {
		color: #fff;
	}
	.from {
		color: var(--ink-2);
	}
	.ending {
		display: grid;
		place-items: center;
		min-height: 100svh;
		padding: 7rem var(--gutter) calc(var(--rail) + 4rem);
	}
	.card {
		width: min(48rem, 100%);
		padding: clamp(1.5rem, 4vw, 3rem);
		background: color-mix(in oklab, var(--ground) 88%, transparent);
		border-radius: var(--r-3);
		backdrop-filter: blur(18px);
	}
	.card h2 {
		margin-bottom: 1.5rem;
		font-size: calc(clamp(2rem, 5vw, 3.4rem) * var(--title-size));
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

	/* ---- The words being spoken, the rail and the corner map ---- */
	.caption {
		position: fixed;
		inset: auto 0 calc(var(--rail) + 2.1rem);
		z-index: 25;
		height: 8.6rem;
		margin: 0;
		padding: 0 var(--gutter);
		pointer-events: none;
	}
	.caption span {
		display: block;
		width: fit-content;
		max-width: min(38ch, 100%);
		font-size: clamp(1.2rem, 2.3vw, 1.7rem);
		font-weight: 600;
		line-height: 1.35;
		text-wrap: balance;
		color: #fff;
		text-shadow: 0 0 1.2rem rgb(6 7 14 / 90%), 0 1px 3px rgb(6 7 14 / 90%);
		animation: up 0.4s var(--ease) both;
	}
	@keyframes up {
		from {
			opacity: 0;
			translate: 0 0.6rem;
		}
	}
	.rail {
		position: fixed;
		bottom: max(1rem, env(safe-area-inset-bottom));
		left: 50%;
		z-index: 26;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto auto;
		align-items: center;
		gap: 0.7rem;
		width: min(40rem, 100% - 1.5rem);
		min-height: var(--rail);
		padding: 0.6rem;
		color: #fff;
		background: rgb(14 15 28 / 86%);
		border: 1px solid rgb(255 255 255 / 14%);
		border-radius: 99px;
		translate: -50% 0;
		backdrop-filter: blur(16px);
		transition:
			opacity 0.4s,
			translate 0.5s var(--ease);
	}
	.corner.away {
		opacity: 0;
		pointer-events: none;
		visibility: hidden;
	}
	.rail.away {
		opacity: 0;
		translate: -50% 1.5rem;
		pointer-events: none;
		visibility: hidden;
	}
	.rail .round {
		color: #fff;
		background: rgb(255 255 255 / 12%);
		border-color: transparent;
	}
	.rail .round:hover:not(:disabled) {
		color: #14152a;
		background: #fff;
	}
	.rail .round:disabled {
		opacity: 0.35;
	}
	.rail .play {
		color: var(--on-accent);
		background: var(--accent);
	}
	.middle {
		min-width: 0;
	}
	.middle ol {
		display: flex;
		gap: 4px;
	}
	.middle li {
		flex: 1;
	}
	.middle li a {
		display: grid;
		align-items: center;
		height: 1.5rem;
	}
	.middle li a::before {
		content: '';
		grid-area: 1 / 1;
		height: 5px;
		background: rgb(255 255 255 / 26%);
		border-radius: 9px;
	}
	.middle li a:hover::before {
		background: rgb(255 255 255 / 55%);
	}
	.middle i {
		grid-area: 1 / 1;
		height: 5px;
		background: var(--accent);
		border-radius: 9px;
		transition: width 0.3s linear;
	}
	.middle .past i {
		background: #fff;
	}
	.middle p {
		margin: 0;
		overflow: hidden;
		font-size: 0.98rem;
		font-weight: 500;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.middle b {
		margin-right: 0.3rem;
		color: color-mix(in oklab, var(--accent) 70%, #fff);
	}
	.corner {
		position: fixed;
		right: var(--gutter);
		bottom: max(1rem, env(safe-area-inset-bottom));
		z-index: 26;
		display: grid;
		justify-items: center;
		width: 9rem;
		padding: 0.8rem 0.8rem 0.5rem;
		font: 600 0.95rem/1.3 var(--sans);
		color: #fff;
		background: rgb(14 15 28 / 86%);
		border: 1px solid rgb(255 255 255 / 14%);
		border-radius: var(--r-2);
		cursor: pointer;
		backdrop-filter: blur(16px);
		transition:
			opacity 0.4s,
			border-color 0.2s;
	}
	.corner:hover {
		border-color: #fff;
	}
	.corner :global(svg) {
		max-height: 5.5rem;
	}
	.sheet {
		width: min(76rem, 100vw - 1.5rem);
		max-width: none;
		max-height: calc(100dvh - 1.5rem);
		padding: 1rem;
		overflow: auto;
		color: var(--ink);
		background: var(--ground);
		border: 0;
		border-radius: var(--r-3);
	}
	.sheet::backdrop {
		background: rgb(6 7 14 / 70%);
		backdrop-filter: blur(6px);
	}
	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		margin-bottom: 0.8rem;
	}
	.top h2 {
		font-size: calc(1.5rem * var(--title-size));
		color: inherit;
	}
	.both {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 17rem;
		gap: 1rem;
	}
	.both ol {
		max-height: min(72svh, 46rem);
		overflow-y: auto;
	}
	.both li button {
		display: grid;
		grid-template-columns: 1.6rem minmax(0, 1fr);
		width: 100%;
		min-height: 2.9rem;
		padding: 0.6rem 0.75rem;
		font: 500 1rem/1.35 var(--sans);
		color: inherit;
		text-align: left;
		background: none;
		border: 0;
		border-radius: var(--r);
		cursor: pointer;
	}
	.both li button:hover {
		background: var(--wash);
	}
	.both li button[aria-current] {
		background: var(--tile-1);
	}
	small {
		display: block;
		font-size: 0.88rem;
		color: var(--ink-2);
	}
	@media (max-width: 78rem) {
		.corner {
			bottom: calc(max(1rem, env(safe-area-inset-bottom)) + var(--rail) + 0.75rem);
		}
	}
	@media (max-width: 48rem) {
		.more {
			display: none;
		}
		.corner {
			top: 4.5rem;
			bottom: auto;
			width: 5.4rem;
			padding: 0.5rem 0.5rem 0.3rem;
			font-size: 0.88rem;
		}
		.corner.reading {
			opacity: 0;
			pointer-events: none;
			visibility: hidden;
		}
		.corner :global(svg) {
			max-height: 3.4rem;
		}
		.rail {
			gap: 0.5rem;
			border-radius: var(--r-3);
		}
		.held {
			padding-bottom: calc(var(--rail) + 1.75rem);
		}
		.both {
			grid-template-columns: minmax(0, 1fr);
		}
		.both ol {
			max-height: none;
		}
	}
	@media print {
		.stage,
		.bar,
		.rail,
		.corner,
		.way {
			display: none;
		}
		.over {
			margin-top: 0;
		}
	}
</style>
