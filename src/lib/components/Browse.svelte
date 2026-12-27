<script lang="ts">
	import { page } from '$app/state';
	import type { Browsing } from '#lib/server/browse.ts';
	import { kindLabel } from '#lib/shared/vocab.ts';
	import Icon from './Icon.svelte';
	import ItemRows from './ItemRows.svelte';
	import Timeline from './Timeline.svelte';
	import Wall from './Wall.svelte';
	import { decadeWords } from '#lib/shared/dates.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();
	/** Under a narrow bar there is room for “1890s” and not for “Década de 1890”. */
	const short = (year: number) => (t.lang === 'en' ? decadeWords(year, t) : String(year));

	let { found, seriesWord = 'Series' }: { found: Browsing; seriesWord?: string } = $props();

	const { filters, choices } = $derived(found);
	const chosen = $derived(Boolean(filters.kind || filters.subject || filters.decade || filters.series));

	/** The same page with some of its choices changed. */
	function to(changes: Record<string, string>) {
		const query = new URLSearchParams(page.url.search);
		query.delete('page');
		for (const [key, value] of Object.entries(changes)) {
			if (value) query.set(key, value);
			else query.delete(key);
		}
		const words = query.toString();
		return words ? `?${words}` : page.url.pathname;
	}
	const submit = (event: Event) => (event.currentTarget as HTMLSelectElement).form?.requestSubmit();
	const most = $derived(Math.max(1, ...choices.decades.map((one) => one.n)));
	/** Every decade from the first to the last, so a gap in the years shows as a gap. */
	const span = $derived.by(() => {
		const all = choices.decades;
		if (all.length < 2) return [];
		const [first, last] = [all[0].decade, all[all.length - 1].decade];
		if ((last - first) / 10 > 40) return all;
		return Array.from({ length: (last - first) / 10 + 1 }, (_, at) => all.find((one) => one.decade === first + at * 10) ?? { decade: first + at * 10, n: 0 });
	});
	const label = (count: number) => t.n(count, '{n} item', '{n} items');
</script>

