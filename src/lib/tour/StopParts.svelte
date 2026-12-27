<script lang="ts">
	/** Everything at a stop but the voice, in the order somebody standing there needs it. */
	import type { Snippet } from 'svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import type { TourStop } from '#lib/server/tours.ts';
	import { renderMarkdown } from '#lib/shared/markdown.ts';
	import { formatTime } from '#lib/shared/transcript.ts';
	import { kindLabel } from '#lib/shared/vocab.ts';
	import { thumbUrl } from './files.ts';
	import LookAround from './LookAround.svelte';
	import Shown from './Shown.svelte';
	import ThenNow from './ThenNow.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { stop, src = (url) => url, wide = false, children }: { stop: TourStop; src?: (url: string) => string; /** Laid out for a large window: the words on one side and the pictures large on the other. */ wide?: boolean; /** Goes under the words. */ children?: Snippet } = $props();
	const item = $derived(stop.item && stop.item.accession !== stop.voice?.accession ? stop.item : null);
</script>

{#snippet seen()}
	{#if stop.pair}<ThenNow then={stop.pair.then} now={stop.pair.now} {src} />{/if}
{/snippet}
{#snippet told()}
	{#if stop.body}<div class="text"><Markdown words={stop.body} blocks={renderMarkdown(stop.body)} /></div>{/if}
	{@render children?.()}
{/snippet}
{#snippet more()}
	{#if stop.around}<LookAround picture={stop.around} {src} />{/if}
	{#each stop.pictures as picture (picture.accession)}<Shown {picture} {src} />{/each}
{/snippet}
{#snippet kept()}
	{#if item}
		<a class="item" href="/i/{item.accession}{stop.at !== null ? `?t=${stop.at}` : ''}">
			<span class="thumb">
				{#if item.thumb}<img src={src(thumbUrl(item.thumb))} alt="" decoding="async" />
				{:else}<span class="tile" aria-hidden="true">{#if stop.at !== null}<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z" /></svg>{:else}<span class="label">{t(kindLabel(item.kind))}</span>{/if}</span>{/if}
			</span>
			<span class="words">
				<span class="label">{stop.at !== null ? t('Listen') : t('From the archive')} · {item.accession}</span>
				<span lang={t.own(item.title)} class="item-title">{item.title}</span>
				{#if stop.at !== null}<span class="listen">{t('▶ Play from {time}', { time: formatTime(stop.at * 1000) })}</span>{/if}
			</span>
		</a>
	{/if}

	{#if stop.sources.length}
		<details class="sources">
			<summary>{t('Where this comes from')}</summary>
			<ul>{#each stop.sources as line, i (i)}<li><Markdown blocks={renderMarkdown(line)} /></li>{/each}</ul>
		</details>
	{/if}
{/snippet}

{#if wide}
	<div class={['two', { one: !stop.pair && !stop.around && !stop.pictures.length }]}>
		<div class="words-side">{@render told()}{@render kept()}</div>
		<div>{@render seen()}{@render more()}</div>
	</div>
{:else}
	{@render seen()}{@render told()}{@render more()}{@render kept()}
{/if}

<style>
	.two {
		display: grid;
		gap: 2rem;
	}
	@media (min-width: 62rem) {
		.two:not(.one) {
			grid-template-columns: minmax(0, 25rem) minmax(0, 1fr);
			gap: clamp(2.5rem, 5vw, 5rem);
			align-items: start;
		}
		.words-side {
			position: sticky;
			top: 6.5rem;
		}
	}
	.one {
		max-width: 42rem;
	}
	.text {
		margin-bottom: 1.75rem;
	}
	.text :global(p) {
		font-family: var(--read);
		font-size: 1.22rem;
		line-height: 1.68;
	}
	.item {
		display: grid;
		grid-template-columns: 4.5rem 1fr;
		gap: 1.1rem;
		align-items: center;
		margin: 0 0 1.75rem;
		padding: 1rem;
		border: 1px solid var(--rule);
		border-radius: var(--r);
		background: var(--raised);
		color: inherit;
		text-decoration: none;
	}
	.item:hover {
		border-color: var(--accent-text);
	}
	.thumb img {
		display: block;
		width: 100%;
		border: 1px solid var(--rule);
	}
	.tile {
		display: grid;
		place-items: center;
		aspect-ratio: 1;
		border-radius: 50%;
		background: color-mix(in srgb, var(--accent-text) 10%, transparent);
		color: var(--accent-text);
		text-align: center;
	}
	.tile svg {
		width: 40%;
		fill: currentColor;
	}
	.words {
		display: grid;
		gap: 0.25rem;
	}
	.item-title {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.2rem;
		line-height: 1.25;
	}
	.listen {
		color: var(--accent-text);
		font-weight: 500;
	}
	.sources {
		margin: 0 0 1.75rem;
	}
	.sources summary {
		padding: 0.4rem 0;
		cursor: pointer;
		color: var(--accent-text);
	}
	.sources ul {
		margin: 0.4rem 0 0;
		padding-left: 1.1rem;
	}
	.sources :global(p) {
		margin: 0 0 0.4rem;
		font-size: 0.95rem;
	}
</style>
