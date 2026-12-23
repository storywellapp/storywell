<script lang="ts">
	import type { PageProps } from './$types';
	import EmbedDiscovery from '#lib/components/EmbedDiscovery.svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import { formatDay } from '#lib/shared/dates.ts';
	import { renderMarkdown } from '#lib/shared/markdown.ts';
	import { formatTime } from '#lib/shared/transcript.ts';
	import { kindLabel } from '#lib/shared/vocab.ts';

	let { data }: PageProps = $props();
	const story = $derived(data.story);
</script>

<svelte:head>
	<title>{story.title} · {data.collection.title}</title>
	{#if story.summary}<meta name="description" content={story.summary} />{/if}
	{#if story.status !== 'published' || story.access !== 'public'}<meta name="robots" content="noindex" />{/if}
</svelte:head>
<EmbedDiscovery on={data.shareable} />

<article class="page story">
	{#if story.status !== 'published'}
		<p class="notice banner">{story.status === 'review' ? 'Waiting for review. Not public yet.' : 'Draft. Only stewards can see this.'}{#if data.steward} <a href="/desk/stories/{story.id}">Edit</a>{/if}</p>
	{/if}

	<header>
		<p class="label"><a href="/c/{data.collection.slug}/stories">Stories</a> · <a href="/c/{data.collection.slug}">{data.collection.title}</a></p>
		<h1>{story.title}</h1>
		{#if story.summary}<p class="lede">{story.summary}</p>{/if}
		{#if story.published_at}<p class="label">Published {formatDay(story.published_at)}</p>{/if}
	</header>

	{#if data.cover?.thumb}
		<figure class="cover">
			<a href="/i/{data.cover.accession}" aria-label="Open {data.cover.title}{data.cover.alt ? `. ${data.cover.alt}` : ''}"><img src="/file/{data.cover.thumb}/thumb" alt={data.cover.alt} /></a>
			<figcaption class="label">{data.cover.accession} · {data.cover.title}</figcaption>
		</figure>
	{/if}

	<div class="flow">
		{#each data.blocks as block, index (index)}
			{#if block.kind === 'heading'}
				<h2>{block.body}</h2>
			{:else if block.kind === 'text'}
				<div class="text"><Markdown blocks={renderMarkdown(block.body)} /></div>
			{:else if block.kind === 'item'}
				<figure class="item" class:slip={!block.item.thumb}>
					<a class="object" href="/i/{block.item.accession}" aria-label="Open {block.item.title}{block.item.alt ? `. ${block.item.alt}` : ''}">
						{#if block.item.thumb}
							<img src="/file/{block.item.thumb}/thumb" alt={block.item.alt} loading="lazy" />
						{:else}
							<span class="card">
								<span class="label">{block.item.noted ? 'Has a note to read first' : kindLabel(block.item.kind)}</span>
								<span class="card-title">{block.item.title}</span>
								{#if block.item.date_text}<span class="label">{block.item.date_text}</span>{/if}
							</span>
						{/if}
					</a>
					<figcaption>
						<span class="label">{block.item.accession}{block.item.date_text ? ` · ${block.item.date_text}` : ''}</span>
						<a class="item-title" href="/i/{block.item.accession}">{block.item.title}</a>
						{#if block.caption}<span class="caption">{block.caption}</span>{/if}
					</figcaption>
				</figure>
			{:else if block.kind === 'quote'}
				<blockquote class="quote">
					<p>{block.body}</p>
					<footer>
						{#if block.attribution}<span class="who">{block.attribution}</span>{/if}
						{#if block.item}
							<a href="/i/{block.item.accession}{block.at !== null ? `?t=${block.at}` : ''}">
								{block.at !== null ? `Listen from ${formatTime(block.at * 1000)}` : block.item.title}
							</a>
						{/if}
					</footer>
				</blockquote>
			{:else if block.kind === 'place'}
				<a class="place" href="/p/{block.place.id}">
					<span class="pin" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.6" /></svg></span>
					<span>
						<span class="label">Place{block.place.point?.approximate ? ' · approximate' : block.place.point ? '' : ' · location not shown'}</span>
						<span class="place-name">{block.place.name}</span>
						{#if block.caption || block.place.summary}<span class="muted">{block.caption || block.place.summary}</span>{/if}
					</span>
				</a>
			{/if}
		{:else}
			<p class="muted">This story has nothing in it yet.</p>
		{/each}
	</div>

	<footer class="end">
		<p class="muted">Everything in this story is part of <a href="/c/{data.collection.slug}">{data.collection.title}</a>. <a href="/ask?collection={data.collection.slug}&kind=correction">Suggest a correction</a>.</p>
	</footer>
</article>

<style>
	.story {
		--measure: 40rem;
		padding-block: 3rem 5rem;
	}
	.banner {
		max-width: var(--measure);
		margin-inline: auto;
	}
	header,
	.flow,
	.end {
		max-width: var(--measure);
		margin-inline: auto;
	}
	header {
		padding-bottom: 2.25rem;
	}
	header .label a {
		color: inherit;
	}
	h1 {
		margin: 0.6rem 0 1rem;
		font-size: clamp(2.5rem, 6.5vw, 4.25rem);
		line-height: 1.02;
		letter-spacing: -0.015em;
	}
	.lede {
		margin-bottom: 1rem;
	}
	.cover {
		display: grid;
		justify-items: center;
		max-width: 52rem;
		margin: 0 auto 3rem;
	}
	.cover img {
		display: block;
		max-height: 24rem;
		width: auto;
		max-width: 100%;
		box-shadow: 0 0 0 1px var(--rule), 0 10px 30px rgb(0 0 0 / 8%);
	}
	.cover figcaption {
		margin-top: 0.75rem;
	}
	.flow > :global(*) {
		margin-block: 0 1.6rem;
	}
	.flow h2 {
		margin: 3rem 0 1rem;
		font-size: clamp(1.6rem, 3.5vw, 2.1rem);
	}
	.text :global(p) {
		font-family: var(--serif);
		font-size: 1.2rem;
		line-height: 1.68;
		margin: 0 0 1.1rem;
	}
	.text :global(a) {
		text-decoration-thickness: 1px;
		text-underline-offset: 0.2em;
	}
	.item {
		margin-inline: 0;
		display: grid;
		grid-template-columns: minmax(0, 15rem) 1fr;
		gap: 1.5rem;
		align-items: end;
		margin-block: 2.5rem !important;
		padding: 1.25rem 0;
		border-top: 1px solid var(--rule);
		border-bottom: 1px solid var(--rule);
	}
	.object img {
		width: 100%;
		height: auto;
		box-shadow: 0 0 0 1px var(--rule), 0 4px 14px rgb(0 0 0 / 7%);
		transition: transform 0.4s var(--ease);
	}
	.object:hover img {
		transform: translateY(-2px);
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		aspect-ratio: 4 / 5;
		padding: 0.85rem;
		background: var(--raised);
		box-shadow: 0 0 0 1px var(--rule), 0 4px 14px rgb(0 0 0 / 5%);
		color: var(--ink);
		text-decoration: none;
	}
	.card-title {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.1rem;
		line-height: 1.25;
	}
	.card .label:last-child {
		margin-top: auto;
	}
	.object {
		text-decoration: none;
	}
	figcaption {
		display: grid;
		gap: 0.3rem;
	}
	.item-title {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.3rem;
		line-height: 1.25;
		text-decoration: none;
	}
	.item-title:hover {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	.caption {
		color: var(--ink-2);
		line-height: 1.5;
	}
	.quote {
		position: relative;
		margin: 2.75rem 0 !important;
		padding: 0 0 0 1.75rem;
		border-left: 2px solid var(--accent-text);
	}
	.quote p {
		margin: 0 0 0.85rem;
		font-family: var(--serif);
		font-size: clamp(1.35rem, 3vw, 1.65rem);
		font-style: italic;
		line-height: 1.45;
	}
	.quote footer {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.25rem;
		font-size: 0.92rem;
	}
	.who {
		color: var(--ink-2);
	}
	.place {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 1rem;
		align-items: center;
		padding: 1rem 1.1rem;
		border: 1px solid var(--rule);
		border-radius: 6px;
		background: var(--raised);
		color: inherit;
		text-decoration: none;
		transition: border-color 0.2s;
	}
	.place:hover {
		border-color: var(--accent-text);
	}
	.place > span:last-child {
		display: grid;
		gap: 0.15rem;
	}
	.place-name {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.25rem;
	}
	.pin svg {
		width: 2.4rem;
		fill: none;
		stroke: var(--accent-text);
		stroke-width: 1.2;
	}
	.pin circle:last-child {
		fill: var(--accent-text);
	}
	.end {
		margin-top: 4rem;
		padding-top: 1.25rem;
		border-top: 1px solid var(--rule);
	}
	@media (max-width: 36rem) {
		.item {
			grid-template-columns: 1fr;
		}
		.object {
			max-width: 16rem;
		}
	}
</style>
