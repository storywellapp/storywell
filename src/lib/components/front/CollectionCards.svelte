<script lang="ts">
	import ItemThumb from '../ItemThumb.svelte';
	import type { ListedItem } from '#lib/server/items.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { cards, heading = 'h3' }: { cards: { slug: string; title: string; summary: string; count: number; items: ListedItem[] }[]; heading?: 'h2' | 'h3' } = $props();
</script>

<ul class="plain cards">
	{#each cards as card, index (card.slug)}
		<li class="come">
			<a href="/c/{card.slug}">
				<span class={['fan', { few: card.items.length < 3 }]} style="--tone: var(--tile-{(index % 4) + 1})">
					{#each card.items.slice(0, card.items.length < 3 ? 1 : 3) as item (item.id)}<ItemThumb thumb={item.thumb} title={item.title} kind={item.kind} shape={1} />{/each}
				</span>
				<svelte:element this={heading} lang={t.own(card.title)} class="title">{card.title}</svelte:element>
				{#if card.summary}<span lang={t.own(card.summary)} class="muted">{card.summary}</span>{/if}
				<span class="label">{t.n(card.count, '{n} item', '{n} items')}</span>
			</a>
		</li>
	{/each}
</ul>

<style>
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
		gap: 2.25rem 1.5rem;
	}
	a {
		display: grid;
		gap: 0.35rem;
		text-decoration: none;
	}
	.fan {
		display: grid;
		grid-template: repeat(2, minmax(0, 1fr)) / 2fr 1fr;
		gap: 4px;
		aspect-ratio: 16 / 10;
		margin-bottom: 0.7rem;
		overflow: hidden;
		background: var(--tone);
		border-radius: var(--r-2);
	}
	.fan :global(.face) {
		height: 100%;
		aspect-ratio: auto;
		border-radius: 0;
	}
	.fan :global(.face:first-child) {
		grid-row: 1 / 3;
	}
	.few {
		grid-template: minmax(0, 1fr) / minmax(0, 1fr);
	}
	.few :global(.face:first-child) {
		grid-row: 1;
	}
	.fan :global(img) {
		transition: transform 0.8s var(--ease);
	}
	a:hover :global(img) {
		transform: scale(1.05);
	}
	.title {
		font-size: calc(clamp(1.35rem, 2vw, 1.7rem) * var(--title-size));
	}
	a:hover .title {
		text-decoration: underline;
		text-decoration-color: var(--accent-text);
		text-decoration-thickness: 0.07em;
		text-underline-offset: 0.14em;
	}
	.muted {
		max-width: 46ch;
	}
</style>
