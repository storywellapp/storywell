<script lang="ts">
	import type { PageProps } from './$types';
	import Walk from '#lib/room/Walk.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	const about = $derived(data.exhibit.summary || data.exhibit.subtitle);
</script>

<svelte:head>
	<title>{t('Walk through {title}', { title: data.exhibit.title })} · {data.exhibit.collection.title}</title>
	{#if about}<meta name="description" content={about} />{/if}
	<!-- The exhibit's own page is the main one, and holds every word that is here. -->
	{#if data.open}<link rel="canonical" href={data.address} />{:else}<meta name="robots" content="noindex" />{/if}
</svelte:head>

{#key data.exhibit.path}<Walk exhibit={data.exhibit} page={data.exhibit.path} />{/key}