<div class="tools">
	{#if choices.kinds.length > 1}
		<ul class="chips kinds">
			<li><a class={['chip', { on: !filters.kind }]} href={to({ kind: '' })} aria-current={filters.kind ? undefined : 'true'} data-sveltekit-noscroll>{t('Everything')}</a></li>
			{#each choices.kinds as choice (choice.kind)}
				<li><a class="chip" href={to({ kind: filters.kind === choice.kind ? '' : choice.kind })} aria-current={filters.kind === choice.kind ? 'true' : undefined} data-sveltekit-noscroll>{t(kindLabel(choice.kind))} <small>{choice.n}</small></a></li>
			{/each}
		</ul>
	{/if}
	<div class="second">
		<form class="more" data-sveltekit-noscroll>
			{#if found.view !== 'wall'}<input type="hidden" name="view" value={found.view} />{/if}
			{#if filters.kind}<input type="hidden" name="kind" value={filters.kind} />{/if}
			{#if filters.decade}<input type="hidden" name="decade" value={filters.decade} />{/if}
			{#if choices.subjects.length}
				<label class="visually-hidden" for="subject">{t('Subject')}</label>
				<select id="subject" name="subject" value={filters.subject} class={{ on: filters.subject }} onchange={submit}>
					<option value="">{t('All subjects')}</option>
					{#each choices.subjects as choice (choice.subject)}<option value={choice.subject}>{choice.subject} ({choice.n})</option>{/each}
				</select>
			{/if}
			{#if choices.series.length}
				<label class="visually-hidden" for="series">{seriesWord}</label>
				<select id="series" name="series" value={filters.series} class={{ on: filters.series }} onchange={submit}>
					<option value="">{seriesWord === 'Series' ? t('All series') : t('All: {name}', { name: seriesWord })}</option>
					{#each choices.series as choice (choice.slug)}<option value={choice.slug}>{choice.name} ({choice.n})</option>{/each}
				</select>
			{/if}
			<noscript><button class="btn quiet">{t('Show')}</button></noscript>
		</form>
		<nav class="pick" aria-label={t('How to show them')}>
			<a href={to({ view: '' })} aria-current={found.view === 'wall' ? 'page' : undefined} data-sveltekit-noscroll><Icon name="wall" size={18} /> {t('Pictures')}</a>
			<a href={to({ view: 'list' })} aria-current={found.view === 'list' ? 'page' : undefined} data-sveltekit-noscroll><Icon name="list" size={18} /> {t('List')}</a>
			<a href={to({ view: 'time' })} aria-current={found.view === 'time' ? 'page' : undefined} data-sveltekit-noscroll><Icon name="time" size={18} /> {t('Timeline')}</a>
		</nav>
	</div>
	{#if span.length}
		<ol class="plain years" aria-label={t('Decades')}>
			{#each span as year (year.decade)}
				<li>
					{#if year.n}
						<a href={to({ decade: filters.decade === String(year.decade) ? '' : String(year.decade) })} aria-current={filters.decade === String(year.decade) ? 'true' : undefined} aria-label="{decadeWords(year.decade, t)}, {label(year.n)}" title="{decadeWords(year.decade, t)}, {label(year.n)}" data-sveltekit-noscroll>
							<span class="bar" style="--n: {Math.sqrt(year.n / most).toFixed(3)}"></span><span class="when">{short(year.decade)}</span>
						</a>
					{:else}<span class="none"><span class="bar" style="--n: 0"></span><span class="when">{short(year.decade)}</span></span>{/if}
				</li>
			{/each}
		</ol>
	{/if}
	{#if chosen}
		<p class="chosen">
			<span>{t('Showing')}</span>
			{#if filters.kind}<a class="chip on" href={to({ kind: '' })} aria-label={t('Remove {what}', { what: t(kindLabel(filters.kind)) })}>{t(kindLabel(filters.kind))} <Icon name="close" size={14} /></a>{/if}
			{#if filters.subject}<a class="chip on" href={to({ subject: '' })} aria-label={t('Remove {what}', { what: filters.subject })}>{filters.subject} <Icon name="close" size={14} /></a>{/if}
			{#if filters.series}{const name = $derived(choices.series.find((one) => one.slug === filters.series)?.name ?? filters.series)}<a class="chip on" href={to({ series: '' })} aria-label={t('Remove {what}', { what: name })}>{name} <Icon name="close" size={14} /></a>{/if}
			{#if filters.decade}<a class="chip on" href={to({ decade: '' })} aria-label={t('Remove {what}', { what: decadeWords(filters.decade, t) })}>{decadeWords(filters.decade, t)} <Icon name="close" size={14} /></a>{/if}
			<a href={found.view === 'wall' ? page.url.pathname : `?view=${found.view}`}>{t('Clear all')}</a>
		</p>
	{/if}
</div>

{#if found.items.length === 0}
	<p class="muted empty">{chosen ? t('Nothing matches those choices.') : t('Nothing has been published here yet.')}</p>
{:else if found.view === 'wall'}
	<Wall items={found.items} heading="h2" />
{:else if found.view === 'list'}
	<ItemRows items={found.items} />
{:else}
	<Timeline items={found.items} />
{/if}

{#if found.page > 1 || found.hasMore}
	<nav class="pager" aria-label={t('Pages')}>
		{#if found.page > 1}<a class="btn quiet" href={to({ page: found.page > 2 ? String(found.page - 1) : '' })} rel="prev"><Icon name="left" size={18} /> {t('Earlier page')}</a>{/if}
		<span>{t('Page {page}', { page: found.page })}</span>
		{#if found.hasMore}<a class="btn quiet" href={to({ page: String(found.page + 1) })} rel="next">{t('Next page')} <Icon name="right" size={18} /></a>{/if}
	</nav>
{/if}

<style>
	.tools {
		display: grid;
		/* A long row of kinds scrolls by itself and never makes the page wider than the screen. */
		grid-template-columns: minmax(0, 1fr);
		gap: 1rem;
		margin-bottom: clamp(1.5rem, 3vw, 2.5rem);
	}
	.second {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem 1.5rem;
	}
	.more {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	select {
		width: auto;
		max-width: 16rem;
		min-height: 2.75rem;
		font-weight: 500;
		cursor: pointer;
	}
	select.on {
		border-color: var(--ink);
		box-shadow: inset 0 0 0 1px var(--ink);
	}
	@media (max-width: 40rem) {
		.more {
			flex-wrap: nowrap;
			width: 100%;
		}
		select {
			flex: 1 1 0;
			min-width: 0;
		}
	}
	/* One bar for each decade. Pressing one shows only those years. */
	.years {
		display: flex;
		align-items: flex-end;
		gap: 3px;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.years li {
		flex: 1 1 0;
		min-width: 3.1rem;
	}
	.years a,
	.none {
		display: grid;
		grid-template-rows: 3.5rem auto;
		align-items: end;
		gap: 0.35rem;
		text-align: center;
		text-decoration: none;
	}
	.bar {
		height: max(calc(var(--n) * 100%), 3px);
		background: color-mix(in oklab, var(--accent) 42%, var(--ground));
		border-radius: min(var(--r), 6px) min(var(--r), 6px) 0 0;
		transition: background 0.16s;
	}
	.years a:hover .bar,
	.years a[aria-current] .bar {
		background: var(--accent);
	}
	.none .bar {
		background: var(--rule-2);
	}
	.when {
		font-size: 0.86rem;
		color: var(--ink-3);
		font-variant-numeric: tabular-nums;
	}
	.years a[aria-current] .when {
		font-weight: 700;
		color: var(--ink);
	}
	.chosen {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		max-width: none;
		margin: 0;
	}
	.chosen .chip:hover {
		color: var(--ground);
		background: var(--ink-2);
	}
	.empty {
		padding-block: 3rem;
	}
	.pager {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem 1.5rem;
		align-items: center;
		justify-content: center;
		margin-top: 3.5rem;
	}
	@media (max-width: 44rem) {
		.kinds {
			flex-wrap: nowrap;
			overflow-x: auto;
			margin-inline: calc(var(--gutter) * -1);
			padding-inline: var(--gutter);
			scrollbar-width: none;
		}
		.pick {
			width: 100%;
		}
		.pick a {
			flex: 1;
			justify-content: center;
			padding-inline: 0.4rem;
		}
	}
</style>
