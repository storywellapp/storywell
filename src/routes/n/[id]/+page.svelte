<script lang="ts">
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.person.name} · {data.site.name}</title>
</svelte:head>

<div class="page">
	<header>
		<p class="label"><a href="/c/{data.person.slug}/names">Names in {data.person.title}</a></p>
		<h1>{data.person.name}</h1>
		{#if data.person.born || data.person.died}
			<p class="number">{[data.person.born && `born ${data.person.born}`, data.person.died && `died ${data.person.died}`].filter(Boolean).join(', ')}</p>
		{/if}
		{#if data.person.summary}<p class="lede">{data.person.summary}</p>{/if}
	</header>

	{#if data.spellings.length}
		<section class="ledger">
			<div class="margin label">Also written</div>
			<div class="body"><p>{data.spellings.join(', ')}</p></div>
		</section>
	{/if}

	{#if data.person.uri}
		<section class="ledger">
			<div class="margin label">In other libraries</div>
			<div class="body"><p><a href={data.person.uri.replace('http://', 'https://')} rel="noreferrer">This name at the Library of Congress</a></p></div>
		</section>
	{/if}

	<section class="ledger">
		<div class="margin label">Records</div>
		<div class="body">
			{#if data.records.length === 0}
				<p class="muted">No published records name this person yet.</p>
			{:else}
				<ul class="rows">
					{#each data.records as record, index (record.accession + index)}
						<li>
							<a class="title" href="/i/{record.accession}{record.page ? `?page=${record.page}` : ''}">{record.title}</a>
							<p class="label">
								{record.accession}{#if record.date_text}&#32;· {record.date_text}{/if}{#if record.page}&#32;· page {record.page}{/if}
							</p>
							{#if record.as_written}<p class="muted">Written as “{record.as_written}”</p>{/if}
							{#if record.reading === 'uncertain'}<span class="tag">Uncertain reading</span>{/if}
							{#if record.note}<p class="muted">{record.note}</p>{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	</section>

	<section class="ledger">
		<div class="margin label">A note</div>
		<div class="body">
			<p class="muted">
				Records can name different people the same way. A match here is a lead. It does not prove a family
				connection. If you know more, <a href="/ask?kind=note&collection={data.person.slug}">tell the stewards</a>.
			</p>
		</div>
	</section>
</div>

<style>
	header {
		padding-block: 3rem 2.5rem;
	}
	h1 {
		margin-block: 0.4rem;
	}
	.lede {
		margin-top: 1rem;
	}
	.title {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.25rem;
		line-height: 1.22;
		text-decoration: none;
	}
	.rows p {
		margin: 0.15rem 0;
	}
</style>
