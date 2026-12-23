<script lang="ts">
	import type { PageProps } from './$types';
	import { dock } from '#lib/client/dock.svelte.ts';
	import Icon from '#lib/components/Icon.svelte';
	import ItemThumb from '#lib/components/ItemThumb.svelte';
	import { kindLabel } from '#lib/shared/vocab.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	type Recording = (typeof data.recordings)[number];
	const address = (one: Recording) => `/i/${one.accession}${one.quote?.at ? `?t=${Math.floor(one.quote.at)}` : ''}`;
	const mine = (one: Recording) => dock.playing && dock.now?.href === address(one);

	function press(event: MouseEvent, one: Recording) {
		if (!one.media || one.media.type === 'video') return;
		event.preventDefault();
		if (mine(one)) return dock.pause();
		dock.play(`/file/${one.media.id}/recording`, one.quote?.at ?? 0, { title: one.title, line: one.who || t(kindLabel(one.kind)), href: address(one) });
	}
</script>

<svelte:head><title>{t('Voices')} · {data.site.name}</title></svelte:head>

<div class="page">
	<header>
		<h1>{t('Voices')}</h1>
		<p class="lede">{t('Interviews, music and film. Press play to hear one from the sentence shown.')}</p>
	</header>
	<ul class="plain">
		{#each data.recordings as one, index (one.accession)}
			<li class="come" style="--tone: var(--tile-{(index % 4) + 1})">
				<div class="face-of"><ItemThumb thumb={one.thumb} title={one.title} kind={one.kind} noted={one.noted} shape={1} /></div>
				<div class="words">
					{#if one.quote}<blockquote lang={t.own(one.quote.text)}>“{one.quote.text}”</blockquote>{/if}
					<h2><a lang={t.own(one.title)} href="/i/{one.accession}">{one.title}</a></h2>
					<p class="label">{[t(kindLabel(one.kind)), one.who, one.date_text].filter(Boolean).join(' · ')}</p>
					{#if !one.quote && one.summary}<p lang={t.own(one.summary)}>{one.summary}</p>{/if}
				</div>
				{#if one.media}
					<a class="play" href={address(one)} onclick={(event) => press(event, one)} aria-label={mine(one) ? t('Pause {title}', { title: one.title }) : t('Play {title}', { title: one.title })}><Icon name={mine(one) ? 'pause' : 'play'} size={24} /></a>
				{/if}
			</li>
		{:else}
			<li class="none muted">{t('There are no recordings here yet.')}</li>
		{/each}
	</ul>
</div>

<style>
	header {
		padding-block: clamp(1.75rem, 4vw, 3.25rem) clamp(1.25rem, 2.6vw, 2rem);
	}
	.lede {
		margin-top: 0.75rem;
	}
	ul {
		display: grid;
		gap: 1.1rem;
	}
	li {
		display: grid;
		grid-template-columns: clamp(6rem, 15vw, 12rem) minmax(0, 1fr) auto;
		gap: clamp(1rem, 3vw, 2.5rem);
		align-items: center;
		padding: clamp(1rem, 2.4vw, 1.75rem);
		background: var(--tone);
		border-radius: var(--r-3);
	}
	.none {
		display: block;
		background: none;
		padding: 0;
	}
	blockquote {
		margin: 0 0 1rem;
		max-width: 34ch;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-stretch: var(--title-width);
		font-size: calc(clamp(1.3rem, 2.5vw, 2.1rem) * var(--title-size));
		letter-spacing: calc(var(--title-track) * 0.8);
		line-height: calc(var(--title-lead) + 0.1);
		text-wrap: balance;
	}
	h2 {
		font: 600 1.1rem/1.3 var(--sans);
		letter-spacing: 0;
	}
	.words p {
		margin: 0.15rem 0 0;
		color: var(--ink-2);
	}
	.play {
		display: grid;
		place-items: center;
		width: 4rem;
		height: 4rem;
		color: var(--ground);
		background: var(--ink);
		border-radius: 50%;
		transition:
			transform 0.3s var(--spring),
			background 0.2s;
	}
	.play:hover {
		color: var(--on-accent);
		background: var(--accent);
		transform: scale(1.08);
	}
	@media (max-width: 40rem) {
		li {
			grid-template-columns: 5.5rem minmax(0, 1fr);
			align-items: start;
		}
		.words {
			grid-column: 1 / -1;
			grid-row: 2;
		}
		.play {
			justify-self: end;
			width: 3.5rem;
			height: 3.5rem;
		}
	}
</style>
