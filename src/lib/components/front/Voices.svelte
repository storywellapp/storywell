<script lang="ts">
	import { dock } from '#lib/client/dock.svelte.ts';
	import type { Voice } from '#lib/server/front.ts';
	import { formatTime } from '#lib/shared/transcript.ts';
	import Icon from '../Icon.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	/** A sentence from an interview, large. Pressing play plays that sentence, and the recording goes on from there if asked. */
	let { voices }: { voices: Voice[] } = $props();
	let at = $state(0);
	const voice = $derived(voices[at]);
	const mine = $derived(dock.now?.href === `/i/${voice.accession}?t=${Math.floor(voice.at)}` && dock.playing);

	function press(event: MouseEvent) {
		if (voice.media.type === 'video') return;
		event.preventDefault();
		if (mine) return dock.pause();
		dock.play(`/file/${voice.media.id}/recording`, voice.at, { title: voice.title, line: voice.speaker, href: `/i/${voice.accession}?t=${Math.floor(voice.at)}`, end: voice.end + 0.35 });
	}
</script>

<section class="voices" aria-label={t('Voices')}>
	<div class={['page in', { pictured: voice.picture }]}>
		{#if voice.picture}<img src="/file/{voice.picture.id}/cover?size=web" alt={voice.picture.alt} loading="lazy" decoding="async" />{/if}
		<figure>
			{#key at}<blockquote lang={t.own(voice.text)} class={{ long: voice.text.length > 150 }}>“{voice.text}”</blockquote>{/key}
			<figcaption>
				<a class="play" href="/i/{voice.accession}?t={Math.floor(voice.at)}" onclick={press} aria-label={mine ? t('Pause') : t('Play {title}', { title: voice.speaker || voice.title })}><Icon name={mine ? 'pause' : 'play'} size={26} /></a>
				<span><strong>{voice.speaker}</strong><br /><a href="/i/{voice.accession}?t={Math.floor(voice.at)}">{t('{title}, at {time}', { title: voice.title, time: formatTime(voice.at * 1000) })}</a></span>
				{#if voices.length > 1}<button class="next" type="button" onclick={() => (at = (at + 1) % voices.length)}>{t('Another voice')} <Icon name="right" size={18} /></button>{/if}
			</figcaption>
		</figure>
	</div>
</section>

<style>
	.voices {
		color: var(--on-c2);
		background: var(--c2);
	}
	.in {
		display: grid;
		gap: clamp(1.5rem, 5vw, 4.5rem);
		align-items: center;
		padding-block: clamp(3rem, 8vw, 6.5rem);
	}
	.pictured {
		grid-template-columns: minmax(0, 20rem) minmax(0, 1fr);
	}
	img {
		width: 100%;
		aspect-ratio: 4 / 5;
		object-fit: cover;
		border-radius: var(--r-3);
	}
	figure {
		margin: 0;
	}
	blockquote {
		margin: 0;
		max-width: 26ch;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-stretch: var(--title-width);
		font-size: calc(clamp(1.9rem, 4.6vw, 3.9rem) * var(--title-size));
		letter-spacing: var(--title-track);
		line-height: calc(var(--title-lead) + 0.05);
		text-wrap: balance;
		hanging-punctuation: first last;
		animation: rise 0.5s var(--ease) both;
	}
	.long {
		max-width: 34ch;
		font-size: calc(clamp(1.55rem, 3.2vw, 2.7rem) * var(--title-size));
	}
	figcaption {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.9rem 1.1rem;
		margin-top: clamp(1.5rem, 3vw, 2.5rem);
		line-height: 1.35;
	}
	figcaption a {
		text-decoration-color: currentColor;
	}
	.play {
		display: grid;
		place-items: center;
		width: 4.25rem;
		height: 4.25rem;
		color: var(--c2);
		background: var(--on-c2);
		border-radius: 50%;
		transition: transform 0.3s var(--spring);
	}
	.play:hover {
		transform: scale(1.08);
	}
	.next {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		min-height: 2.75rem;
		margin-left: auto;
		padding: 0 1.1rem;
		font: 600 1rem/1 var(--sans);
		color: inherit;
		background: none;
		border: 1.5px solid currentColor;
		border-radius: var(--r);
		cursor: pointer;
	}
	.voices :focus-visible {
		outline-color: var(--on-c2);
	}
	@media (max-width: 48rem) {
		.pictured {
			grid-template-columns: minmax(0, 1fr);
		}
		img {
			max-width: 13rem;
		}
	}
</style>
