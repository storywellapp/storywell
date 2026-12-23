<script lang="ts">
	import type { ListedItem } from '#lib/server/items.ts';
	import { kindLabel } from '#lib/shared/vocab.ts';
	import ItemThumb from './ItemThumb.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { items }: { items: ListedItem[] } = $props();
</script>

<ul class="plain list">
	{#each items as item (item.id)}
		<li>
			<a href="/i/{item.accession}" data-item={item.accession}>
				<span class="small"><ItemThumb thumb={item.thumb} title={item.title} kind={item.kind} noted={Boolean(item.noted)} shape={1} /></span>
				<span class="words">
					<span lang={t.own(item.title)} class="title">{item.title}</span>
					{#if item.summary}<span lang={t.own(item.summary)} class="muted summary">{item.summary}</span>{/if}
				</span>
				<span class="facts"><span>{item.date_text}</span><span>{t(kindLabel(item.kind))}</span></span>
				<span class="number">{item.local_id || item.accession}</span>
			</a>
		</li>
	{/each}
</ul>

<style>
	li {
		border-bottom: 1px solid var(--rule);
	}
	a {
		display: grid;
		grid-template-columns: 5.25rem minmax(0, 1fr) 12rem 7rem;
		gap: 1.25rem;
		align-items: center;
		padding: 0.75rem 0.5rem;
		text-decoration: none;
		transition: background 0.16s;
	}
	a:hover {
		background: var(--wash);
	}
	.small :global(.kind) {
		display: none;
	}
	.words {
		display: grid;
		gap: 0.15rem;
	}
	.title {
		font-weight: 600;
		font-size: 1.1rem;
		line-height: 1.3;
	}
	.summary {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		max-width: 68ch;
		font-size: 0.97rem;
	}
	.facts {
		display: grid;
		font-size: 0.95rem;
		color: var(--ink-2);
	}
	.number {
		white-space: normal;
		overflow-wrap: anywhere;
		text-align: right;
	}
	@media (max-width: 56rem) {
		a {
			grid-template-columns: 4.75rem minmax(0, 1fr);
			gap: 0.2rem 1rem;
		}
		.small {
			grid-row: 1 / 3;
		}
		.facts {
			grid-column: 2;
			display: flex;
			flex-wrap: wrap;
			gap: 0 0.75rem;
		}
		.number {
			display: none;
		}
	}
</style>
