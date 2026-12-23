<script lang="ts">
	import type { StopVoice } from '#lib/server/tours.ts';
	import { formatTime } from '#lib/shared/transcript.ts';
	import { lineAt } from '#lib/shared/walk.ts';
	import type { Sound } from './sound.svelte.ts';

	let { voice, sound }: { voice: StopVoice; sound: Sound } = $props();

	const end = $derived(voice.end ?? sound.length);
	const line = $derived(voice.lines[lineAt(voice.lines, sound.seconds)]);
	const begun = $derived(sound.playing || sound.done || sound.seconds > voice.start + 0.2);
	const clock = (seconds: number) => formatTime(Math.max(0, seconds) * 1000);
	const label = $derived(sound.playing ? 'Pause' : sound.done ? 'Play it again' : begun ? 'Go on' : 'Play');
</script>

<section class="player" aria-label="The recording at this stop">
	{#if voice.note}<p class="note"><strong>Before you listen:</strong> {voice.note}</p>{/if}
	<div class="deck">
		<button type="button" class="play" onclick={sound.toggle} aria-label="{label}: {voice.title}">
			<svg viewBox="0 0 24 24" aria-hidden="true">{#if sound.playing}<path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" />{:else}<path d="M8 5v14l11.5-7z" />{/if}</svg>
		</button>
		<!-- The words appear here as they are said. A screen reader has the voice itself, and the transcript below. -->
		<div class="now" aria-hidden="true">
			{#if begun && line && !sound.done}
				{#if line.speaker}<span class="label">{line.speaker}</span>{/if}
				<span class="line">{line.text}</span>
			{:else}
				<span class="label">{sound.done ? 'That was' : 'Listen'}{end !== null ? ` · ${clock(end - voice.start)}` : ''}</span>
				<span class="line">{voice.title}</span>
			{/if}
		</div>
	</div>
	{#if end !== null}
		<div class="bar">
			<span class="number" aria-hidden="true">{clock(sound.seconds - voice.start)}</span>
			<input type="range" min={voice.start} max={end} step="0.1" value={sound.seconds} oninput={(event) => sound.seek(Number(event.currentTarget.value))} aria-label="Place in the recording" aria-valuetext="{clock(sound.seconds - voice.start)} of {clock(end - voice.start)}" />
			<span class="number" aria-hidden="true">{clock(end - voice.start)}</span>
		</div>
	{/if}
	{#if sound.trouble}<p class="note" role="alert">This recording could not be played. The words are below.</p>{/if}
	{#if voice.lines.length}
		<details open={sound.trouble || undefined}>
			<summary>Read the words</summary>
			<div class="words">
				{#each voice.lines as one (one.at)}
					<p class:said={begun && one === line}>{#if one.speaker}<span class="label">{one.speaker}</span>{/if}{one.text}</p>
				{/each}
			</div>
		</details>
	{/if}
	<p class="from muted small">From <a href="/i/{voice.accession}{voice.start ? `?t=${voice.start}` : ''}">the whole recording</a>, {voice.accession}</p>
</section>

<style>
	.player {
		margin: 1.5rem 0 2rem;
		padding: 1.1rem 1.2rem 0.9rem;
		background: var(--raised);
		border: 1px solid var(--rule);
		border-radius: var(--r-2);
	}
	.deck {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 1.1rem;
		align-items: center;
		min-height: 7.5rem;
	}
	.play {
		display: grid;
		place-items: center;
		width: 4.6rem;
		height: 4.6rem;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: var(--accent-text);
		color: var(--on-accent);
		cursor: pointer;
	}
	.play:hover {
		background: var(--ink);
		color: var(--ground);
	}
	.play svg {
		width: 2.3rem;
		fill: currentColor;
	}
	.now {
		display: grid;
		gap: 0.25rem;
	}
	.line {
		font-family: var(--serif);
		font-size: clamp(1.15rem, 4.4vw, 1.4rem);
		line-height: 1.35;
	}
	.bar {
		display: grid;
		grid-template-columns: auto 1fr auto;
		gap: 0.7rem;
		align-items: center;
		font-size: 0.8rem;
	}
	input {
		width: 100%;
		min-height: 2rem;
		accent-color: var(--accent-text);
	}
	details {
		margin-top: 0.4rem;
	}
	summary {
		padding: 0.5rem 0;
		cursor: pointer;
		color: var(--accent-text);
	}
	.words p {
		margin: 0 0 0.8rem;
		padding-left: 0.8rem;
		border-left: 2px solid transparent;
		font-family: var(--serif);
		font-size: 1.1rem;
		line-height: 1.55;
	}
	.words .said {
		border-color: var(--accent-text);
	}
	.words .label {
		display: block;
	}
	.note {
		margin: 0 0 0.8rem;
	}
	.from {
		margin: 0.3rem 0 0;
	}
</style>
