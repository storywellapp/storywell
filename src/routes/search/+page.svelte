<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import ItemThumb from '#lib/components/ItemThumb.svelte';
	import { formatTime } from '#lib/shared/transcript.ts';
	import type { PageProps } from './$types';
	import { kindLabel } from '#lib/shared/vocab.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();

	const matchLabel = { exact: t('Same spelling'), spelling: t('Similar spelling'), sound: t('Sounds alike') } as const;
	const itemHref = (accession: string, page: number | null, scope: string) =>
		scope === 'cue'
			? `/i/${accession}?t=${page ?? 0}`
			: `/i/${accession}${page ? `?page=${page}&q=${encodeURIComponent(data.query)}` : ''}`;
	/** A record is kept for searching one fact to a line. Shown in one row, the facts need something between them. */
	const plain = (text: string, scope: string) => (scope === 'record' || scope === 'translation' ? text.replace(/([.?!])\s*\n\s*/g, '$1 ').replace(/\s*\n\s*/g, ' · ') : text);
	const where = (page: number | null, scope: string) =>
		scope === 'cue' ? t('at {time}', { time: formatTime((page ?? 0) * 1000) }) : scope === 'picture' ? t('from the picture itself') : page ? t('page {page}', { page }) : '';
	/** One row for a record, where its best match stood, with its other pages or moments under it in their own order. */
	const byRecord = (list: typeof data.hits) => {
		const found = new Map<string, typeof data.hits>();
		const record = (hit: (typeof list)[number]) => hit.scope === 'record' || hit.scope === 'translation';
		for (const hit of list) {
			const had = found.get(hit.accession) ?? [];
			// The words of a record and their translation are one place.
			if (!(record(hit) && had.some(record))) found.set(hit.accession, [...had, hit]);
		}
		return [...found.values()].map(([first, ...rest]) => ({ first, rest: rest.toSorted((a, b) => (a.page ?? 0) - (b.page ?? 0)) }));
	};
	const more = (rest: typeof data.hits) =>
		rest.every((hit) => hit.scope === 'cue')
			? t.n(rest.length, '{n} more moment in this recording', '{n} more moments in this recording')
			: t.n(rest.length, '{n} more place in this record', '{n} more places in this record');
</script>

