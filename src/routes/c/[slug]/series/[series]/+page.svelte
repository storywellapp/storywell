<script lang="ts">
	import type { PageProps } from './$types';
	import Wall from '#lib/components/Wall.svelte';
	let { data }: PageProps = $props();
</script>

<svelte:head><title>{data.series.name} · {data.collection.title}</title></svelte:head>

<div class="page">
	<header>
		<p class="label"><a href="/c/{data.collection.slug}">{data.collection.title}</a></p>
		<h1>{data.series.name}</h1>
		<p class="label count">{data.series.n} {data.series.n === 1 ? 'item' : 'items'}</p>
	</header>
	<Wall items={data.items} />
	{#if data.page > 1 || data.hasMore}
		<nav class="pager" aria-label="Pages">
			{#if data.page > 1}<a href="?page={data.page - 1}">Earlier page</a>{/if}
			<span class="label">Page {data.page}</span>
			{#if data.hasMore}<a href="?page={data.page + 1}">Next page</a>{/if}
		</nav>
	{/if}
</div>

<style>
	header {
		padding-block: 3rem 2.5rem;
	}
	h1 {
		max-width: 22ch;
		overflow-wrap: anywhere;
	}
	.count {
		margin-top: 0.75rem;
	}
	.pager {
		display: flex;
		gap: 1.5rem;
		align-items: baseline;
		justify-content: center;
		margin-top: 3rem;
	}
</style>
