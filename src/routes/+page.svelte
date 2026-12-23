<script lang="ts">
	import type { PageProps } from './$types';
	import ExhibitCovers from '#lib/components/ExhibitCovers.svelte';
	import CollectionCards from '#lib/components/front/CollectionCards.svelte';
	import Opening from '#lib/components/front/Opening.svelte';
	import StoryCards from '#lib/components/front/StoryCards.svelte';
	import TourCards from '#lib/components/front/TourCards.svelte';
	import Voices from '#lib/components/front/Voices.svelte';
	import Years from '#lib/components/front/Years.svelte';
	import Wall from '#lib/components/Wall.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	const front = $derived(data.front);
	const single = $derived(data.collections.length === 1 ? data.collections[0] : null);
	const browse = $derived(single ? `/c/${single.slug}` : '/browse');
	const all = $derived(single ? `/c/${single.slug}/exhibits` : '/exhibits');
</script>

<svelte:head>
	<title>{data.site.name}</title>
	{#if data.site.tagline}<meta name="description" content={data.site.tagline} />{/if}
</svelte:head>

{#snippet head(title: string, href?: string, more?: string)}
	<div class="head"><h2>{title}</h2>{#if href}<a href={href}>{more}</a>{/if}</div>
{/snippet}

<Opening kind={front.opening} name={data.site.name} line={data.site.tagline} pictures={front.pictures} {browse} />

{#if !front.total}<p class="page empty muted">{t('Nothing has been published yet.')}</p>{/if}

{#each front.parts as part (part.kind)}
	{#if part.kind === 'voices'}
		<div class="band" data-part="voices"><Voices voices={part.data} /></div>
	{:else}
		<section class="page part {part.kind}" data-part={part.kind}>
			{#if part.kind === 'find'}
				<h2 class="visually-hidden">{t('Names and subjects to start from')}</h2>
				<ul class="chips big">
					{#each part.data.names as name (name.id)}<li><a class="chip" href="/n/{name.id}">{name.name}</a></li>{/each}
					{#each part.data.subjects as subject (subject.subject)}<li><a class="chip" href="{browse}?subject={encodeURIComponent(subject.subject)}">{subject.subject} <small>{subject.n}</small></a></li>{/each}
				</ul>
			{:else if part.kind === 'exhibits'}
				{@render head(t('Exhibits'), part.data.length > 1 ? all : undefined, t('All exhibits'))}
				<ExhibitCovers exhibits={part.data} heading="h3" lead />
			{:else if part.kind === 'tours'}
				{@render head(part.data.length === 1 ? t('Take a walk') : t('Walking tours'))}
				<TourCards tours={part.data} />
			{:else if part.kind === 'newest'}
				{@render head(t('Newest'), browse, t('See all {total}', { total: front.total }))}
				<Wall items={part.data} heading="h3" />
			{:else if part.kind === 'collections'}
				{@render head(t('Collections'))}
				<CollectionCards cards={part.data} />
			{:else if part.kind === 'years'}
				{@render head(t('Year by year'), `${browse}?view=time`, t('Open the timeline'))}
				<Years years={part.data} {browse} />
			{:else if part.kind === 'today'}
				{@render head(t('This week in the past'))}
				<Wall items={part.data} heading="h3" />
			{:else if part.kind === 'stories'}
				{@render head(t('Stories'))}
				<StoryCards stories={part.data} />
			{:else if part.kind === 'words'}
				<div class="own">
					{#if front.words.title}<h2 lang={t.own(front.words.title)}>{front.words.title}</h2>{/if}
					{#if front.words.body}<p lang={t.own(front.words.body)}>{front.words.body}</p>{/if}
					{#if front.words.button && front.words.link}<p class="act"><a class="btn" href={front.words.link}>{front.words.button}</a></p>{/if}
				</div>
			{/if}
		</section>
	{/if}
{/each}

<style>
	.part {
		padding-top: clamp(3.25rem, 7vw, 6.5rem);
	}
	.part.find {
		padding-top: 1.5rem;
	}
	.band {
		margin-top: clamp(3.25rem, 7vw, 6.5rem);
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.25rem 1.5rem;
		margin-bottom: clamp(1.25rem, 2.6vw, 2.1rem);
	}
	.head h2 {
		font-size: calc(clamp(1.9rem, 3.6vw, 3.1rem) * var(--title-size));
	}
	.head a {
		font-weight: 600;
	}
	.big .chip {
		min-height: 2.75rem;
		padding-inline: 1.15rem;
		font-size: 1.02rem;
	}
	@media (max-width: 40rem) {
		/* One line that is pushed sideways, so it does not fill a phone's screen. */
		.big {
			flex-wrap: nowrap;
			overflow-x: auto;
			margin-inline: calc(var(--gutter) * -1);
			padding-inline: var(--gutter);
			scrollbar-width: none;
		}
	}
	.own {
		padding: clamp(1.75rem, 5vw, 4rem);
		background: var(--c3);
		color: var(--on-c3);
		border-radius: var(--r-3);
	}
	.own p {
		margin: 1rem 0 0;
		font-size: 1.15rem;
		white-space: pre-line;
	}
	.own .act {
		margin-top: 1.5rem;
	}
	.empty {
		padding-top: 2rem;
	}
</style>
