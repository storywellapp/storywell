<script lang="ts">
	import type { PageProps } from './$types';
	import { page } from '$app/state';
	import ExhibitCovers from '#lib/components/ExhibitCovers.svelte';
	import ItemRows from '#lib/components/ItemRows.svelte';
	import Timeline from '#lib/components/Timeline.svelte';
	import Wall from '#lib/components/Wall.svelte';
	import { kindLabel } from '#lib/shared/vocab.ts';

	let { data }: PageProps = $props();

	const filtered = $derived(data.filters.kind || data.filters.subject || data.filters.decade || page.url.searchParams.get('series'));

	function viewHref(view: string) {
		const params = new URLSearchParams(page.url.search);
		params.delete('page');
		if (view === 'wall') params.delete('view');
		else params.set('view', view);
		const query = params.toString();
		return query ? `?${query}` : page.url.pathname;
	}

	function pageHref(number: number) {
		const params = new URLSearchParams(page.url.search);
		params.set('page', String(number));
		return `?${params}`;
	}

	const submit = (event: Event) => (event.currentTarget as HTMLSelectElement).form?.requestSubmit();
</script>

<svelte:head>
	<title>{data.collection.title} · {data.site.name}</title>
	{#if data.collection.summary}<meta name="description" content={data.collection.summary} />{/if}
</svelte:head>

<div class="page">
	<section class="intro">
		<h1>{data.collection.title}</h1>
		{#if data.collection.summary}<p class="lede">{data.collection.summary}</p>{/if}
		<p class="links">
			<a href="/c/{data.collection.slug}/about">About this collection</a>
			{#if data.guide}<a href="/c/{data.collection.slug}/guide">Guide to this collection</a>{/if}
			{#if data.exhibits.length}<a href="/c/{data.collection.slug}/exhibits">Exhibits</a>{/if}
			{#if data.stories.length}<a href="/c/{data.collection.slug}/stories">Stories</a>{/if}
			{#if data.places}<a href="/c/{data.collection.slug}/places">{data.tours ? 'Places and walks' : 'Places'}</a>{/if}
			{#if data.choices.series.length}<a href="/c/{data.collection.slug}/series">{data.collection.seriesWord}</a>{/if}
			{#if data.features.names}<a href="/c/{data.collection.slug}/names">Names</a>{/if}
			{#if data.features.findings}<a href="/c/{data.collection.slug}/findings">Findings</a>{/if}
		</p>
	</section>

	{#if data.exhibits.length}
		<section class="ways" aria-labelledby="exhibits">
			<h2 id="exhibits" class="label">Exhibits</h2>
			<ExhibitCovers exhibits={data.exhibits} collection={data.collection.slug} heading="h3" />
		</section>
	{/if}

	{#if data.stories.length}
		<section class="ways" aria-labelledby="ways">
			<h2 id="ways" class="label">Ways in</h2>
			<ul class="plain">
				{#each data.stories as story (story.slug)}
					<li>
						<a href="/c/{data.collection.slug}/stories/{story.slug}">
							<span class="way-title">{story.title}</span>
							{#if story.summary}<span class="muted">{story.summary}</span>{/if}
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<div class="tools">
		<form class="sentence">
			{#if data.view !== 'wall'}<input type="hidden" name="view" value={data.view} />{/if}
			<span class="muted">Showing</span>
			<label class="visually-hidden" for="kind">Kind of item</label>
			<select id="kind" name="kind" value={data.filters.kind} onchange={submit}>
				<option value="">every kind of item</option>
				{#each data.choices.kinds as choice}
					<option value={choice.kind}>{kindLabel(choice.kind).toLowerCase()} ({choice.n})</option>
				{/each}
			</select>
			{#if data.choices.subjects.length}
				<span class="muted">about</span>
				<label class="visually-hidden" for="subject">Subject</label>
				<select id="subject" name="subject" value={data.filters.subject} onchange={submit}>
					<option value="">anything</option>
					{#each data.choices.subjects as choice}
						<option value={choice.subject}>{choice.subject} ({choice.n})</option>
					{/each}
				</select>
			{/if}
			{#if data.choices.series.length}
				<span class="muted">part of</span>
				<label class="visually-hidden" for="series">Series</label>
				<select id="series" name="series" value={data.filters.series} onchange={submit}>
					<option value="">any series</option>
					{#each data.choices.series as choice (choice.slug)}
						<option value={choice.slug}>{choice.name} ({choice.n})</option>
					{/each}
				</select>
			{/if}
			{#if data.choices.decades.length}
				<span class="muted">from</span>
				<label class="visually-hidden" for="decade">Decade</label>
				<select id="decade" name="decade" value={data.filters.decade} onchange={submit}>
					<option value="">any time</option>
					{#each data.choices.decades as choice}
						<option value={String(choice.decade)}>the {choice.decade}s ({choice.n})</option>
					{/each}
				</select>
			{/if}
			<noscript><button class="btn quiet">Show</button></noscript>
			{#if filtered}
				<a class="clear" href={data.view === 'wall' ? page.url.pathname : `?view=${data.view}`}>Clear</a>
			{/if}
		</form>

		<nav class="views" aria-label="View">
			<a href={viewHref('wall')} aria-current={data.view === 'wall' ? 'page' : undefined}>Wall</a>
			<a href={viewHref('list')} aria-current={data.view === 'list' ? 'page' : undefined}>List</a>
			<a href={viewHref('time')} aria-current={data.view === 'time' ? 'page' : undefined}>Timeline</a>
		</nav>
	</div>

	{#if data.items.length === 0}
		<p class="muted empty">
			{filtered ? 'Nothing matches those choices.' : 'Nothing has been published here yet.'}
		</p>
	{:else if data.view === 'wall'}
		<Wall items={data.items} />
	{:else if data.view === 'list'}
		<ItemRows items={data.items} />
	{:else}
		<Timeline items={data.items} />
	{/if}

	{#if data.page > 1 || data.hasMore}
		<nav class="pager" aria-label="Pages">
			{#if data.page > 1}<a href={pageHref(data.page - 1)}>Earlier page</a>{/if}
			<span class="label">Page {data.page}</span>
			{#if data.hasMore}<a href={pageHref(data.page + 1)}>Next page</a>{/if}
		</nav>
	{/if}
</div>

<style>
	.ways {
		margin: 0 0 2.5rem;
	}
	.ways > ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 18rem), 1fr));
		gap: 0.75rem 2rem;
		margin-top: 0.6rem;
	}
	.ways > ul a {
		display: grid;
		gap: 0.2rem;
		padding: 0.75rem 0;
		border-top: 2px solid var(--accent-text);
		color: inherit;
		text-decoration: none;
	}
	.way-title {
		font-family: var(--serif);
		font-size: 1.3rem;
		line-height: 1.2;
	}
	.ways > ul a:hover .way-title {
		color: var(--accent-text);
	}
	.ways > h2 {
		margin-bottom: 0.6rem;
	}
	.intro {
		padding-block: clamp(2.5rem, 7vw, 5rem) 2.5rem;
	}
	.intro .lede {
		margin-top: 1rem;
		max-width: 46ch;
	}
	.links {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.25rem;
		margin-top: 1.25rem;
		font-size: 0.975rem;
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem 2rem;
		padding-block: 0.75rem;
		margin-bottom: 2.25rem;
		border-block: 1px solid var(--rule);
	}
	.sentence {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.15rem 0.45rem;
		font-family: var(--serif);
		font-size: 1.12rem;
	}
	.sentence select {
		width: auto;
		min-height: 2.1rem;
		max-width: 15rem;
		padding: 0.1rem 1.4rem 0.1rem 0.15rem;
		font: inherit;
		color: var(--accent-text);
		background: transparent;
		border: 0;
		border-bottom: 1px solid var(--rule-2);
		border-radius: 0;
		cursor: pointer;
	}
	.clear {
		font-family: var(--sans);
		font-size: 0.9rem;
		margin-left: 0.5rem;
	}
	.views {
		display: flex;
		gap: 1rem;
		font-size: 0.95rem;
	}
	.views a {
		color: var(--ink-3);
		text-decoration: none;
		padding: 0.25rem 0;
		border-bottom: 1px solid transparent;
	}
	.views a[aria-current] {
		color: var(--ink);
		border-bottom-color: var(--accent-text);
	}
	.empty {
		padding-block: 3rem;
	}
	.pager {
		display: flex;
		gap: 1.5rem;
		align-items: baseline;
		justify-content: center;
		margin-top: 3rem;
	}
</style>
