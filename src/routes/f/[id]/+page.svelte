<script lang="ts">
	import type { PageProps } from './$types';
	import { formatDay } from '#lib/shared/dates.ts';
	import Certainty from '#lib/components/Certainty.svelte';
	import ItemThumb from '#lib/components/ItemThumb.svelte';
	import { SUPPORT_LABEL } from '#lib/shared/vocab.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{data.finding.statement} · {data.site.name}</title></svelte:head>

<div class="page">
	<header>
		<p class="over"><a href="/c/{data.finding.slug}/findings">{t('Findings in {title}', { title: data.finding.title })}</a></p>
		<h1 lang={t.own(data.finding.statement)}>{data.finding.statement}</h1>
		<p class="certainty"><Certainty certainty={data.finding.certainty} meaning /></p>
	</header>

	{#if data.finding.note}
		<section class="note prose">
			<h2>{t('Stewards’ note')}</h2>
			<p lang={t.own(data.finding.note)}>{data.finding.note}</p>
		</section>
	{/if}

	<section>
		<h2>{t('Evidence')}</h2>
		<ul class="plain evidence">
			{#each data.evidence as source (source.id)}
				{const look = $derived(data.looks[source.accession])}
				<li class="come">
					<a href="/i/{source.accession}{source.page ? `?page=${source.page}` : ''}" data-item={source.accession}>
						<span class="picture"><ItemThumb thumb={look?.thumb ?? null} title={source.item_title} kind={look?.kind ?? 'document'} noted={look?.noted} shape={1} /></span>
						<span class="words">
							<span class="label">{t(SUPPORT_LABEL[source.support])}</span>
							{#if source.quote}<q lang={t.own(source.quote)}>{source.quote}</q>{/if}
							<strong>{source.item_title}</strong>
							<span class="label">{[source.date_text, source.page && t('page {page}', { page: source.page })].filter(Boolean).join(' · ')}</span>
						</span>
					</a>
				</li>
			{/each}
		</ul>
		{#if data.hidden > 0}
			<p class="muted">{t.n(data.hidden, '{n} more source is restricted.', '{n} more sources are restricted.')}</p>
		{/if}
	</section>

	<p class="label updated">{t('Last changed {date}', { date: formatDay(data.finding.updated_at, t.lang) })}</p>
</div>

<style>
	header {
		padding-block: clamp(1.75rem, 5vw, 4rem) 1rem;
	}
	.over {
		margin-bottom: 0.8rem;
		font-weight: 600;
	}
	h1 {
		max-width: 24ch;
		font-size: calc(clamp(2.1rem, 5.4vw, 4.4rem) * var(--title-size));
	}
	.certainty {
		margin: 1.4rem 0 0;
	}
	section {
		padding-top: clamp(2rem, 4vw, 3rem);
	}
	h2 {
		margin-bottom: 1rem;
	}
	.evidence {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 30rem), 1fr));
		gap: 1rem;
	}
	.evidence a {
		display: grid;
		grid-template-columns: 8.5rem minmax(0, 1fr);
		gap: 1.4rem;
		height: 100%;
		padding: 1.1rem;
		background: var(--wash);
		border-radius: var(--r-2);
		text-decoration: none;
	}
	.picture :global(.kind) {
		display: none;
	}
	.words {
		display: grid;
		align-content: center;
		gap: 0.3rem;
	}
	q {
		margin-block: 0.2rem 0.4rem;
		font-family: var(--read);
		font-size: 1.3rem;
		line-height: 1.4;
	}
	strong {
		font-weight: 600;
	}
	a:hover strong {
		text-decoration: underline;
		text-underline-offset: 0.18em;
	}
	.updated {
		margin-top: 2rem;
	}
	@media (max-width: 36rem) {
		.evidence a {
			grid-template-columns: 5rem minmax(0, 1fr);
			gap: 1rem;
		}
		q {
			font-size: 1.15rem;
		}
	}
</style>
