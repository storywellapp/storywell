<script lang="ts">
	import type { PageProps } from './$types';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();
	let { data }: PageProps = $props();
</script>

<svelte:head><title>{data.heading} · {data.collection.title}</title></svelte:head>

<div class="page">
	<header>
		<h1>{data.heading}</h1>
	</header>
	<ul class="rows">
		{#each data.series as series (series.slug)}
			<li>
				<a href="/c/{data.collection.slug}/series/{encodeURIComponent(series.slug)}">
					<span class="title">{series.name}</span>
					<span class="label">{t.n(series.n, '{n} item', '{n} items')}</span>
				</a>
			</li>
		{/each}
	</ul>
</div>

<style>
	header {
		padding-block: clamp(1.75rem, 4vw, 3rem) clamp(1.5rem, 3vw, 2.25rem);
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
		font-family: var(--title);
		font-weight: var(--title-weight);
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
