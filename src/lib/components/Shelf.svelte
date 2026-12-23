<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon, { type IconName } from './Icon.svelte';

	/** What stewards have made of one kind, as cards, with a place to start another. */
	export interface Made {
		id: string;
		href: string;
		title: string;
		line?: string;
		/** The id of a file with a small picture. */
		thumb?: string | null;
		status: string;
		/** Said beside the status. */
		facts?: string[];
	}

	let { items, icon, empty = '', start }: { items: Made[]; icon: IconName; empty?: string; /** The form that begins a new one. */ start: Snippet } = $props();

	const STATUS: Record<string, string> = { draft: 'Draft', review: 'Waiting for review', published: 'Published' };
</script>

<div class="shelf">
	<div class="card new">
		<span class="plus"><Icon name="plus" size={24} /></span>
		{@render start()}
		{#if empty && !items.length}<p class="muted">{empty}</p>{/if}
	</div>
	{#each items as item, at (item.id)}
		<a class="card" href={item.href} style:--at={Math.min(at, 8)}>
			<span class="picture tone-{(at % 4) + 1}">{#if item.thumb}<img src="/file/{item.thumb}/thumb" alt="" loading="lazy" />{:else}<Icon name={icon} size={34} />{/if}</span>
			<span class="words">
				<span class="title">{item.title}</span>
				{#if item.line}<span class="line">{item.line}</span>{/if}
				<span class="foot"><span class="tag {item.status}">{STATUS[item.status] ?? item.status}</span>{#each item.facts ?? [] as fact}<span>{fact}</span>{/each}</span>
			</span>
		</a>
	{/each}
</div>

<style>
	.shelf {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr));
		gap: 1.1rem;
		margin-block: 1.5rem 2.5rem;
	}
	.card {
		display: flex;
		flex-direction: column;
		overflow: hidden;
		color: inherit;
		background: var(--raised);
		border: 1px solid var(--rule);
		border-radius: var(--r-3);
		text-decoration: none;
		transition:
			transform 0.3s var(--ease),
			box-shadow 0.3s var(--ease);
	}
	a.card:hover {
		transform: translateY(-3px);
		box-shadow: var(--lift);
	}
	@media (prefers-reduced-motion: no-preference) {
		a.card {
			animation: rise 0.45s calc(var(--at) * 45ms) var(--ease) backwards;
		}
		.picture img {
			transition: transform 0.6s var(--ease);
		}
		a.card:hover img {
			transform: scale(1.04);
		}
	}
	.picture {
		display: grid;
		place-items: center;
		aspect-ratio: 16 / 10;
		overflow: hidden;
		background: var(--tone);
	}
	.tone-1 {
		--tone: var(--tile-1);
	}
	.tone-2 {
		--tone: var(--tile-2);
	}
	.tone-3 {
		--tone: var(--tile-3);
	}
	.tone-4 {
		--tone: var(--tile-4);
	}
	.picture img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		object-position: 50% 25%;
	}
	.words {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 0.35rem;
		padding: 1rem 1.15rem 1.1rem;
	}
	.title {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: calc(1.25rem * var(--title-size));
		line-height: 1.2;
		text-wrap: balance;
	}
	.line {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		font-size: 0.98rem;
		color: var(--ink-2);
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 0.75rem;
		align-items: center;
		margin-top: auto;
		padding-top: 0.5rem;
		font-size: 0.92rem;
		color: var(--ink-3);
	}
	.published {
		background: color-mix(in oklab, var(--good) 16%, var(--raised));
		color: var(--ink);
	}
	.review {
		background: var(--tile-3);
		color: var(--ink);
	}
	.new {
		justify-content: center;
		gap: 0.9rem;
		min-height: 15rem;
		padding: 1.4rem;
		background: none;
		border: 2px dashed var(--rule-2);
	}
	.new:focus-within {
		background: var(--wash);
		border-color: var(--ink-3);
	}
	.plus {
		display: grid;
		place-items: center;
		width: 3rem;
		height: 3rem;
		color: var(--ground);
		background: var(--ink);
		border-radius: 50%;
	}
	.new :global(form) {
		display: grid;
		gap: 0.7rem;
	}
	.new :global(.field) {
		margin: 0;
	}
	.new p {
		margin: 0;
		font-size: 0.96rem;
	}
</style>
