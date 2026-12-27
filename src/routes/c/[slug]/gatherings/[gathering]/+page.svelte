<script lang="ts">
	import type { PageProps } from './$types';
	import ItemThumb from '#lib/components/ItemThumb.svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import NoteWall from '#lib/components/NoteWall.svelte';
	import Translated from '#lib/components/Translated.svelte';
	import { gatheringLabel } from '#lib/shared/gatherings.ts';
	import { renderMarkdown } from '#lib/shared/markdown.ts';
	import { kindLabel } from '#lib/shared/vocab.ts';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	const row = $derived(data.gathering);
	const root = $derived(`/c/${data.collection.slug}`);
	const pictures = $derived(data.items.filter((item) => !item.media));
	const recordings = $derived(data.items.filter((item) => item.media));
</script>

<svelte:head>
	<title>{row.title} · {data.collection.title}</title>
	{#if row.summary}<meta name="description" content={row.summary} />{/if}
	{#if row.status !== 'published' || row.access !== 'public'}<meta name="robots" content="noindex" />{/if}
</svelte:head>

<article class="page">
	{#if row.status !== 'published'}
		<p class="notice">{row.status === 'review' ? t('Waiting for review. Not public yet.') : t('Draft. Only stewards can see this.')}{#if data.desk} <a href="/desk/gatherings/{data.desk}">{t('Edit')}</a>{/if}</p>
	{:else if row.access !== 'public'}
		<p class="notice">{data.group ? t('Only {group} can see this page. Please do not pass it on without asking.', { group: data.group }) : t('Only stewards can see this')}</p>
	{/if}

	<header class={{ pictured: data.cover }}>
		<div>
			<p class="over"><T of={'<a>Gatherings</a> from <a2>{title}</a2>'} values={{ title: data.collection.title }}>{#snippet a(words)}<a href="{root}/gatherings">{words}</a>{/snippet}{#snippet a2(words)}<a href={root}>{words}</a>{/snippet}</T></p>
			<h1 lang={t.own(row.title)}>{row.title}</h1>
			<p class="facts">
				{[t(gatheringLabel(row.kind)), row.date_text, row.place, row.people_count ? (row.people_count === 1 ? t('1 person') : t('{count} people', { count: row.people_count.toLocaleString(t.lang) })) : ''].filter(Boolean).join(' · ')}
			</p>
			{#if row.series}<p class="facts">{t('Part of')} <a lang={t.own(row.series)} href="{root}/gatherings?part-of={encodeURIComponent(row.series)}">{row.series}</a></p>{/if}
			{#if row.summary}<p lang={t.own(row.summary)} class="lede">{row.summary}</p>{/if}
			<Translated of={[row.title, row.summary, row.body, ...data.notes.map((note) => note.body)]} />
		</div>
		{#if data.cover?.image}<a class="cover" href="/i/{data.cover.accession}" aria-label={t('Open {title}', { title: data.cover.title })}><img src="/file/{data.cover.image.id}/cover?size=web" alt={data.cover.image.alt} /></a>{/if}
	</header>

	{#if row.body}<div class="told"><Markdown words={row.body} blocks={renderMarkdown(row.body)} /></div>{/if}

	{#if data.items.length}
		<section class="things" aria-label={t('Pictures and recordings')}>
			{#each recordings as item (item.accession)}
				<figure class="recording">
					{#if item.content_note}
						<p lang={t.own(item.content_note)}>{item.content_note}</p>
						<a class="btn quiet" href="/i/{item.accession}">{t('Open {title}', { title: item.title })}</a>
					{:else if item.media!.type === 'video'}
						<!-- svelte-ignore a11y_media_has_caption -->
						<video src="/file/{item.media!.id}/film" controls preload="metadata" playsinline aria-label={item.title}>{#if item.media!.captions}<track kind="captions" src="/i/{item.accession}/captions/{item.media!.id}" />{/if}</video>
					{:else}<audio src="/file/{item.media!.id}/recording" controls preload="metadata" aria-label={item.title}></audio>{/if}
					<figcaption><a lang={t.own(item.title)} href="/i/{item.accession}">{item.title}</a>{#if item.creator}<span class="label">{item.creator}</span>{/if}</figcaption>
				</figure>
			{/each}
			{#if pictures.length}
				<ul class="plain pictures">
					{#each pictures as item (item.accession)}
						<li>
							<a href="/i/{item.accession}">
								{#if item.image && !item.content_note}<img src="/file/{item.image.id}/picture?size=web" alt={item.image.alt || item.title} loading="lazy" decoding="async" />{:else}<ItemThumb thumb={null} title={item.title} kind={item.kind} noted={Boolean(item.content_note)} shape={1.4} />{/if}
								<span lang={t.own(item.title)}>{item.title}</span>
								<span class="visually-hidden">{t(kindLabel(item.kind))}</span>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}

	<NoteWall notes={data.notes} />

	{#if !row.body && !data.items.length && !data.notes.length}<p class="muted">{t('Nothing has been written here yet.')}</p>{/if}

	<footer>
		<p class="muted"><T of={'<a>See everything people learned</a>. If you are in one of these pictures and do not want to be, <a2>tell the stewards</a2>.'} both>{#snippet a(words)}<a href="{root}/learning">{words}</a>{/snippet}{#snippet a2(words)}<a href="/ask?collection={data.collection.slug}&kind=removal">{words}</a>{/snippet}</T></p>
	</footer>
</article>

<style>
	header {
		max-width: 60rem;
		padding-block: clamp(1.5rem, 5vw, 4rem) clamp(1.5rem, 4vw, 2.5rem);
	}
	header.pictured {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		align-items: center;
		gap: clamp(1.5rem, 5vw, 4rem);
		max-width: none;
	}
	@media (max-width: 48rem) {
		header.pictured {
			grid-template-columns: 1fr;
		}
	}
	.over {
		margin-bottom: 0.9rem;
		font-weight: 600;
	}
	h1 {
		font-size: calc(clamp(2.3rem, 5.6vw, 4.6rem) * var(--title-size));
	}
	.facts {
		margin: 0.6rem 0 0;
		color: var(--ink-2);
	}
	.lede {
		margin: 1.2rem 0;
	}
	.cover img {
		display: block;
		width: 100%;
		max-height: 34rem;
		object-fit: cover;
		border-radius: var(--r-3);
	}
	.told {
		max-width: 44rem;
		padding-bottom: 2.5rem;
		font-size: 1.1rem;
	}
	.things {
		padding-block: 1.5rem 2.5rem;
	}
	figure {
		margin: 0 0 1.5rem;
		max-width: 44rem;
	}
	video {
		display: block;
		width: 100%;
		max-height: 34rem;
		background: #000;
	}
	audio {
		display: block;
		width: 100%;
	}
	figcaption {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1rem;
		align-items: baseline;
		margin-top: 0.5rem;
	}
	figcaption .label {
		margin: 0;
	}
	.pictures {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr));
		gap: 1.4rem 1rem;
	}
	.pictures a {
		display: grid;
		gap: 0.5rem;
		color: inherit;
		text-decoration: none;
	}
	.pictures img {
		display: block;
		width: 100%;
		aspect-ratio: 4 / 3;
		object-fit: cover;
		background: var(--wash);
		border-radius: var(--r-2);
	}
	footer {
		padding-block: 2rem;
		border-top: 1px solid var(--rule);
	}
</style>
