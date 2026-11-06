<script lang="ts">
	import type { PageProps } from './$types';
	import { formatDay } from '#lib/shared/dates.ts';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Stories · {data.collection.title}</title></svelte:head>

<div class="page">
	<header>
		<p class="label"><a href="/c/{data.collection.slug}">{data.collection.title}</a></p>
		<h1>Stories</h1>
		<p class="lede">Ways into the collection, told through its records.</p>
	</header>

	{#if data.stories.length}
		<ul class="plain grid">
			{#each data.stories as story (story.id)}
				<li>
					<a class="card" href="/c/{data.collection.slug}/stories/{story.slug}">
						<span class="art" class:empty={!story.cover?.thumb}>
							{#if story.cover?.thumb}<img src="/file/{story.cover.thumb}/thumb" alt="" loading="lazy" />{:else}<span class="mark" aria-hidden="true">“</span>{/if}
						</span>
						<span class="words">
							<span class="card-title">{story.title}</span>
							{#if story.summary}<span class="muted">{story.summary}</span>{/if}
							<span class="label">{story.status === 'published' && story.published_at ? formatDay(story.published_at) : story.status === 'review' ? 'Waiting for review' : 'Draft'}</span>
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted">There are no stories here yet.</p>
	{/if}
</div>

<style>
	header {
		padding-block: 3rem 2.5rem;
	}
	header .label a {
		color: inherit;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr));
		gap: 2.5rem 2rem;
		padding-bottom: 4rem;
	}
	.card {
		display: grid;
		gap: 1rem;
		color: inherit;
		text-decoration: none;
	}
	.art {
		display: grid;
		place-items: end start;
		aspect-ratio: 4 / 3;
		overflow: hidden;
		background: var(--wash);
		border-radius: 3px;
	}
	.art img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		object-position: top;
		transition: transform 0.6s var(--ease);
	}
	.card:hover .art img {
		transform: scale(1.03);
	}
	.art.empty {
		place-items: center;
	}
	.mark {
		font-family: var(--serif);
		font-size: 6rem;
		line-height: 1;
		color: var(--accent-text);
		opacity: 0.6;
	}
	.words {
		display: grid;
		gap: 0.35rem;
	}
	.card-title {
		font-family: var(--serif);
		font-size: 1.45rem;
		line-height: 1.2;
	}
	.card:hover .card-title {
		text-decoration: underline;
		text-underline-offset: 0.18em;
		text-decoration-thickness: 1px;
	}
</style>
