<script lang="ts">
	import type { PageProps } from './$types';
	import Icon from '#lib/components/Icon.svelte';
	import { gatheringLabel } from '#lib/shared/gatherings.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	const root = $derived(`/c/${data.collection.slug}`);
	const yearOf = (row: { date_sort: number | null }) => (row.date_sort === null ? '' : String(row.date_sort).slice(0, 4));
	const years = $derived([...new Set(data.gatherings.map(yearOf))].map((year) => ({ year, rows: data.gatherings.filter((row) => yearOf(row) === year) })));
</script>

<svelte:head><title>{data.chosen ?? t('Gatherings')} · {data.collection.title}</title></svelte:head>

<div class="page">
	<header>
		<h1 lang={t.own(data.chosen ?? '')}>{data.chosen ?? t('Gatherings')}</h1>
		<p class="lede">{t('Meetings, study sessions, work days and actions: what happened, and what people took away.')}</p>
		<div class="row">
			<a class="btn quiet" href="{root}/learning{data.chosen ? `?part-of=${encodeURIComponent(data.chosen)}` : ''}">{t('Read what people learned')}</a>
			{#if data.steward}<a class="btn quiet" href="/desk/gatherings">{t('Edit')}</a>{/if}
		</div>
		{#if data.series.length}
			<nav class="chips" aria-label={t('Programs')}>
				<a class="chip" href="{root}/gatherings" aria-current={data.chosen ? undefined : 'page'}>{t('All')}</a>
				{#each data.series as name (name)}<a class="chip" lang={t.own(name)} href="{root}/gatherings?part-of={encodeURIComponent(name)}" aria-current={data.chosen === name ? 'page' : undefined}>{name}</a>{/each}
			</nav>
		{/if}
	</header>

	{#each years as { year, rows } (year)}
		<section aria-label={year || t('No date')}>
			{#if year}<h2>{year}</h2>{/if}
			<ul class="plain">
				{#each rows as row, index (row.slug)}
					<li>
						<a href="{root}/gatherings/{row.slug}">
							<span class="picture" style="--tone: var(--tile-{(index % 4) + 1})">{#if row.picture}<img src="/file/{row.picture}/small?size=web" alt="" loading="lazy" decoding="async" />{:else}<Icon name="people" size={34} />{/if}</span>
							<span class="words">
								<span class="label">{[row.date_text, t(gatheringLabel(row.kind)), row.place].filter(Boolean).join(' · ')}</span>
								<span class="title" lang={t.own(row.title)}>{row.title}</span>
								{#if row.summary}<span lang={t.own(row.summary)}>{row.summary}</span>{/if}
								{#if row.access !== 'public'}<span class="tag">{row.access === 'circle' ? t('Only your group can see this') : t('Only stewards can see this')}</span>{/if}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{:else}
		<p class="muted">{t('Nothing has been written up yet.')}</p>
	{/each}
</div>

<style>
	header {
		display: grid;
		gap: 1rem;
		padding-block: clamp(1.75rem, 4vw, 3rem) clamp(1.25rem, 2.6vw, 2rem);
	}
	header :global(*) {
		margin-block: 0;
	}
	section {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.5rem 2rem;
		padding-block: 1.5rem;
		border-top: 1px solid var(--rule);
	}
	h2 {
		margin: 0;
		font-size: calc(2rem * var(--title-size));
	}
	@media (min-width: 56rem) {
		section {
			grid-template-columns: 9rem minmax(0, 1fr);
		}
		section:not(:has(h2)) ul {
			grid-column: 2;
		}
	}
	li + li {
		margin-top: 0.5rem;
	}
	li a {
		display: grid;
		grid-template-columns: clamp(6rem, 22vw, 13rem) minmax(0, 1fr);
		gap: clamp(1rem, 3vw, 2rem);
		align-items: center;
		padding: 0.75rem;
		margin-inline: -0.75rem;
		color: inherit;
		text-decoration: none;
		border-radius: var(--r-2);
	}
	li a:hover {
		background: var(--wash);
	}
	.picture {
		display: grid;
		place-items: center;
		aspect-ratio: 4 / 3;
		overflow: hidden;
		background: var(--tone);
		border-radius: var(--r-2);
	}
	.picture img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.words {
		display: grid;
		gap: 0.35rem;
		justify-items: start;
	}
	.words .label {
		margin: 0;
	}
	.title {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-stretch: var(--title-width);
		font-size: calc(clamp(1.35rem, 2.4vw, 1.9rem) * var(--title-size));
		line-height: 1.12;
	}
</style>
