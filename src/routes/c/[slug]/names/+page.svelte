<script lang="ts">
	import type { PageProps } from './$types';
	import { listedUnder } from '#lib/shared/names.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	/** Everyone, under the first letter of the family name. */
	const letters = $derived.by(() => {
		const groups = new Map<string, { key: string; person: (typeof data.people)[number] }[]>();
		const listed = data.people.map((person) => ({ key: listedUnder(person.name), person }));
		for (const row of listed.sort((a, b) => a.key.localeCompare(b.key, 'en', { sensitivity: 'base' }))) {
			const letter = row.key.normalize('NFD').charAt(0).toUpperCase() || '#';
			groups.set(letter, [...(groups.get(letter) ?? []), row]);
		}
		return [...groups];
	});
	const matchLabel = { exact: t('Same spelling'), spelling: t('Similar spelling'), sound: t('Sounds alike') } as const;
</script>

<svelte:head><title>{t('Names')} · {data.collection.title}</title></svelte:head>

<div class="page">
	<header>
		<h1>{t('Names')}</h1>
		<p class="lede">{t('People named in these records. Spellings changed from record to record, so the search also looks for names that sound alike.')}</p>
		<form class="find">
			<label class="visually-hidden" for="name">{t('Search for a name')}</label>
			<input id="name" name="q" type="search" value={data.query} placeholder={t('Search for a name')} />
			<button class="btn quiet">{t('Search')}</button>
		</form>
		<p class="muted small">{t('A matching name is a lead. It does not prove a family connection.')}</p>
	</header>

	{#if data.query}
		<section class="ledger">
			<div class="margin label">{t('Matches for “{query}”', { query: data.query })}</div>
			<div class="body">
				{#if data.matches.length === 0}
					<p class="muted">{t('No names match. Try a shorter spelling.')}</p>
				{:else}
					<ul class="rows">
						{#each data.matches as person (person.id)}
							<li>
								<a class="name" href="/n/{person.id}">{person.name}</a>
								<span class="tag">{matchLabel[person.match]}</span>
								{#if person.matched !== person.name}<span class="muted small">{t('recorded as {matched}', { matched: person.matched })}</span>{/if}
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		</section>
	{/if}

	{#if letters.length > 5}
		<nav class="jump" aria-label={t('Letters')}>{#each letters as [letter] (letter)}<a href="#letter-{letter}">{letter}</a>{/each}</nav>
	{/if}
	{#each letters as [letter, people] (letter)}
		<section class="letter" id="letter-{letter}">
			<h2>{letter}</h2>
			<ul class="plain">
				{#each people as { person } (person.id)}
					<li><a href="/n/{person.id}">{person.name}</a>{#if person.mentions}<small title="{person.mentions} {person.mentions === 1 ? 'record' : 'records'}">{person.mentions}</small>{/if}</li>
				{/each}
			</ul>
		</section>
	{:else}
		<p class="muted">{t('No names have been published yet.')}</p>
	{/each}
</div>

<style>
	header {
		padding-block: clamp(1.75rem, 4vw, 3rem) clamp(1.5rem, 3vw, 2.25rem);
	}
	.lede {
		margin-top: 1rem;
	}
	.find {
		display: flex;
		gap: 0.5rem;
		max-width: 34rem;
		margin-top: 1.5rem;
	}
	.name {
		font-weight: 600;
		font-size: 1.2rem;
		text-decoration: none;
	}
	.small {
		font-size: 0.95rem;
		margin-top: 0.6rem;
	}
	.jump {
		position: sticky;
		top: var(--head);
		z-index: 2;
		display: flex;
		gap: 0.15rem;
		overflow-x: auto;
		padding-block: 0.4rem;
		background: var(--ground);
		scrollbar-width: none;
	}
	.jump a {
		display: grid;
		place-items: center;
		min-width: 2.75rem;
		height: 2.75rem;
		font-weight: 600;
		border-radius: 99px;
		text-decoration: none;
	}
	.jump a:hover {
		background: var(--wash);
	}
	.letter {
		display: grid;
		grid-template-columns: clamp(3rem, 9vw, 8rem) minmax(0, 1fr);
		padding-block: 1.5rem;
		border-top: 1px solid var(--rule);
		scroll-margin-top: calc(var(--head) + 3.6rem);
	}
	.letter h2 {
		font-size: calc(clamp(2rem, 5vw, 3.6rem) * var(--title-size));
		line-height: 1;
		color: var(--accent-text);
	}
	.letter ul {
		columns: 17rem;
		column-gap: 2rem;
	}
	.letter li {
		break-inside: avoid;
		padding-block: 0.3rem;
	}
	.letter a {
		font-size: clamp(1.15rem, 2vw, 1.4rem);
		font-weight: 600;
		line-height: 1.3;
		text-decoration: none;
	}
	.letter a:hover {
		text-decoration: underline;
		text-decoration-color: var(--accent-text);
		text-underline-offset: 0.18em;
	}
	small {
		margin-left: 0.45rem;
		color: var(--ink-3);
		font-variant-numeric: tabular-nums;
	}
</style>
