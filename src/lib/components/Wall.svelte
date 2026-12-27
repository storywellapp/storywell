<script lang="ts">
	import type { ListedItem } from '#lib/server/items.ts';
	import { pictureShape } from '#lib/shared/tile.ts';
	import { kindLabel } from '#lib/shared/vocab.ts';
	import ItemThumb from './ItemThumb.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	/** Items by their pictures. The look decides whether they stand in rows, columns or squares. */
	let { items, heading, big = false }: { items: ListedItem[]; heading?: 'h2' | 'h3'; big?: boolean } = $props();
	const shapeOf = (item: ListedItem) => Math.min(2.6, Math.max(0.55, item.shape ?? pictureShape(item.kind, item.title, item.thumb)));
</script>

<ul class={['wall plain', { big }]}>
	{#each items as item, index (item.id)}
		<li style="--s: {shapeOf(item).toFixed(3)}; --i: {Math.min(index, 14)}">
			<a href="/i/{item.accession}" data-item={item.accession}>
				<ItemThumb thumb={item.thumb} title={item.title} kind={item.kind} noted={Boolean(item.noted)} shape={shapeOf(item)} eager={index < 4} />
				<svelte:element this={heading ?? 'span'} lang={t.own(item.title)} class="title">{item.title}</svelte:element>
				<span class="meta">{[item.date_text, item.thumb ? t(kindLabel(item.kind)) : ''].filter(Boolean).join(' · ')}</span>
			</a>
		</li>
	{/each}
</ul>

<style>
	.wall {
		--tall: clamp(9.5rem, 17vw, 15.5rem);
	}
	.big {
		--tall: clamp(11rem, 23vw, 21rem);
	}
	li {
		min-width: 0;
		animation: rise 0.5s var(--ease) both;
		animation-delay: calc(var(--i) * 26ms);
	}
	/* Rows of one height, filled to both edges, like a well hung wall. */
	:global([data-pictures='rows']) .wall {
		display: flex;
		flex-wrap: wrap;
		gap: 1.6rem 1rem;
	}
	:global([data-pictures='rows']) li {
		flex: var(--s) 1 calc(var(--s) * var(--tall));
		max-width: max(calc(var(--s) * var(--tall) * 1.55), 46%);
	}
	:global([data-pictures='rows']) .wall::after {
		content: '';
		flex: 1000 0 0;
	}
	:global([data-pictures='columns']) .wall {
		columns: clamp(9.75rem, 21vw, 19rem) auto;
		column-gap: 1.25rem;
	}
	:global([data-pictures='columns']) li {
		break-inside: avoid;
		padding-bottom: 1.75rem;
	}
	:global([data-pictures='squares']) .wall {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(clamp(9.5rem, 17vw, 14rem), 45%), 1fr));
		gap: 1.6rem 1rem;
	}
	:global([data-pictures='squares']) li :global(.face) {
		aspect-ratio: 1;
	}
	a {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		text-decoration: none;
	}
	a :global(.face) {
		margin-bottom: 0.6rem;
	}
	a :global(.face img) {
		transition: transform 0.7s var(--ease);
	}
	a:hover :global(.face img) {
		transform: scale(1.045);
	}
	a :global(.face rect),
	a :global(.face svg) {
		transition: transform 0.4s var(--ease);
	}
	a:hover :global(.face svg) {
		transform: translateY(-3px) scale(1.03);
	}
	.title {
		margin: 0;
		font: 600 0.98rem/1.28 var(--sans);
		letter-spacing: -0.005em;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.meta {
		margin-top: 0.1rem;
		font-size: 0.88rem;
		color: var(--ink-3);
	}
	a:hover .title {
		text-decoration: underline;
		text-decoration-color: var(--accent-text);
		text-underline-offset: 0.18em;
		text-decoration-thickness: 0.1em;
	}
</style>
