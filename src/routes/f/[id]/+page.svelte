<script lang="ts">
	import type { PageProps } from './$types';
	import { formatDay } from '#lib/shared/dates.ts';
	import { CERTAINTY, SUPPORT_LABEL } from '#lib/shared/vocab.ts';

	let { data }: PageProps = $props();
	const certainty = $derived(CERTAINTY.find(([key]) => key === data.finding.certainty));
</script>

<svelte:head><title>{data.finding.statement} · {data.site.name}</title></svelte:head>

<div class="page">
	<header>
		<p class="label"><a href="/c/{data.finding.slug}/findings">Findings in {data.finding.title}</a></p>
		<h1>{data.finding.statement}</h1>
		<p class="certainty"><span class="tag on">{certainty?.[1]}</span> <span class="muted">{certainty?.[2]}</span></p>
	</header>

	{#if data.finding.note}
		<section class="ledger">
			<div class="margin label">Stewards’ note</div>
			<div class="body prose"><p>{data.finding.note}</p></div>
		</section>
	{/if}

	<section class="ledger">
		<div class="margin label">Evidence</div>
		<div class="body">
			<ul class="rows">
				{#each data.evidence as source (source.id)}
					<li>
						<p class="label">{SUPPORT_LABEL[source.support]}</p>
						{#if source.quote}<blockquote>{source.quote}</blockquote>{/if}
						<a class="title" href="/i/{source.accession}{source.page ? `?page=${source.page}` : ''}">{source.item_title}</a>
						<p class="label">{source.accession}{#if source.page}&#32;· page {source.page}{/if}{#if source.date_text}&#32;· {source.date_text}{/if}</p>
					</li>
				{/each}
			</ul>
			{#if data.hidden > 0}
				<p class="muted note">{data.hidden} more {data.hidden === 1 ? 'source is' : 'sources are'} restricted.</p>
			{/if}
		</div>
	</section>

	<p class="label updated">Last changed {formatDay(data.finding.updated_at)}</p>
</div>

<style>
	header {
		padding-block: 3rem 2.5rem;
	}
	h1 {
		margin-block: 0.5rem 1rem;
		font-size: clamp(2rem, 4.5vw, 3.25rem);
		max-width: 26ch;
	}
	.certainty {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.6rem;
		align-items: baseline;
	}
	blockquote {
		margin: 0.35rem 0 0.5rem;
		padding-left: 0.85rem;
		border-left: 2px solid var(--rule-2);
		font-family: var(--serif);
		font-size: 1.15rem;
		max-width: 60ch;
	}
	.title {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.15rem;
		text-decoration: none;
	}
	.rows p {
		margin: 0.1rem 0;
	}
	.note {
		margin-top: 0.75rem;
	}
	.updated {
		margin-top: 1rem;
		padding-left: calc(var(--margin-col) + 1.5rem);
	}
	@media (max-width: 44rem) {
		.updated {
			padding-left: 0;
		}
	}
</style>
