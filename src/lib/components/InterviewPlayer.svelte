<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { dock } from '#lib/client/dock.svelte.ts';
	import { formatTime, type Line } from '#lib/shared/transcript.ts';
	import Icon from './Icon.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	interface Recording {
		src: string | null;
		mime: string;
		video: boolean;
		captions?: string | null;
		transcript: Line[];
	}

	let {
		recording,
		startAt = 0,
		title,
		who = '',
		href = '',
		still = null
	,
		language = ''
	}: { recording: Recording; startAt?: number; title: string; who?: string; href?: string; still?: string | null; language?: string } = $props();

	let media = $state<HTMLMediaElement>();
	let list = $state<HTMLOListElement>();
	let duration = $state(0);
	let time = $state(0);
	let playing = $state(false);
	let rate = $state(1);
	let query = $state('');
	let copied = $state(false);
	let lastScroll = 0;

	const lines = $derived(recording.transcript);
	// Links carry whole seconds. Land on the line that starts within that second.
	const startMs = $derived(lines.find((line) => Math.floor(line.start_ms / 1000) === startAt)?.start_ms ?? startAt * 1000);
	const longest = $derived(Math.max(duration * 1000, ...lines.map((line) => line.end_ms), 1));
	const withHours = $derived(longest >= 3600000);
	const current = $derived.by(() => {
		const ms = time * 1000;
		let found = -1;
		for (let i = 0; i < lines.length; i++) {
			if (lines[i].start_ms <= ms) found = i;
			else break;
		}
		return found;
	});
	const needle = $derived(query.trim().toLowerCase());
	const matches = $derived(
		needle ? lines.filter((line) => line.kind === 'line' && line.body.toLowerCase().includes(needle)).length : 0
	);
	const gaps = $derived(lines.filter((line) => line.kind === 'gap'));
	const speakers = $derived([...new Set(lines.filter((line) => line.kind === 'line').map((line) => line.speaker))]);
	/** Who is speaking when, drawn from the transcript. Lines by one person that follow each other are one stretch. */
	const stretches = $derived.by(() => {
		const out: { start: number; end: number; who: number }[] = [];
		for (const line of lines) {
			if (line.kind !== 'line') continue;
			const last = out[out.length - 1];
			const who = speakers.indexOf(line.speaker);
			if (last && last.who === who && line.start_ms - last.end < 4000) last.end = Math.max(last.end, line.end_ms);
			else out.push({ start: line.start_ms, end: line.end_ms, who });
		}
		return out;
	});
	const said = $derived(current >= 0 && lines[current].kind === 'line' ? lines[current] : null);
	let went = false;

	function pieces(body: string) {
		if (!needle) return [{ text: body, hit: false }];
		const out: { text: string; hit: boolean }[] = [];
		const lower = body.toLowerCase();
		let at = 0;
		for (let i = lower.indexOf(needle); i !== -1; i = lower.indexOf(needle, at)) {
			if (i > at) out.push({ text: body.slice(at, i), hit: false });
			out.push({ text: body.slice(i, i + needle.length), hit: true });
			at = i + needle.length;
		}
		if (at < body.length) out.push({ text: body.slice(at), hit: false });
		return out;
	}

	function seek(ms: number, play = true) {
		if (!media) return;
		media.currentTime = ms / 1000;
		time = ms / 1000;
		if (play) media.play().catch(() => {});
	}

	function toggle() {
		if (!media) return;
		if (media.paused) {
			dock.close();
			media.play().catch(() => {});
		} else media.pause();
	}

	function cycleRate() {
		rate = rate >= 1.5 ? 0.75 : rate + 0.25;
		if (media) media.playbackRate = rate;
	}

	async function copyMoment() {
		const url = new URL(location.href);
		url.searchParams.set('t', String(Math.floor(time)));
		url.hash = '';
		try {
			await navigator.clipboard.writeText(url.href);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			prompt(t('Copy this link'), url.href);
		}
	}

	// Follow the speaker, unless the reader is scrolling the transcript themselves.
	$effect(() => {
		const index = current;
		if (!list || index < 0 || !playing || Date.now() - lastScroll < 4000) return;
		const row = list.children[index] as HTMLElement | undefined;
		if (!row) return;
		const top = row.offsetTop;
		if (top < list.scrollTop + 40 || top > list.scrollTop + list.clientHeight - 80) {
			list.scrollTo({ top: Math.max(0, top - 60), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
		}
	});

	/** Leaving the page while it plays moves the player to the bottom of the window. */
	onDestroy(() => {
		if (typeof window === 'undefined' || !media || recording.video || media.paused || went) return;
		went = true;
		dock.adopt(media, { title, line: who, href });
	});

	onMount(() => {
		const was = href ? dock.returned(href) : null;
		if (was && !startAt) {
			const go = () => (seek(was.at * 1000, was.playing), undefined);
			if (media && media.readyState >= 1) go();
			else media?.addEventListener('loadedmetadata', go, { once: true });
		} else dock.pause();
		if (startAt) time = startMs / 1000;
		// The recording may have arrived before this page was ready to hear about it.
		if (media && media.readyState >= 1) ready();
		if (startAt && list) {
			const index = lines.findLastIndex((line) => line.start_ms <= startMs);
			const row = list.children[Math.max(0, index)] as HTMLElement | undefined;
			if (row) list.scrollTop = Math.max(0, row.offsetTop - 60);
		}
	});

	function ready() {
		if (!media) return;
		duration = Number.isFinite(media.duration) ? media.duration : 0;
		if (startAt && media.currentTime < 0.5) {
			media.currentTime = startMs / 1000;
			time = startMs / 1000;
		}
	}
</script>

<div class="interview">
	{#if recording.src}
		{#if recording.video}
			<!-- svelte-ignore a11y_media_has_caption -->
			<video
				bind:this={media}
				src={recording.src}
				preload="metadata"
				playsinline
				onloadedmetadata={ready}
				ontimeupdate={() => (time = media!.currentTime)}
				onplay={() => (playing = true)}
				onpause={() => (playing = false)}
				onclick={toggle}
			>
				{#if recording.captions}<track kind="captions" src={recording.captions} srclang="en" label={t('Transcript')} default />{/if}
			</video>
		{:else}
			<audio
				bind:this={media}
				src={recording.src}
				preload="metadata"
				onloadedmetadata={ready}
				ontimeupdate={() => (time = media!.currentTime)}
				onplay={() => (playing = true)}
				onpause={() => (playing = false)}
			>
				{#if recording.captions}<track kind="captions" src={recording.captions} srclang="en" label={t('Transcript')} default />{/if}
			</audio>
		{/if}

		<div class={['player', { playing, film: recording.video }]}>
			{#if !recording.video}
				<div class="now" aria-hidden="true">
					{#if still}<img src="/file/{still}/thumb" alt="" />{/if}
					{#key said?.start_ms}<p class={{ first: !said }}>{said ? said.body : who || title}</p>{/key}
				</div>
			{/if}
			<div class="controls">
				<button class="play" type="button" onclick={toggle} aria-label={playing ? t('Pause') : t('Play {title}', { title })}><Icon name={playing ? 'pause' : 'play'} size={28} /></button>
				<div class="track">
					<div class="bar">
						{#each stretches as part (part.start)}
							<span class={[`stretch s${part.who % 3}`, { past: part.start <= time * 1000 }]} style:left="{(part.start / longest) * 100}%" style:width="{Math.max(0.25, ((part.end - part.start) / longest) * 100)}%"></span>
						{/each}
						{#each gaps as gap (gap.start_ms)}
							<span class="gap-mark" aria-hidden="true" title={t('Kept private')} style:left="{(gap.start_ms / longest) * 100}%" style:width="{Math.max(0.6, ((gap.end_ms - gap.start_ms) / longest) * 100)}%"></span>
						{/each}
						<div class="fill" style:width="{duration ? (time / duration) * 100 : 0}%"></div>
						<input
							type="range"
							min="0"
							max={duration || 1}
							step="0.1"
							value={time}
							aria-label={t('Position in the recording')}
							aria-valuetext={t('{time} of {time2}', { time: formatTime(time * 1000, withHours), time2: formatTime(duration * 1000, withHours) })}
							oninput={(event) => seek(Number(event.currentTarget.value) * 1000, false)}
						/>
					</div>
					<div class="times">
						<span>{formatTime(time * 1000, withHours)}</span>
						{#if speakers.length > 1 && speakers.length < 4}<span class="key">{#each speakers as speaker, n (speaker)}<span><i class="s{n % 3}"></i>{speaker}</span>{/each}</span>{/if}
						<span>{duration ? formatTime(duration * 1000, withHours) : ''}</span>
					</div>
				</div>
				<div class="tools">
					<button class="tool" type="button" onclick={() => seek(Math.max(0, time - 10) * 1000, playing)} aria-label={t('Back ten seconds')}><Icon name="back" size={22} /></button>
					<button class="tool" type="button" onclick={cycleRate} aria-label={t('Playback speed, {rate} times', { rate })}>{rate}×</button>
				</div>
			</div>
		</div>
	{:else}
		<div class="not-online">
			<p>{t('The recording is not online yet.')}</p>
			<p class="muted">{t('Some of it is private, and the stewards have not yet made a copy without those parts. The open lines of the transcript are below.')}</p>
		</div>
	{/if}

	{#if lines.length}
		<div class="transcript-head">
			<p class="label">{t('Transcript')}</p>
			<div class="find">
				<input type="search" bind:value={query} placeholder={t('Find in the transcript')} aria-label={t('Find in the transcript')} />
				{#if needle}<span class="label count" aria-live="polite">{t.n(matches, '{n} line', '{n} lines')}</span>{/if}
			</div>
			{#if recording.src}
				<button class="link-btn moment" type="button" onclick={copyMoment}>{copied ? t('Link copied') : t('Copy a link to this moment')}</button>
			{/if}
		</div>
		<ol class="transcript" bind:this={list} onscroll={() => (lastScroll = Date.now())} onwheel={() => (lastScroll = Date.now())}>
			{#each lines as line, index (index)}
				{#if line.kind === 'gap'}
					<li class="gap">
						<span class="time number">{formatTime(line.start_ms, withHours)}</span>
						<span class="muted">{t('A part kept private, until {time}', { time: formatTime(line.end_ms, withHours) })}</span>
					</li>
				{:else}
					{const previous = $derived(lines[index - 1])}
					{const showSpeaker = $derived(line.speaker && !(previous?.kind === 'line' && previous.speaker === line.speaker))}
					<li class={{ current: index === current, dim: needle && !line.body.toLowerCase().includes(needle) }} aria-current={index === current ? 'true' : undefined}>
						{#if recording.src}
							<button class="time number" onclick={() => seek(line.start_ms)} aria-label={t('Play from {time}', { time: formatTime(line.start_ms, withHours) })}>{formatTime(line.start_ms, withHours)}</button>
						{:else}
							<span class="time number">{formatTime(line.start_ms, withHours)}</span>
						{/if}
						<div class="words">
							{#if showSpeaker}<span class="speaker">{line.speaker}</span>{/if}
							<p lang={t.own(null, language)}>{#each pieces(line.body) as piece, n (n)}{#if piece.hit}<mark lang={t.own(piece.text)}>{piece.text}</mark>{:else}{piece.text}{/if}{/each}</p>
						</div>
					</li>
				{/if}
			{/each}
		</ol>
	{:else if recording.src}
		<p class="muted no-text">{t('There is no transcript yet.')}</p>
	{/if}
</div>

<style>
	.interview {
		display: grid;
		gap: 1.25rem;
	}
	video {
		width: 100%;
		max-height: 72vh;
		background: #000;
		border-radius: var(--r-3);
		cursor: pointer;
	}
	.player {
		overflow: hidden;
		color: var(--on-c2);
		background: var(--c2);
		border-radius: var(--r-3);
	}
	.film {
		color: var(--ink);
		background: var(--wash);
	}
	/* The words being spoken, large. The transcript below holds the same words for screen readers. */
	.now {
		display: flex;
		align-items: center;
		gap: clamp(1rem, 3vw, 2.25rem);
		min-height: clamp(12rem, 24vw, 17rem);
		padding: clamp(1.25rem, 3.4vw, 2.75rem) clamp(1.25rem, 3.4vw, 2.75rem) 0;
	}
	.now img {
		flex: none;
		width: clamp(5.5rem, 15vw, 10rem);
		aspect-ratio: 1;
		object-fit: cover;
		border-radius: var(--r-2);
	}
	.now p {
		display: -webkit-box;
		-webkit-line-clamp: 5;
		line-clamp: 5;
		-webkit-box-orient: vertical;
		overflow: hidden;
		/* Room under the last line would show the top of the line that was cut off. */
		margin: 0;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-stretch: var(--title-width);
		font-size: calc(clamp(1.3rem, 2.7vw, 2.1rem) * var(--title-size));
		letter-spacing: calc(var(--title-track) * 0.8);
		line-height: calc(var(--title-lead) + 0.2);
		text-wrap: balance;
		animation: rise 0.35s var(--ease) both;
	}
	.now p.first {
		font-size: calc(clamp(1.8rem, 4vw, 3.2rem) * var(--title-size));
		line-height: var(--title-lead);
	}
	.controls {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: clamp(0.75rem, 2vw, 1.4rem);
		padding: clamp(1rem, 2.4vw, 1.6rem) clamp(1rem, 3.4vw, 2.75rem) clamp(1rem, 2.4vw, 1.6rem);
	}
	.play {
		display: grid;
		place-items: center;
		width: 4.1rem;
		height: 4.1rem;
		padding: 0;
		color: var(--c2);
		background: var(--on-c2);
		border: 0;
		border-radius: 50%;
		cursor: pointer;
		transition: transform 0.3s var(--spring);
	}
	.film .play {
		color: var(--ground);
		background: var(--ink);
	}
	.play:hover {
		transform: scale(1.07);
	}
	.player :focus-visible {
		outline-color: currentColor;
	}
	.bar {
		position: relative;
		height: 2.6rem;
	}
	.bar::before {
		content: '';
		position: absolute;
		inset: calc(50% - 2px) 0 auto;
		height: 4px;
		background: color-mix(in oklab, currentColor 22%, transparent);
		border-radius: 2px;
	}
	/* Each stretch of speech stands on the line at its own time, taller for the first speaker, and fills in as it is played. */
	.stretch {
		position: absolute;
		top: 50%;
		height: var(--high);
		transform: translateY(-50%);
		background: currentColor;
		border-radius: 2px;
		opacity: 0.34;
		transition: opacity 0.3s;
		pointer-events: none;
	}
	.s0 {
		--high: 0.85rem;
	}
	.s1 {
		--high: 1.7rem;
	}
	.s2 {
		--high: 1.25rem;
	}
	.stretch.past {
		opacity: 1;
	}
	.fill {
		position: absolute;
		left: 0;
		top: calc(50% - 2px);
		height: 4px;
		background: currentColor;
		border-radius: 2px;
		pointer-events: none;
	}
	.gap-mark {
		position: absolute;
		top: calc(50% - 0.6rem);
		height: 1.2rem;
		background: repeating-linear-gradient(135deg, currentColor 0 1.5px, transparent 1.5px 5px);
		opacity: 0.6;
		pointer-events: none;
	}
	input[type='range'] {
		position: relative;
		width: 100%;
		height: 100%;
		margin: 0;
		background: transparent;
		appearance: none;
		-webkit-appearance: none;
		cursor: pointer;
	}
	input[type='range']::-webkit-slider-runnable-track {
		height: 100%;
		background: transparent;
	}
	input[type='range']::-webkit-slider-thumb {
		-webkit-appearance: none;
		width: 1.15rem;
		height: 1.15rem;
		margin-top: 0.725rem;
		background: var(--on-c2);
		border: 3px solid var(--c2);
		border-radius: 50%;
		box-shadow: 0 0 0 2px var(--on-c2);
	}
	input[type='range']::-moz-range-thumb {
		width: 0.9rem;
		height: 0.9rem;
		background: var(--on-c2);
		border: 3px solid var(--c2);
		border-radius: 50%;
	}
	input[type='range']::-moz-range-track {
		background: transparent;
	}
	.film input[type='range']::-webkit-slider-thumb {
		background: var(--ink);
		border-color: var(--wash);
		box-shadow: 0 0 0 2px var(--ink);
	}
	.times {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		font-size: 0.92rem;
		font-variant-numeric: tabular-nums;
	}
	.key {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1rem;
	}
	.key > span {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
	}
	.key i {
		width: 4px;
		height: calc(var(--high) * 0.62);
		background: currentColor;
		border-radius: 2px;
	}
	.tools {
		display: flex;
		gap: 0.25rem;
	}
	.tool {
		display: grid;
		place-items: center;
		min-width: 2.75rem;
		height: 2.75rem;
		padding: 0 0.4rem;
		font: 600 0.98rem/1 var(--sans);
		color: inherit;
		background: none;
		border: 0;
		border-radius: 99px;
		cursor: pointer;
	}
	.tool:hover {
		background: color-mix(in oklab, currentColor 14%, transparent);
	}
	.not-online {
		padding: 1.5rem;
		background: var(--wash);
		border-radius: var(--r-3);
	}
	.not-online p {
		margin: 0.2rem 0;
	}
	.transcript-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1.25rem;
	}
	.transcript-head > .label {
		margin: 0;
		font-size: 1.15rem;
		font-weight: 600;
		color: var(--ink);
	}
	.find {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		flex: 1 1 14rem;
	}
	.count {
		white-space: nowrap;
	}
	.moment {
		min-height: 2.75rem;
		font-size: 0.95rem;
	}
	.transcript {
		position: relative;
		max-height: min(38rem, 72vh);
		mask-image: linear-gradient(to bottom, #000 calc(100% - 2.5rem), transparent);
		overflow-y: auto;
		margin: 0;
		padding: 0.25rem 0 2rem;
		list-style: none;
		overscroll-behavior: contain;
		scrollbar-width: thin;
	}
	.transcript li {
		display: grid;
		grid-template-columns: 4.2rem 1fr;
		gap: 0.75rem;
		padding: 0.55rem 0.75rem 0.55rem 0;
		border-radius: var(--r);
		transition:
			background-color 0.25s,
			opacity 0.25s;
	}
	.transcript li.current {
		background: var(--tile-2);
	}
	.transcript li.dim {
		opacity: 0.35;
	}
	.time {
		align-self: start;
		justify-self: end;
		min-height: 1.75rem;
		padding: 0.15rem 0.4rem;
		font: 500 0.88rem/1.4 var(--sans);
		color: var(--ink-3);
		background: none;
		border: 0;
		border-radius: 99px;
		cursor: pointer;
	}
	.current .time {
		color: var(--ink);
	}
	button.time:hover {
		color: var(--ground);
		background: var(--ink);
	}
	.words p {
		margin: 0;
		font-family: var(--read);
		font-size: 1.12rem;
		line-height: 1.55;
	}
	.speaker {
		display: block;
		margin-bottom: 0.1rem;
		font-size: 0.92rem;
		font-weight: 700;
	}
	.gap {
		align-items: center;
	}
	.gap .muted {
		font-size: 0.95rem;
	}
	.no-text {
		margin: 0;
	}
	@media (max-width: 40rem) {
		.controls {
			grid-template-columns: auto minmax(0, 1fr);
		}
		.track {
			grid-column: 1 / -1;
			grid-row: 1;
		}
		.tools {
			justify-self: end;
		}
		.transcript li {
			grid-template-columns: 3.4rem 1fr;
			gap: 0.5rem;
		}
	}
</style>
