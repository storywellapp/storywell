<script lang="ts">
	import type { ListedItem } from '#lib/server/items.ts';
	import { kindLabel } from '#lib/shared/vocab.ts';

	let { items }: { items: ListedItem[] } = $props();
</script>

<ul class="rows">
	{#each items as item (item.id)}
		<li>
			<a href="/i/{item.accession}">
				<span class="number">{item.local_id || item.accession}</span>
				<span class="title">{item.title}</span>
				<span class="meta muted">
					{[kindLabel(item.kind), item.creator, item.date_text].filter(Boolean).join(' · ')}
				</span>
				{#if item.summary}<span class="summary muted">{item.summary}</span>{/if}
			</a>
		</li>
	{/each}
</ul>

<style>
	a {
		display: grid;
		grid-template-columns: 6.5rem minmax(0, 1fr);
		column-gap: 1rem;
		text-decoration: none;
	}
	.number {
		padding-top: 0.32rem;
		white-space: normal;
		overflow-wrap: anywhere;
	}
	.title {
		font-family: var(--serif);
		font-size: 1.25rem;
		line-height: 1.2;
	}
	.meta,
	.summary {
		grid-column: 2;
		font-size: 0.95rem;
	}
	.summary {
		max-width: 68ch;
	}
	a:hover .title {
		text-decoration: underline;
		text-decoration-thickness: 1px;
		text-decoration-color: var(--accent-text);
		text-underline-offset: 0.15em;
	}
	@media (max-width: 34rem) {
		a {
			grid-template-columns: minmax(0, 1fr);
		}
		.meta,
		.summary {
			grid-column: 1;
		}
	}
</style>
