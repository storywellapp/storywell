<script lang="ts">
	import type { PageProps } from './$types';
	import Guest from '#lib/components/Guest.svelte';
	import { formatDay } from '#lib/shared/dates.ts';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();
	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{t('An invitation')} · {data.site.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if !data.link}
	<Guest title={t('This link has ended')} icon="lock" tone={2}>
		<p class="lede"><T of="It was open for a limited time. Ask the person who sent it for a new link." both /></p>
		<p><a class="btn quiet" href="/">{t('Go to the archive')}</a></p>
	</Guest>
{:else}
	<Guest title={t('Come in')} label={data.link.collection} icon="people" tone={3}>
		{#snippet words()}
			<p><T of={'This link is for <b>{label}</b>.'} values={{ label: data.link!.label }} both>{#snippet b(words)}<strong>{words}</strong>{/snippet}</T></p>
			<p><T of={'It lets you see what the group “{circle}” sees in this archive. Not everybody can see it, so please ask before you pass anything on.'} values={{ circle: data.link!.circle }} both /></p>
		{/snippet}
		{#if data.link.description}<p lang={t.own(data.link.description)}>{data.link.description}</p>{/if}
		<p><T of={'It works in this browser until {date}. You do not need an account. The archive counts how often the link is opened, and does not write down who opens it.'} values={{ date: formatDay(data.link.ends_at, t.lang) }} both /></p>
		<form method="POST"><button class="btn bright">{t('Open the archive')}</button></form>
	</Guest>
{/if}
