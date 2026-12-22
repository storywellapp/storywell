<script lang="ts">
	import { onMount } from 'svelte';
	import { formatTime, type Line } from '#lib/shared/transcript.ts';

	interface Recording {
		src: string | null;
		mime: string;
		video: boolean;
		captions?: string | null;
		transcript: Line[];
	}

	let { recording, startAt = 0, title }: { recording: Recording; startAt?: number; title: string } = $props();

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
		if (media.paused) media.play().catch(() => {});
		else media.pause();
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
			prompt('Copy this link', url.href);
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

	onMount(() => {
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
				{#if recording.captions}<track kind="captions" src={recording.captions} srclang="en" label="Transcript" default />{/if}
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
				{#if recording.captions}<track kind="captions" src={recording.captions} srclang="en" label="Transcript" default />{/if}
			</audio>
		{/if}

		<div class="player" class:playing>
			<button class="play" onclick={toggle} aria-label={playing ? 'Pause' : `Play ${title}`}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					{#if playing}<path d="M8 5h3v14H8zM13 5h3v14h-3z" />{:else}<path d="M8 5.5v13l11-6.5z" />{/if}
				</svg>
			</button>
			<div class="track">
				<div class="bar">
					<div class="fill" style:width="{duration ? (time / duration) * 100 : 0}%"></div>
					{#each gaps as gap (gap.start_ms)}
						<span
							class="gap-mark"
							title="Kept private"
							style:left="{(gap.start_ms / longest) * 100}%"
							style:width="{Math.max(0.6, ((gap.end_ms - gap.start_ms) / longest) * 100)}%"
						></span>
					{/each}
					<input
						type="range"
						min="0"
						max={duration || 1}
						step="0.1"
						value={time}
						aria-label="Position in the recording"
						aria-valuetext="{formatTime(time * 1000, withHours)} of {formatTime(duration * 1000, withHours)}"
						oninput={(event) => seek(Number(event.currentTarget.value) * 1000, false)}
					/>
				</div>
				<div class="times number">
					<span>{formatTime(time * 1000, withHours)}</span>
					<span>{duration ? formatTime(duration * 1000, withHours) : '–:––'}</span>
				</div>
			</div>
			<div class="tools">
				<button class="tool" onclick={() => seek(Math.max(0, time - 10) * 1000, playing)} aria-label="Back ten seconds">
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z" /></svg>
				</button>
				<button class="tool rate number" onclick={cycleRate} aria-label="Playback speed, {rate} times">{rate}×</button>
			</div>
		</div>
	{:else}
		<div class="not-online">
			<p>The recording is not online yet.</p>
			<p class="muted">Some of it is private, and the stewards have not yet made a copy without those parts. The open lines of the transcript are below.</p>
		</div>
	{/if}

	{#if lines.length}
		<div class="transcript-head">
			<p class="label">Transcript</p>
			<div class="find">
				<input type="search" bind:value={query} placeholder="Find in the transcript" aria-label="Find in the transcript" />
				{#if needle}<span class="label count" aria-live="polite">{matches} {matches === 1 ? 'line' : 'lines'}</span>{/if}
			</div>
			{#if recording.src}
				<button class="link-btn moment" onclick={copyMoment}>{copied ? 'Link copied' : 'Copy a link to this moment'}</button>
			{/if}
		</div>
		<ol class="transcript" bind:this={list} onscroll={() => (lastScroll = Date.now())} onwheel={() => (lastScroll = Date.now())}>
			{#each lines as line, index (index)}
				{#if line.kind === 'gap'}
					<li class="gap">
						<span class="time number">{formatTime(line.start_ms, withHours)}</span>
						<span class="muted">A part kept private, until {formatTime(line.end_ms, withHours)}</span>
					</li>
				{:else}
					{@const previous = lines[index - 1]}
					{@const showSpeaker = line.speaker && !(previous?.kind === 'line' && previous.speaker === line.speaker)}
					<li class:current={index === current} class:dim={needle && !line.body.toLowerCase().includes(needle)} aria-current={index === current ? 'true' : undefined}>
						{#if recording.src}
							<button class="time number" onclick={() => seek(line.start_ms)} aria-label="Play from {formatTime(line.start_ms, withHours)}">{formatTime(line.start_ms, withHours)}</button>
						{:else}
							<span class="time number">{formatTime(line.start_ms, withHours)}</span>
						{/if}
						<div class="words">
							{#if showSpeaker}<span class="speaker">{line.speaker}</span>{/if}
							<p>{#each pieces(line.body) as piece, n (n)}{#if piece.hit}<mark>{piece.text}</mark>{:else}{piece.text}{/if}{/each}</p>
						</div>
					</li>
				{/if}
			{/each}
		</ol>
	{:else if recording.src}
		<p class="muted no-text">There is no transcript yet.</p>
	{/if}
</div>

<style>
	.interview {
		display: grid;
		gap: 1.25rem;
	}
	video {
		width: 100%;
		max-height: 70vh;
		background: #000;
		border-radius: 3px;
		cursor: pointer;
	}
	.player {
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: center;
		gap: 1rem;
		padding: 1rem 1.15rem;
		background: var(--raised);
		border: 1px solid var(--rule);
		border-radius: 6px;
	}
	.play {
		display: grid;
		place-items: center;
		width: 3.1rem;
		height: 3.1rem;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: var(--accent-text);
		color: var(--on-accent);
		cursor: pointer;
		transition: transform 0.2s var(--ease);
	}
	.play:hover {
		transform: scale(1.05);
	}
	.play svg {
		width: 1.35rem;
		fill: currentColor;
	}
	.track {
		min-width: 0;
	}
	.bar {
		position: relative;
		height: 1.4rem;
		display: flex;
		align-items: center;
	}
	.bar::before {
		content: '';
		position: absolute;
		inset: 50% 0 auto;
		height: 4px;
		margin-top: -2px;
		background: var(--wash);
		border-radius: 2px;
	}
	.fill {
		position: absolute;
		left: 0;
		top: 50%;
		height: 4px;
		margin-top: -2px;
		background: var(--accent-text);
		border-radius: 2px;
		pointer-events: none;
	}
	.gap-mark {
		position: absolute;
		top: 50%;
		height: 10px;
		margin-top: -5px;
		background: repeating-linear-gradient(135deg, var(--ink-3) 0 1.5px, transparent 1.5px 4px);
		opacity: 0.55;
		border-radius: 1px;
		pointer-events: none;
	}
	input[type='range'] {
		position: relative;
		width: 100%;
		margin: 0;
		background: transparent;
		appearance: none;
		-webkit-appearance: none;
		height: 1.4rem;
		cursor: pointer;
	}
	input[type='range']::-webkit-slider-runnable-track {
		background: transparent;
		height: 1.4rem;
	}
	input[type='range']::-webkit-slider-thumb {
		-webkit-appearance: none;
		width: 14px;
		height: 14px;
		margin-top: calc(0.7rem - 7px);
		border-radius: 50%;
		background: var(--accent-text);
		border: 2px solid var(--raised);
		box-shadow: 0 0 0 1px var(--accent-text);
	}
	input[type='range']::-moz-range-thumb {
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: var(--accent-text);
		border: 2px solid var(--raised);
	}
	input[type='range']::-moz-range-track {
		background: transparent;
	}
	.times {
		display: flex;
		justify-content: space-between;
		margin-top: 0.15rem;
		font-size: 0.78rem;
		color: var(--ink-3);
	}
	.tools {
		display: flex;
		gap: 0.25rem;
	}
	.tool {
		display: grid;
		place-items: center;
		min-width: 2.4rem;
		height: 2.4rem;
		padding: 0 0.4rem;
		border: 1px solid transparent;
		border-radius: 4px;
		background: none;
		color: var(--ink-2);
		cursor: pointer;
	}
	.tool:hover {
		border-color: var(--rule);
		color: var(--ink);
	}
	.tool svg {
		width: 1.2rem;
		fill: currentColor;
	}
	.rate {
		font-size: 0.85rem;
	}
	.not-online {
		padding: 1.5rem;
		border: 1px dashed var(--rule-2);
		border-radius: 6px;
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
	.transcript-head .label {
		margin: 0;
	}
	.find {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		flex: 1 1 14rem;
	}
	.find input {
		min-height: 2.2rem;
		padding-block: 0.25rem;
		font-size: 0.92rem;
	}
	.count {
		white-space: nowrap;
	}
	.moment {
		font-size: 0.88rem;
	}
	.transcript {
		position: relative;
		max-height: min(34rem, 70vh);
		mask-image: linear-gradient(to bottom, #000 calc(100% - 2.5rem), transparent);
		overflow-y: auto;
		margin: 0;
		padding: 0.25rem 0;
		list-style: none;
		border-top: 1px solid var(--rule);
		border-bottom: 1px solid var(--rule);
		overscroll-behavior: contain;
	}
	.transcript li {
		display: grid;
		grid-template-columns: 4.2rem 1fr;
		gap: 0.75rem;
		padding: 0.55rem 0.5rem 0.55rem 0;
		border-left: 2px solid transparent;
		transition: background-color 0.25s, border-color 0.25s, opacity 0.25s;
	}
	.transcript li.current {
		background: color-mix(in srgb, var(--accent-text) 6%, transparent);
		border-left-color: var(--accent-text);
	}
	.transcript li.dim {
		opacity: 0.35;
	}
	.time {
		align-self: start;
		justify-self: end;
		padding: 0.15rem 0.3rem;
		border: 0;
		background: none;
		font-size: 0.78rem;
		color: var(--ink-3);
		cursor: pointer;
		border-radius: 3px;
	}
	button.time:hover {
		color: var(--accent-text);
		background: var(--wash);
	}
	.current .time {
		color: var(--accent-text);
	}
	.words p {
		margin: 0;
		font-family: var(--serif);
		font-size: 1.08rem;
		line-height: 1.55;
	}
	.speaker {
		display: block;
		margin-bottom: 0.1rem;
		font-size: 0.78rem;
		font-weight: 600;
		letter-spacing: 0.02em;
		color: var(--ink-2);
	}
	.gap {
		align-items: center;
	}
	.gap .muted {
		font-size: 0.88rem;
		font-style: italic;
	}
	mark {
		background: color-mix(in srgb, var(--accent-text) 22%, transparent);
		color: inherit;
		border-radius: 2px;
	}
	.no-text {
		margin: 0;
	}
	@media (max-width: 34rem) {
		.player {
			gap: 0.65rem;
			padding: 0.8rem 0.75rem;
		}
		.play {
			width: 2.75rem;
			height: 2.75rem;
		}
		.tools {
			gap: 0;
		}
		.tool {
			min-width: 2.2rem;
			padding: 0 0.2rem;
		}
		.transcript li {
			grid-template-columns: 3.4rem 1fr;
			gap: 0.5rem;
		}
	}
</style>
