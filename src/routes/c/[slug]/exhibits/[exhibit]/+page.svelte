<script lang="ts">
	import type { PageProps } from './$types';
	import { page } from '$app/state';
	import EmbedDiscovery from '#lib/components/EmbedDiscovery.svelte';
	import ExhibitPage from '#lib/components/ExhibitPage.svelte';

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
			{#if data.status === 'draft'}This is a draft. Only stewards can see it.
			{:else if data.status === 'review'}This is waiting for review. Only stewards can see it.
			{:else}You are signed in as a steward, so items that are not public show here too.{/if}
			<a href="/desk/exhibits/{data.editId}/preview">See it as a visitor</a> or <a href="/desk/exhibits/{data.editId}">edit it</a>.
		</p>
	</div>
{/if}

{#if page.url.searchParams.get('room') === 'no'}
	<div class="page"><p class="notice" role="status">The room could not open in this browser. Everything in it is here on this page.</p></div>
{/if}

<ExhibitPage {exhibit} source={data.source} />

<style>
	.notice {
		max-width: none;
		margin: 1rem 0;
	}
</style>
