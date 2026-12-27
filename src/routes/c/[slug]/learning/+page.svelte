<script lang="ts">
	import type { PageProps } from './$types';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import NoteWall from '#lib/components/NoteWall.svelte';
	import { NOTE_KINDS } from '#lib/shared/gatherings.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	const with_ = (key: string, value: string) => {
		const params = new URLSearchParams(page.url.search);
		if (value) params.set(key, value);
		else params.delete(key);
		return `?${params}`;
	};
	const choose = (event: Event & { currentTarget: HTMLSelectElement }) => goto(with_(event.currentTarget.name, event.currentTarget.value), { replace: true, reset: false });
</script>

<svelte:head><title>{t('What people learned')} · {data.collection.title}</title></svelte:head>

<div class="page">
	<header>
		<h1>{t('What people learned')}</h1>
		<p class="lede">{t('Notes from every gathering, side by side: what people learned, hope for, still ask and plan to do.')}</p>
		<nav class="chips" aria-label={t('Kind of note')}>
			<a class="chip" href={with_('kind', '')} aria-current={data.chosen.kind ? undefined : 'page'}>{t('All')}</a>
			{#each NOTE_KINDS as kind (kind.key)}<a class="chip" href={with_('kind', kind.key)} aria-current={data.chosen.kind === kind.key ? 'page' : undefined}>{t(kind.title)}</a>{/each}
		</nav>
		{#if data.topics.length || data.series.length}
			<form class="row" method="GET">
				{#if data.chosen.kind}<input type="hidden" name="kind" value={data.chosen.kind} />{/if}
				{#if data.topics.length}<label><span class="label">{t('Topic')}</span><select name="about" value={data.chosen.topic} onchange={choose}><option value="">{t('Every topic')}</option>{#each data.topics as topic (topic)}<option value={topic} lang={t.own(topic)}>{topic}</option>{/each}</select></label>{/if}
				{#if data.series.length}<label><span class="label">{t('Part of')}</span><select name="part-of" value={data.chosen.series} onchange={choose}><option value="">{t('Everything')}</option>{#each data.series as name (name)}<option value={name} lang={t.own(name)}>{name}</option>{/each}</select></label>{/if}
				<noscript><button class="btn quiet">{t('Show')}</button></noscript>
			</form>
		{/if}
	</header>
	<NoteWall notes={data.notes} />
	{#if !data.notes.length}<p class="muted">{t('There are no notes like that here yet.')}</p>{/if}
	{#if data.more}<p class="muted">{t('{count} more are not shown. Choose a topic or a program to see them.', { count: data.more })}</p>{/if}
</div>

<style>
	header {
		display: grid;
		gap: 1.1rem;
		padding-block: clamp(1.75rem, 4vw, 3rem) clamp(1.25rem, 2.6vw, 2rem);
	}
	header :global(*) {
		margin-block: 0;
	}
	form label {
		display: grid;
		gap: 0.25rem;
	}
</style>
