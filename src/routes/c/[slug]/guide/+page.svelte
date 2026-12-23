<script lang="ts">
	import type { PageProps } from './$types';
	import { GUIDE_PARTS } from '#lib/shared/finding-aid.js';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	const words = $derived(data.words);
	/** The facts at the top, then the parts that are read. */
	const SHORT = ['repository', 'repository_place', 'reference_code', 'creator', 'dates', 'extent', 'languages'];
	const READ = ['scope', 'history', 'arrangement', 'access', 'use_terms', 'equipment', 'cite', 'custody', 'received', 'appraisal', 'accruals', 'originals', 'copies', 'related', 'publications', 'processing', 'description_rights'];
	const label = (key: string) => GUIDE_PARTS.find((part) => part.key === key)!.label;
	const total = $derived(data.loose.count + data.series.reduce((sum, one) => sum + one.count, 0));
	const items = (n: number) => t.n(n, '{n} item', '{n} items');
	const undated = $derived(data.missing.some((part) => part.key === 'dates'));
	const uncounted = $derived(!/^[0-9.]+\s+\S/.test(words.extent));
</script>

<svelte:head>
	<title>{t('Guide to {title}', { title: words.title })} · {data.site.name}</title>
	{#if words.abstract}<meta name="description" content={words.abstract} />{/if}
	{#if !data.published}<meta name="robots" content="noindex" />{/if}
</svelte:head>

{#snippet list(rows: { accession: string; number: string; title: string; date: string }[])}
	<ul class="plain items">
		{#each rows as row (row.accession)}
			<li><span class="number">{row.number}</span> <a lang={t.own(row.title)} href="/i/{row.accession}">{row.title}</a>{#if row.date}<span class="muted when">{row.date}</span>{/if}</li>
		{/each}
	</ul>
{/snippet}

<div class="page">
	<!-- Not a header element: those are left off paper, and this is the title of the document. -->
	<div class="head">
		<p class="label"><a lang={t.own(data.collection.title)} href="/c/{data.collection.slug}">{data.collection.title}</a></p>
		<h1>{t('Guide to {title}', { title: words.title })}</h1>
		{#if words.abstract}<p class="lede">{words.abstract}</p>{/if}
		{#if !data.published}<p class="notice screen"><T of="Only stewards can see this page until the guide is published. <a>Work on the guide</a>.">{#snippet a(words)}<a href="/desk/finding-aid">{words}</a>{/snippet}</T></p>{/if}
	</div>

	<section class="ledger first" aria-label={t('At a glance')}>
		<div class="margin label">{t('At a glance')}</div>
		<dl class="body facts">
			{#each SHORT as key (key)}{#if words[key]}<div><dt class="label">{label(key)}</dt><dd>{words[key]}</dd></div>{/if}{/each}
			<div><dt class="label">{t('Described here')}</dt><dd><a href="#contents">{items(total)}</a></dd></div>
		</dl>
	</section>

	{#each READ as key (key)}
		{#if words[key]}
			<section class="ledger">
				<h2 class="margin label">{label(key)}</h2>
				<div class="body prose">{#each words[key].split(/\n\s*\n/) as para, n (n)}<p>{para}</p>{/each}</div>
			</section>
		{/if}
	{/each}

	<section class="contents" id="contents">
		<h2>{t('What the collection holds')}</h2>
		{#if data.series.length > 1}
			<ul class="plain jump screen">{#each data.series as one (one.slug)}<li><a href="#series-{one.slug}">{one.name}</a> <span class="muted">{items(one.count)}</span></li>{/each}</ul>
		{/if}
		{#each data.series as one (one.slug)}
			<section class="ledger" id="series-{one.slug}">
				<div class="margin label">{[one.dates, one.extent || items(one.count)].filter(Boolean).join(' · ')}</div>
				<div class="body">
					<h3>{one.name}</h3>
					{#if one.description}<div class="prose">{#each one.description.split(/\n\s*\n/) as para, n (n)}<p>{para}</p>{/each}</div>{/if}
					{#if one.count}{@render list(one.items)}{:else}<p class="muted"><T of="Nothing in it is open to you yet. <a>Ask about it</a>.">{#snippet a(words)}<a href="/ask?collection={data.collection.slug}&kind=access">{words}</a>{/snippet}</T></p>{/if}
					{#if one.count > one.items.length}<p><a href="/c/{data.collection.slug}/series/{encodeURIComponent(one.slug)}">{t('See all {count}', { count: items(one.count) })}</a></p>{/if}
				</div>
			</section>
		{/each}
		{#if data.loose.count}
			<section class="ledger">
				<div class="margin label">{items(data.loose.count)}</div>
				<div class="body">
					{#if data.series.length}<h3>{t('Other items')}</h3>{/if}
					{@render list(data.loose.items)}
					{#if data.loose.count > data.loose.items.length}<p><a href="/c/{data.collection.slug}?view=list">{t('See the whole collection')}</a></p>{/if}
				</div>
			</section>
		{/if}
		{#if !total && !data.series.length}<p class="muted">{t('Nothing has been published here yet.')}</p>{/if}
	</section>

	{#if data.published}
		<section class="ledger screen">
			<div class="margin label">{t('Take it with you')}</div>
			<div class="body">
				<p><T of="<a>Download this guide for ArchivesSpace and other archives’ programs</a> (EAD 2002). It lists only what everyone may see.">{#snippet a(words)}<a href="/c/{data.collection.slug}/guide.xml">{words}</a>{/snippet}</T></p>
				{#if undated || uncounted}
					<p class="muted">{t('Those programs insist on some facts that are not written here yet.')} {#if undated}{t('The file says “undated” for the dates.')}{/if} {#if uncounted}{t('For how much there is, it gives the number of items described online.')}{/if}</p>
				{/if}
				<p>{t('To keep it on paper, print this page.')}</p>
			</div>
		</section>
	{/if}
</div>

<style>
	.head {
		padding-block: 3rem 2rem;
	}
	.facts {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
		gap: 1rem 2rem;
		margin-block: 0;
	}
	.facts dd {
		margin: 0.15rem 0 0;
		white-space: pre-line;
	}
	h2.margin {
		margin-block: 0;
	}
	.contents > h2 {
		margin-block: 3rem 1rem;
	}
	.jump {
		margin-bottom: 1.5rem;
	}
	.jump li {
		padding-block: 0.25rem;
	}
	h3 {
		margin-top: 0;
		font-size: 1.5rem;
	}
	.items li {
		display: grid;
		grid-template-columns: 7rem minmax(0, 1fr) auto;
		gap: 0 1rem;
		padding-block: 0.4rem;
		border-top: 1px solid var(--rule);
	}
	.items .number {
		overflow-wrap: anywhere;
		white-space: normal;
	}
	.when {
		text-align: right;
	}
	@media (max-width: 34rem) {
		.items li {
			grid-template-columns: minmax(0, 1fr);
			padding-block: 0.6rem;
		}
		.when {
			text-align: left;
		}
	}
	@media print {
		.screen {
			display: none;
		}
		.page {
			max-width: none;
			padding: 0;
		}
		.head {
			padding-block: 0 1rem;
		}
		:global(body) {
			background: #fff;
			color: #000;
			font-size: 10.5pt;
		}
		a {
			color: inherit;
			text-decoration: none;
		}
		.items li {
			break-inside: avoid;
		}
		h2,
		h3 {
			break-after: avoid;
		}
	}
</style>
