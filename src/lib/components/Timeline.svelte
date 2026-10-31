<script lang="ts">
	import type { ListedItem } from '#lib/server/items.ts';
	import { decade } from '#lib/shared/dates.ts';

	let { items }: { items: ListedItem[] } = $props();

	const groups = $derived.by(() => {
		const map = new Map<string, ListedItem[]>();
		for (const item of items) {
			const key = decade(item.date_sort) ?? 'Undated';
			map.set(key, [...(map.get(key) ?? []), item]);
		}
		return [...map.entries()];
	});
</script>

{#each groups as [label, group] (label)}
	<section class="ledger">
		<div class="margin"><h2 class="h3">{label}</h2></div>
		<ul class="body plain">
			{#each group as item (item.id)}
				<li>
					<span class="number when">{item.date_text || 'Undated'}</span>
					<a href="/i/{item.accession}">{item.title}</a>
				</li>
			{/each}
		</ul>
	</section>
{/each}

<style>
	li {
		display: grid;
		grid-template-columns: 8.5rem minmax(0, 1fr);
		gap: 0 1rem;
		padding: 0.3rem 0;
	}
	li a {
		font-family: var(--serif);
		font-size: 1.15rem;
		line-height: 1.25;
		text-decoration: none;
	}
	li a:hover {
		text-decoration: underline;
		text-decoration-thickness: 1px;
		text-decoration-color: var(--accent-text);
	}
	.when {
		padding-top: 0.22rem;
		white-space: normal;
	}
	@media (max-width: 34rem) {
		li {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
