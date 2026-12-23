<script lang="ts">
	import type { PageProps } from './$types';
	import ItemThumb from '#lib/components/ItemThumb.svelte';
	import { kindLabel } from '#lib/shared/vocab.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	const person = $derived(data.person);
	/** Each record once, with every place in it where the name is written. */
	const records = $derived(
		data.items.map((item) => ({ item, places: data.records.filter((record) => record.accession === item.accession) }))
	);
</script>

<svelte:head>
	<title>{person.name} · {data.site.name}</title>
</svelte:head>

<div class="page">
	<header>
		<p class="over"><a href="/c/{person.slug}/names">{t('Names in {title}', { title: person.title })}</a></p>
		<h1>{person.name}</h1>
		{#if person.born || person.died}
			<p class="dates">{[person.born && t('born {year}', { year: person.born }), person.died && t('died {year}', { year: person.died })].filter(Boolean).join(', ')}</p>
		{/if}
		{#if person.summary}<p lang={t.own(person.summary)} class="lede">{person.summary}</p>{/if}
		{#if data.spellings.length}
			<p class="also"><span class="muted">{t('Also written')}</span> {#each data.spellings as spelling (spelling)}<span class="tag">{spelling}</span> {/each}</p>
		{/if}
	</header>

	<section>
		<h2>{t.n(records.length, '{n} record names {name}', '{n} records name {name}', { name: person.name })}</h2>
		{#if records.length === 0}
			<p class="muted">{t('No published records name this person yet.')}</p>
		{:else}
			<ol class="plain records">
				{#each records as { item, places } (item.id)}
					<li class="come">
						<a href="/i/{item.accession}{places[0]?.page ? `?page=${places[0].page}` : ''}" data-item={item.accession}>
							<ItemThumb thumb={item.thumb} title={item.title} kind={item.kind} noted={Boolean(item.noted)} shape={1.35} />
							<span class="when">{item.date_text || t('Undated')}</span>
							<strong lang={t.own(item.title)}>{item.title}</strong>
							<span class="label">{t(kindLabel(item.kind))}</span>
						</a>
						{#each places as place, n (n)}
							{#if place.as_written || place.note || place.reading === 'uncertain'}
								<p class="written">
									{#if place.as_written}{place.page ? t('Written as “{as_written}”, page {page}', { as_written: place.as_written, page: place.page }) : t('Written as “{as_written}”', { as_written: place.as_written })}{/if}
									{#if place.reading === 'uncertain'}<span class="tag">{t('Uncertain reading')}</span>{/if}
									{#if place.note}<br />{place.note}{/if}
								</p>
							{/if}
						{/each}
					</li>
				{/each}
			</ol>
		{/if}
	</section>

	{#if data.company.length}
		<section>
			<h2>{t('In the same records')}</h2>
			<ul class="chips">
				{#each data.company as other (other.id)}<li><a class="chip" href="/n/{other.id}">{other.name} <small>{other.n}</small></a></li>{/each}
			</ul>
		</section>
	{/if}

	<section class="note">
		<p>{t('Records can name different people the same way. A match here is a lead. It does not prove a family connection.')}</p>
		<p class="row">
			<a class="btn" href="/ask?kind=note&collection={person.slug}">{t('Add what you know')}</a>
			{#if person.uri}<a class="btn quiet" href={person.uri.replace('http://', 'https://')} rel="noreferrer">{t('This name at the Library of Congress')}</a>{/if}
		</p>
	</section>
</div>

<style>
	header {
		padding-block: clamp(1.75rem, 5vw, 4rem) 1rem;
	}
	.over {
		margin-bottom: 0.6rem;
		font-weight: 600;
	}
	h1 {
		font-size: calc(clamp(2.7rem, 8vw, 6.5rem) * var(--title-size));
		overflow-wrap: break-word;
	}
	.dates {
		margin: 0.9rem 0 0;
		font-size: 1.15rem;
		font-weight: 600;
	}
	.lede {
		margin: 0.9rem 0 0;
	}
	.also {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem 0.5rem;
		margin: 1.25rem 0 0;
	}
	.also .tag {
		padding: 0.25rem 0.8rem;
		font-size: 0.98rem;
	}
	section {
		padding-top: clamp(2rem, 5vw, 3.5rem);
	}
	h2 {
		margin-bottom: 1.25rem;
	}
	.records {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr));
		gap: 2rem 1.25rem;
	}
	.records a {
		display: grid;
		text-decoration: none;
	}
	.when {
		margin-top: 0.7rem;
		font-weight: 700;
		color: var(--accent-text);
	}
	strong {
		font-size: 1.12rem;
		font-weight: 600;
		line-height: 1.3;
	}
	.records a:hover strong {
		text-decoration: underline;
		text-decoration-color: var(--accent-text);
		text-underline-offset: 0.18em;
	}
	.written {
		margin: 0.5rem 0 0;
		padding: 0.5rem 0.8rem;
		font-size: 0.97rem;
		background: var(--wash);
		border-radius: var(--r);
	}
	.note {
		margin-top: 1rem;
	}
</style>