{#snippet said(hit: (typeof data.hits)[number])}{#each hit.segments as segment, n (n)}{const words = $derived(plain(segment.text, hit.scope))}{#if segment.hit}<mark>{words}</mark>{:else}{words}{/if}{/each}{/snippet}

{#snippet rows(list: typeof data.hits)}
	<ol class="plain hits">
		{#each byRecord(list) as { first: hit, rest } (hit.accession)}
			<li>
				<a class="hit" href={itemHref(hit.accession, hit.page, hit.scope)} data-item={hit.accession}>
					<span class="small"><ItemThumb thumb={hit.thumb} title={hit.title} kind={hit.kind} noted={Boolean(hit.noted)} shape={1} /></span>
					<span class="words">
						<strong lang={t.own(hit.title)}>{hit.title}</strong>
						<span class="snippet" lang={hit.scope === 'translation' ? undefined : t.own()}>{@render said(hit)}</span>
						<span class="label">{[where(hit.page, hit.scope), t(kindLabel(hit.kind)), hit.date_text, hit.collection_title].filter(Boolean).join(' · ')}</span>
					</span>
					{#if hit.scope === 'cue'}<span class="hear"><Icon name="play" size={18} /> {t('Hear it')}</span>{/if}
				</a>
				{#if rest.length}
					<details>
						<summary>{more(rest)}</summary>
						<ul class="plain">
							{#each rest as one, n (n)}
								<li><a href={itemHref(one.accession, one.page, one.scope)}><span class="at">{one.scope === 'cue' ? formatTime((one.page ?? 0) * 1000) : where(one.page, one.scope) || t('the record')}</span> <span>{@render said(one)}</span></a></li>
							{/each}
						</ul>
					</details>
				{/if}
			</li>
		{/each}
	</ol>
{/snippet}

<svelte:head>
	<title>{data.query ? t('{query} · Search', { query: data.query }) : t('Search')} · {data.site.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page">
	<header>
		<h1 class="visually-hidden">{data.query ? t('Search results for {query}', { query: data.query }) : t('Search')}</h1>
		<form action="/search" role="search">
			<Icon name="search" size={28} />
			<input name="q" type="search" value={data.query} placeholder={t('A name, a place, a word')} aria-label={t('Search the archive')} autocomplete="off" />
			<button class="btn">{t('Search')}</button>
		</form>
		{#if !data.query}<p class="muted">{t('Put words in quotes to find them exactly, such as “second kitchen”.')}</p>{/if}
	</header>

	{#if data.names.length}
		<section>
			<h2>{t('People')}</h2>
			<ul class="plain people">
				{#each data.names as person (person.id)}
					<li>
						<a href="/n/{person.id}">
							<strong>{person.name}</strong>
							{#if person.born || person.died}<span class="label">{[person.born && t('born {year}', { year: person.born }), person.died && t('died {year}', { year: person.died })].filter(Boolean).join(', ')}</span>{/if}
							{#if person.summary}<span lang={t.own(person.summary)} class="muted">{person.summary}</span>{/if}
							<span class="label">{matchLabel[person.match]}{#if person.matched !== person.name}<br />{t('recorded as {matched}', { matched: person.matched })}{/if}</span>
						</a>
					</li>
				{/each}
			</ul>
			<p class="label">{t('A matching name is a lead. It does not prove a family connection.')}</p>
		</section>
	{/if}

	{#if data.query}
		<section>
			<h2>{data.hits.length ? t('Records') : data.close.length ? t('No record has these words') : t('No records')}</h2>
			{#if data.hits.length === 0 && data.close.length}
				<p class="muted">{t('Nothing here has the words “{query}”. The records below may be about it.', { query: data.query })}</p>
			{:else if data.hits.length === 0}
				<p class="muted">{t('Nothing here matches “{query}”. Old records often spell names in different ways, so try another spelling or fewer words.', { query: data.query })}</p>
			{:else}
				{@render rows(data.hits)}
			{/if}
			{#if data.page > 1 || data.hasMore}
				<nav class="pager row" aria-label={t('Pages')}>
					{#if data.page > 1}<a class="btn quiet" href="?q={encodeURIComponent(data.query)}&page={data.page - 1}">{t('Earlier results')}</a>{/if}
					{#if data.hasMore}<a class="btn quiet" href="?q={encodeURIComponent(data.query)}&page={data.page + 1}">{t('More results')}</a>{/if}
				</nav>
			{/if}
		</section>
		{#if data.close.length}
			<section class="close">
				<h2>{t('Close in meaning')}</h2>
				<p class="muted">{t('Software chose these because they seem to be about the same thing. Your words may not be in them, and nobody has checked the choice.')}</p>
				{@render rows(data.close)}
			</section>
		{/if}
	{/if}
</div>

<style>
	header {
		padding-block: clamp(1.5rem, 4vw, 3rem) 1rem;
	}
	form {
		display: flex;
		align-items: center;
		gap: 0.9rem;
		margin-bottom: 1rem;
		padding: 0.5rem 0.6rem 0.5rem 1.4rem;
		background: var(--raised);
		border: 2px solid var(--ink);
		border-radius: calc(var(--r-2) + 0.3rem);
	}
	form input {
		flex: 1;
		min-width: 0;
		min-height: 3.4rem;
		padding: 0;
		font-size: clamp(1.2rem, 3vw, 1.7rem);
		font-weight: 500;
		background: none;
		border: 0;
	}
	form input:focus {
		outline: 0;
	}
	form:focus-within {
		border-color: var(--accent-text);
		box-shadow: 0 0 0 3px color-mix(in oklab, var(--accent-text) 30%, transparent);
	}
	form .btn {
		min-height: 3.2rem;
	}
	section {
		padding-top: 2rem;
	}
	h2 {
		margin-bottom: 1rem;
	}
	.people {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr));
		gap: 1rem;
		margin-bottom: 1rem;
	}
	.people a {
		display: grid;
		align-content: start;
		gap: 0.15rem;
		height: 100%;
		padding: 1.1rem 1.25rem;
		background: var(--tile-2);
		border-radius: var(--r-2);
		text-decoration: none;
	}
	.people .label {
		color: var(--ink-2);
	}
	strong {
		font-size: 1.15rem;
		font-weight: 600;
		line-height: 1.3;
	}
	a:hover strong {
		text-decoration: underline;
		text-decoration-color: var(--accent-text);
		text-underline-offset: 0.18em;
	}
	.hits > li {
		border-bottom: 1px solid var(--rule);
	}
	.hit {
		display: grid;
		grid-template-columns: 6.25rem minmax(0, 1fr) auto;
		align-items: center;
		gap: 1.25rem;
		padding: 0.8rem 0.5rem;
		text-decoration: none;
	}
	.hits a:hover {
		background: var(--wash);
	}
	.small :global(.kind) {
		display: none;
	}
	.words {
		display: grid;
		gap: 0.2rem;
	}
	.snippet {
		max-width: 72ch;
		color: var(--ink-2);
	}
	.hear {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.5rem 1rem;
		font-weight: 600;
		background: var(--tile-1);
		border-radius: 99px;
	}
	details {
		margin: 0 0.5rem 0.9rem 8rem;
	}
	summary {
		width: fit-content;
		padding-block: 0.35rem;
		font-size: 0.95rem;
		font-weight: 600;
	}
	details a {
		display: grid;
		grid-template-columns: 4.5rem minmax(0, 72ch);
		gap: 0.75rem;
		padding: 0.55rem 0.75rem;
		color: var(--ink-2);
		border-radius: var(--r-1);
		text-decoration: none;
	}
	.at {
		font-weight: 600;
		color: var(--accent-text);
		font-variant-numeric: tabular-nums;
	}
	.pager {
		margin-top: 2rem;
	}
	@media (max-width: 40rem) {
		form :global(svg) {
			display: none;
		}
		form {
			padding-left: 1rem;
		}
		details {
			margin-left: 5.9rem;
		}
		details a {
			grid-template-columns: 1fr;
			gap: 0;
			padding-inline: 0;
		}
		.hit {
			grid-template-columns: 4.5rem minmax(0, 1fr);
			gap: 0.9rem;
			align-items: start;
		}
		.hear {
			grid-column: 2;
			justify-self: start;
		}
	}
</style>
