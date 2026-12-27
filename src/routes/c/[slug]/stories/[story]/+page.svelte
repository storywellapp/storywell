<script lang="ts">
	import Translated from '#lib/components/Translated.svelte';
	import type { PageProps } from './$types';
	import { dock } from '#lib/client/dock.svelte.ts';
	import EmbedDiscovery from '#lib/components/EmbedDiscovery.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ItemThumb from '#lib/components/ItemThumb.svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import { formatDay } from '#lib/shared/dates.ts';
	import { renderMarkdown } from '#lib/shared/markdown.ts';
	import { formatTime } from '#lib/shared/transcript.ts';
	import { kindLabel } from '#lib/shared/vocab.ts';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	const story = $derived(data.story);

	/** Plays the sentence here when the recording is open to this reader. Otherwise the link goes to it. */
	function hear(event: MouseEvent, block: { item: { accession: string; title: string } | null; at: number | null; attribution: string }) {
		const media = block.item && data.media[block.item.accession];
		if (!block.item || !media || block.at === null) return;
		event.preventDefault();
		const href = `/i/${block.item.accession}?t=${block.at}`;
		if (dock.playing && dock.now?.href === href) return dock.pause();
		dock.play(`/file/${media}/recording`, block.at, { title: block.item.title, line: block.attribution, href });
	}
</script>

