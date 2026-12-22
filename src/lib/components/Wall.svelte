<script lang="ts">
	import type { ListedItem } from '#lib/server/items.ts';
	import ItemThumb from './ItemThumb.svelte';

	let { items }: { items: ListedItem[] } = $props();
</script>

<ul class="wall plain">
	{#each items as item, index (item.id)}
		<li style="--i: {Math.min(index, 24)}">
			<a href="/i/{item.accession}">
				<ItemThumb thumb={item.thumb} title={item.title} kind={item.kind} date={item.date_text} noted={Boolean(item.noted)} shape={item.shape} />
				<span class="number">{item.local_id || item.accession}</span>
				<span class="title">{item.title}</span>
			</a>
		</li>
	{/each}
</ul>

<style>
	/* Objects hang from a shared baseline, as they would on a gallery wall. */
	.wall {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(10.5rem, 38vw), 1fr));
		gap: 2.5rem 1.75rem;
		align-items: end;
	}
	li {
		animation: rise 0.5s var(--ease) both;
		animation-delay: calc(var(--i) * 22ms);
	}
	a {
		display: grid;
		/* A long catalog number wraps instead of pushing its picture over the next one. */
		grid-template-columns: minmax(0, 1fr);
		gap: 0.2rem;
		text-decoration: none;
	}
	a :global(img),
	a :global(.slip) {
		margin-bottom: 0.5rem;
		transition: transform 0.35s var(--ease);
	}
	a:hover :global(img),
	a:hover :global(.slip) {
		transform: translateY(-3px);
	}
	.number {
		white-space: normal;
		overflow-wrap: anywhere;
	}
	.title {
		font-family: var(--serif);
		font-size: 1rem;
		line-height: 1.22;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	a:hover .title {
		text-decoration: underline;
		text-decoration-color: var(--accent-text);
		text-underline-offset: 0.15em;
		text-decoration-thickness: 1px;
	}
</style>
