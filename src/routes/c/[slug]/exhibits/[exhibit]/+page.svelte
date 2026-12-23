<script lang="ts">
	import Translated from '#lib/components/Translated.svelte';
	import type { PageProps } from './$types';
	import { page } from '$app/state';
	import EmbedDiscovery from '#lib/components/EmbedDiscovery.svelte';
	import ExhibitPage from '#lib/components/ExhibitPage.svelte';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	const exhibit = $derived(data.exhibit);
	const about = $derived(exhibit.summary || exhibit.subtitle);
</script>

<svelte:head>
	<title>{exhibit.title} · {exhibit.collection.title}</title>
	{#if about}<meta name="description" content={about} />{/if}
	{#if data.open}
		<meta property="og:type" content="article" />
		<meta property="og:title" content={exhibit.title} />
		{#if about}<meta property="og:description" content={about} />{/if}
		<meta property="og:site_name" content={exhibit.archive} />
	{:else}<meta name="robots" content="noindex" />{/if}
</svelte:head>

<EmbedDiscovery on={data.shareable} />

{#if data.editId}
	<div class="page">
		<p class="notice">
			{#if data.status === 'draft'}{t('This is a draft. Only stewards can see it.')}
			{:else if data.status === 'review'}{t('This is waiting for review. Only stewards can see it.')}
			{:else}{t('You are signed in as a steward, so items that are not public show here too.')}{/if}
			<T of="<a>See it as a visitor</a> or <a2>edit it</a2>.">{#snippet a(words)}<a href="/desk/exhibits/{data.editId}/preview">{words}</a>{/snippet}{#snippet a2(words)}<a href="/desk/exhibits/{data.editId}">{words}</a>{/snippet}</T>
		</p>
	</div>
{/if}

{#if page.url.searchParams.get('room') === 'no'}
	<div class="page"><p class="notice" role="status">{t('The room could not open in this browser. Everything in it is here on this page.')}</p></div>
{/if}

<div class="page"><Translated of={[exhibit.title, exhibit.summary, ...exhibit.blocks.map((block) => block.body)]} /></div>
<ExhibitPage {exhibit} source={data.source} />

<style>
	.notice {
		max-width: none;
		margin: 1rem 0;
	}
</style>
