<script lang="ts">
	import type { PageProps } from './$types';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import Guest from '#lib/components/Guest.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Part from '#lib/components/Part.svelte';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';
	import { purposeLabel } from '#lib/shared/basis.ts';
	import { formatBytes, formatChosenDay, formatDay } from '#lib/shared/dates.ts';

	const t = translator();
	let { data }: PageProps = $props();
	const asked = $derived(data.asked);
	const permit = $derived(data.permit);
	const stands = $derived(permit?.answer === 'yes' && !permit.taken_back && !permit.ended);
	const title = $derived(
		!permit ? (asked.status === 'open' ? t('The stewards have your question') : t('This question is closed')) : permit.taken_back ? t('This permission was taken back') : permit.ended ? t('This permission has ended') : permit.answer === 'yes' ? t('Yes, you may use it') : t('Not this time')
	);
</script>

<svelte:head>
	<title>{title} · {data.site.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<Guest {title} label={data.collection?.title ?? ''} icon={stands ? 'check' : permit ? 'lock' : 'time'} tone={stands ? 4 : 2}>
	{#snippet words()}
		{#if !permit && asked.status === 'open'}<p><T of="They will read it and answer here. Keep the address of this page, because it is the only way back to the answer." both /></p>{/if}
		{#if permit}<p>{t('Answered {date}', { date: formatDay(permit.given_at, t.lang) })}</p>{/if}
	{/snippet}

	{#if permit}
		<section class="answer">
			{#if data.item}<p class="what"><a href="/i/{data.item.accession}" lang={t.own(data.item.title)}>{data.item.title || data.item.accession}</a> <span class="label">{data.item.accession}</span></p>{/if}
			{#if asked.name}<p>{t('Asked by {name}', { name: asked.name })}{#if asked.details.purpose}, {t(purposeLabel(asked.details.purpose)).toLowerCase()}{/if}{#if asked.details.where}: {asked.details.where}{/if}</p>{/if}
			{#if stands}
				<dl>
					{#if permit.credit}<dt>{t('Please print this credit')}</dt><dd lang={t.own(permit.credit)}>{permit.credit}</dd>{/if}
					{#if permit.words}<dt>{t('The stewards ask that you')}</dt><dd class="words" lang={t.own(permit.words)}>{permit.words}</dd>{/if}
					<dt>{t('Until')}</dt><dd>{permit.ends_at ? formatChosenDay(permit.ends_at, t.lang) : t('There is no end date')}</dd>
				</dl>
				<p class="muted"><T of="This answer covers what you asked about, once. For another use, ask again. If the thing belongs to somebody else as well, or shows a living person, you may need their permission too." both /></p>
			{:else if permit.words}
				<p class="words" lang={t.own(permit.words)}>{permit.words}</p>
			{/if}
		</section>
		{#if data.files.length}
			<Part title={t('The original files')}>
				<ul class="plain files">
					{#each data.files as file (file.id)}<li><a class="btn quiet" href="/ask/{data.token}/file/{file.id}" download><Icon name="download" size={18} /> {file.name}</a> <span class="label">{formatBytes(file.size)}</span></li>{/each}
				</ul>
			</Part>
		{/if}
		{#if stands}<button type="button" class="btn quiet noprint" onclick={() => print()}>{t('Print this as a letter')}</button>{/if}
	{:else}
		{#if asked.body}
			<Part title={t('What you asked')}>
				{#if data.item}<p><a href="/i/{data.item.accession}" lang={t.own(data.item.title)}>{data.item.title || data.item.accession}</a></p>{/if}
				<p class="words">{asked.body}</p>
				<p class="label">{t('Received {date}', { date: formatDay(asked.created_at, t.lang) })}</p>
			</Part>
		{/if}
	{/if}

	<div class="noprint after">
		<Part title={t('Keep the address of this page')}>
			<CopyLink value={data.url} hint={t('Anyone who has it can read this page.')} />
		</Part>
		{#if asked.status === 'open' && !permit}
			<Part title={t('Changed your mind?')}>
				<form method="POST" action="?/cancel"><button class="btn danger"><T of="I no longer need an answer" both /></button></form>
			</Part>
		{/if}
	</div>
</Guest>

<style>
	.answer {
		margin-bottom: 1.5rem;
		padding: clamp(1.25rem, 3vw, 2rem);
		background: var(--raised);
		border: 1px solid var(--rule);
		border-radius: var(--r-3);
	}
	.what {
		font-family: var(--title);
		font-size: calc(1.35rem * var(--title-size));
		line-height: 1.25;
	}
	dl {
		margin: 1.25rem 0;
	}
	dt {
		font-size: 0.92rem;
		color: var(--ink-3);
	}
	dd {
		margin: 0 0 1rem;
		font-size: 1.1rem;
	}
	.words {
		white-space: pre-line;
	}
	.answer p:last-child {
		margin: 0;
	}
	.files li + li {
		margin-top: 0.5rem;
	}
	.after {
		margin-top: 2.5rem;
	}
	@media print {
		.noprint {
			display: none;
		}
	}
</style>
