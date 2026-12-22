<script lang="ts">
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<svelte:head><title>{data.heading} · {data.collection.title}</title></svelte:head>

<div class="page">
	<header>
		<p class="label"><a href="/c/{data.collection.slug}">{data.collection.title}</a></p>
		<h1>{data.heading}</h1>
	</header>
	<ul class="rows">
		{#each data.series as series (series.slug)}
			<li>
				<a href="/c/{data.collection.slug}/series/{encodeURIComponent(series.slug)}">
					<span class="title">{series.name}</span>
					<span class="label">{series.n} {series.n === 1 ? 'item' : 'items'}</span>
				</a>
			</li>
		{/each}
	</ul>
</div>

<style>
	header {
		padding-block: 3rem 2.5rem;
	}
	a {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		min-height: 2.75rem;
		justify-content: space-between;
		gap: 0.25rem 1.5rem;
		text-decoration: none;
	}
	.title {
		font-family: var(--serif);
		font-size: 1.35rem;
		line-height: 1.25;
	}
	a:hover .title {
		text-decoration: underline;
		text-decoration-thickness: 1px;
		text-decoration-color: var(--accent-text);
		text-underline-offset: 0.15em;
	}
</style>
