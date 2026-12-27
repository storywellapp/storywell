<script lang="ts">
	import type { PageProps } from './$types';
	import Wall from '#lib/components/Wall.svelte';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();
	let { data }: PageProps = $props();
	const NAMES = { gathering: t('Gatherings'), exhibit: t('Exhibits'), story: t('Stories') };
	const groups = $derived((['gathering', 'exhibit', 'story'] as const).map((kind) => ({ kind, rows: data.things.filter((thing) => thing.kind === kind) })).filter((group) => group.rows.length));
</script>

<svelte:head>
	<title>{t('Shared with you')} · {data.site.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page">
	<header>
		<h1>{t('Shared with you')}</h1>
		<p class="lede"><T of="These pages and items are open to you, and not to everyone. Please ask before you pass them on." both /></p>
		<ul class="chips">{#each data.circles as circle (circle.id)}<li><span class="chip"><span lang={t.own(circle.name)}>{circle.name}</span> <small lang={t.own(circle.collection)}>{circle.collection}</small></span></li>{/each}</ul>
	</header>

	{#each groups as { kind, rows } (kind)}
		<section>
			<h2>{NAMES[kind]}</h2>
			<ul class="plain rows">
				{#each rows as row (row.href)}<li><a href={row.href} lang={t.own(row.title)}>{row.title}</a>{#if row.date}<span class="label">{row.date}</span>{/if}{#if row.line}<span lang={t.own(row.line)}>{row.line}</span>{/if}</li>{/each}
			</ul>
		</section>
	{/each}
	{#if data.items.length}
		<section>
			<h2>{t('Items')}</h2>
			<Wall items={data.items} heading="h3" />
		</section>
	{/if}
	{#if !groups.length && !data.items.length}<p class="muted">{t('Nothing has been shared here yet.')}</p>{/if}

	{#if data.guest}
		<form method="POST" action="?/leave">
			<p class="muted">{t('If other people use this computer, press Leave when you are done.')}</p>
			<button class="btn quiet">{t('Leave')}</button>
		</form>
	{/if}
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
		padding-block: 1.75rem;
		border-top: 1px solid var(--rule);
	}
	h2 {
		margin-top: 0;
	}
	.rows li {
		display: grid;
		gap: 0.2rem;
		max-width: 44rem;
	}
	.rows a {
		font-size: 1.15rem;
		font-weight: 600;
	}
	.rows .label {
		margin: 0;
	}
	form {
		padding-block: 1.75rem;
		border-top: 1px solid var(--rule);
	}
</style>