<svelte:head>
	<title>{story.title} · {data.collection.title}</title>
	{#if story.summary}<meta name="description" content={story.summary} />{/if}
	{#if story.status !== 'published' || story.access !== 'public'}<meta name="robots" content="noindex" />{/if}
</svelte:head>
<EmbedDiscovery on={data.shareable} />

<article class="page story">
	{#if story.status !== 'published'}
		<p class="notice banner">{story.status === 'review' ? t('Waiting for review. Not public yet.') : t('Draft. Only stewards can see this.')}{#if data.steward} <a href="/desk/stories/{story.id}">{t('Edit')}</a>{/if}</p>
	{/if}

	<header class={{ pictured: data.cover?.thumb }}>
		<div>
			<p class="over"><T of={'<a>Stories</a> from <a2>{title}</a2>'} values={{ title: data.collection.title }}>{#snippet a(words)}<a href="/c/{data.collection.slug}/stories">{words}</a>{/snippet}{#snippet a2(words)}<a href="/c/{data.collection.slug}">{words}</a>{/snippet}</T></p>
			<h1 lang={t.own(story.title)}>{story.title}</h1>
			{#if story.summary}<p lang={t.own(story.summary)} class="lede">{story.summary}</p>{/if}
			<Translated of={[story.title, story.summary, ...data.blocks.map((block) => ('body' in block ? block.body : ''))]} />
			{#if story.published_at}<p class="label">{t('Published {date}', { date: formatDay(story.published_at, t.lang) })}</p>{/if}
		</div>
		{#if data.cover?.thumb}
			<a class="cover" href="/i/{data.cover.accession}" aria-label={t('Open {title}', { title: [data.cover.title, data.cover.alt].filter(Boolean).join('. ') })}><img src="/file/{data.cover.thumb}/cover?size=web" alt={data.cover.alt} /></a>
		{/if}
	</header>

	<div class="flow">
		{#each data.blocks as block, index (index)}
			{#if block.kind === 'heading'}
				<h2 lang={t.own(block.body)}>{block.body}</h2>
			{:else if block.kind === 'text'}
				<div class="text"><Markdown words={block.body} blocks={renderMarkdown(block.body)} /></div>
			{:else if block.kind === 'item'}
				<figure class="item come">
					<a href="/i/{block.item.accession}" aria-label={t('Open {title}', { title: [block.item.title, block.item.alt].filter(Boolean).join('. ') })} data-item={block.item.accession}>
						{#if block.item.thumb}<span class="face"><img src="/file/{block.item.thumb}/thumb" alt={block.item.alt} loading="lazy" /></span>
						{:else}<ItemThumb thumb={null} title={block.item.title} kind={block.item.kind} noted={block.item.noted} shape={1.7} />{/if}
					</a>
					<figcaption>
						<a lang={t.own(block.item.title)} class="item-title" href="/i/{block.item.accession}">{block.item.title}</a>
						<span class="label">{[t(kindLabel(block.item.kind)), block.item.date_text].filter(Boolean).join(' · ')}</span>
						{#if block.caption}<span lang={t.own(block.caption)} class="caption">{block.caption}</span>{/if}
					</figcaption>
				</figure>
			{:else if block.kind === 'quote'}
				<blockquote class="quote come">
					<p lang={t.own(block.body)}>“{block.body}”</p>
					<footer>
						{#if block.attribution}<span lang={t.own(block.attribution)} class="who">{block.attribution}</span>{/if}
						{#if block.item}
							<a class={{ hear: block.at !== null }} href="/i/{block.item.accession}{block.at !== null ? `?t=${block.at}` : ''}" onclick={(event) => hear(event, block)}>
								{#if block.at !== null}<Icon name="play" size={18} />{/if} {block.at !== null ? t('Listen from {time}', { time: formatTime(block.at * 1000) }) : block.item.title}
							</a>
						{/if}
					</footer>
				</blockquote>
			{:else if block.kind === 'place'}
				<a class="place" href="/p/{block.place.id}">
					<span class="pin"><Icon name="pin" size={26} /></span>
					<span>
						<span class="label">{t('Place')}{block.place.point?.approximate ? ` · ${t('approximate')}` : block.place.point ? '' : ` · ${t('location not shown')}`}</span>
						<span class="place-name">{block.place.name}</span>
						{#if block.caption || block.place.summary}<span lang={t.own(block.caption || block.place.summary)} class="muted">{block.caption || block.place.summary}</span>{/if}
					</span>
				</a>
			{/if}
		{:else}
			<p class="muted">{t('This story has nothing in it yet.')}</p>
		{/each}
	</div>

	<footer class="end">
		<p class="muted"><T of={'Everything in this story is part of <a>{title}</a>. <a2>Suggest a correction</a2>.'} values={{ title: data.collection.title }}>{#snippet a(words)}<a href="/c/{data.collection.slug}">{words}</a>{/snippet}{#snippet a2(words)}<a href="/ask?collection={data.collection.slug}&kind=correction">{words}</a>{/snippet}</T></p>
	</footer>
</article>

<style>
	.story {
		--measure: 44rem;
	}
	.banner,
	.flow,
	.end {
		max-width: var(--measure);
		margin-inline: auto;
	}
	header {
		max-width: var(--measure);
		margin-inline: auto;
		padding-block: clamp(2rem, 6vw, 5rem) clamp(1.75rem, 4vw, 3rem);
	}
	header.pictured {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		align-items: center;
		gap: clamp(1.5rem, 5vw, 4.5rem);
		max-width: none;
		padding-top: clamp(1rem, 3vw, 2.5rem);
	}
	.over {
		margin-bottom: 0.9rem;
		font-weight: 600;
	}
	h1 {
		font-size: calc(clamp(2.6rem, 6.4vw, 5.4rem) * var(--title-size));
	}
	.lede {
		margin: 1.2rem 0;
	}
	.cover img {
		width: 100%;
		max-height: 74svh;
		object-fit: cover;
		border-radius: var(--r-3);
	}
	.flow > :global(*) {
		margin-block: 0 1.75rem;
	}
	.flow h2 {
		margin: 3.5rem 0 1rem;
	}
	.text :global(p) {
		margin: 0 0 1.2rem;
		font-family: var(--read);
		font-size: 1.22rem;
		line-height: 1.68;
	}
	.item {
		margin: 3rem 0 !important;
	}
	.item > a {
		display: block;
	}
	.item .face {
		display: grid;
		place-items: center;
		overflow: hidden;
		background: var(--wash);
		border-radius: var(--r-3);
	}
	.item img {
		width: auto;
		max-width: 100%;
		height: auto;
		max-height: 34rem;
		transition: transform 0.7s var(--ease);
	}
	.item > a:hover img {
		transform: scale(1.02);
	}
	figcaption {
		display: grid;
		gap: 0.15rem;
		margin-top: 0.8rem;
	}
	.item-title {
		font-weight: 600;
		font-size: 1.12rem;
		text-decoration: none;
	}
	.item-title:hover {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	.caption {
		margin-top: 0.25rem;
		color: var(--ink-2);
	}
	.quote {
		margin: 3rem 0 !important;
		padding: clamp(1.5rem, 4vw, 2.75rem);
		color: var(--on-c2);
		background: var(--c2);
		border-radius: var(--r-3);
	}
	.quote p {
		margin: 0 0 1.25rem;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-stretch: var(--title-width);
		font-size: calc(clamp(1.5rem, 3.4vw, 2.3rem) * var(--title-size));
		letter-spacing: calc(var(--title-track) * 0.8);
		line-height: calc(var(--title-lead) + 0.1);
	}
	.quote footer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1.25rem;
		font-weight: 600;
	}
	.quote a {
		text-decoration-color: currentColor;
	}
	.hear {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.9rem;
		padding: 0 1.25rem;
		color: var(--c2);
		background: var(--on-c2);
		border-radius: var(--r);
		text-decoration: none;
	}
	.place {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 1.1rem;
		align-items: center;
		padding: 1.1rem 1.25rem;
		background: var(--tile-4);
		border-radius: var(--r-2);
		text-decoration: none;
	}
	.place > span:last-child {
		display: grid;
		gap: 0.1rem;
	}
	.place .label,
	.place .muted {
		color: var(--ink-2);
	}
	.place-name {
		font-weight: 600;
		font-size: 1.2rem;
	}
	.place:hover .place-name {
		text-decoration: underline;
		text-underline-offset: 0.18em;
	}
	.pin {
		display: grid;
		place-items: center;
		width: 3.25rem;
		height: 3.25rem;
		color: var(--ground);
		background: var(--ink);
		border-radius: 50%;
	}
	.end {
		margin-top: 4rem;
		padding-top: 1.25rem;
		border-top: 1px solid var(--rule);
	}
	@media (max-width: 48rem) {
		header.pictured {
			grid-template-columns: minmax(0, 1fr);
		}
		.cover {
			order: -1;
		}
		.cover img {
			max-height: 50svh;
		}
	}
</style>
