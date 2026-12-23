<script lang="ts">
	import { formatTime } from '#lib/shared/transcript.ts';
	import type { PageProps } from './$types';
	import { kindLabel } from '#lib/shared/vocab.ts';

	let { data }: PageProps = $props();

	const matchLabel = { exact: 'Same spelling', spelling: 'Similar spelling', sound: 'Sounds alike' } as const;
	const itemHref = (accession: string, page: number | null, scope: string) =>
		scope === 'cue'
			? `/i/${accession}?t=${page ?? 0}`
			: `/i/${accession}${page ? `?page=${page}&q=${encodeURIComponent(data.query)}` : ''}`;
	const where = (page: number | null, scope: string) =>
		scope === 'cue' ? `at ${formatTime((page ?? 0) * 1000)}` : page ? `page ${page}` : '';
</script>

<svelte:head>
	<title>{data.query ? `${data.query} · Search` : 'Search'} · {data.site.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page">
	<header>
		{#if data.query}
			<p class="label">Search</p>
			<h1>{data.query}</h1>
		{:else}
			<h1>Search</h1>
			<p class="lede">Type a name, a place or a phrase in the box above. Put words in quotes to find them exactly.</p>
		{/if}
	</header>

	{#if data.names.length}
		<section class="ledger">
			<div class="margin label">People</div>
			<div class="body">
				<ul class="rows">
					{#each data.names as person (person.id)}
						<li>
							<a class="name" href="/n/{person.id}">{person.name}</a>
							{#if person.born || person.died}<span class="label">{[person.born && `born ${person.born}`, person.died && `died ${person.died}`].filter(Boolean).join(', ')}</span>{/if}
							<span class="tag">{matchLabel[person.match]}</span>
							{#if person.matched !== person.name}<span class="muted small">recorded as {person.matched}</span>{/if}
							{#if person.summary}<p class="muted small">{person.summary}</p>{/if}
						</li>
					{/each}
				</ul>
				<p class="muted small note">A matching name is a lead. It does not prove a family connection.</p>
			</div>
		</section>
	{/if}

	{#if data.query}
		<section class="ledger">
			<div class="margin label">
				{data.hits.length === 0 ? 'No records' : `${data.hasMore ? 'Many' : data.hits.length} ${data.hits.length === 1 ? 'passage' : 'passages'}`}
			</div>
			<div class="body">
				{#if data.hits.length === 0}
					<p class="muted">Nothing here matches. Old records often spell names in different ways, so try another spelling or fewer words.</p>
				{:else}
					<ol class="rows">
						{#each data.hits as hit, index (hit.accession + hit.page + index)}
							<li>
								<a class="title" href={itemHref(hit.accession, hit.page, hit.scope)}>{hit.title}</a>
								<p class="snippet">
									{#each hit.segments as segment}{#if segment.hit}<mark>{segment.text}</mark>{:else}{segment.text}{/if}{/each}
								</p>
								<p class="label">
									{[hit.accession, where(hit.page, hit.scope), kindLabel(hit.kind), hit.date_text, hit.collection_title].filter(Boolean).join(' · ')}
								</p>
							</li>
						{/each}
					</ol>
				{/if}
				{#if data.page > 1 || data.hasMore}
					<nav class="pager row" aria-label="Pages">
						{#if data.page > 1}<a href="?q={encodeURIComponent(data.query)}&page={data.page - 1}">Earlier results</a>{/if}
						{#if data.hasMore}<a href="?q={encodeURIComponent(data.query)}&page={data.page + 1}">More results</a>{/if}
					</nav>
				{/if}
			</div>
		</section>
	{/if}
</div>

<style>
	header {
		padding-block: 3rem 2.5rem;
	}
	h1 {
		font-size: clamp(2.2rem, 5vw, 3.5rem);
		overflow-wrap: anywhere;
	}
	.lede {
		margin-top: 1rem;
	}
	.name,
	.title {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.28rem;
		line-height: 1.22;
		text-decoration: none;
	}
	.name:hover,
	.title:hover {
		text-decoration: underline;
		text-decoration-color: var(--accent-text);
		text-decoration-thickness: 1px;
	}
	.snippet {
		margin: 0.25rem 0;
		font-family: var(--serif);
		font-size: 1.08rem;
		color: var(--ink-2);
	}
	.rows p {
		margin-bottom: 0.15rem;
	}
	.small {
		font-size: 0.93rem;
	}
	.note {
		margin-top: 0.75rem;
	}
	.pager {
		margin-top: 1.25rem;
		gap: 1.5rem;
	}
</style>
