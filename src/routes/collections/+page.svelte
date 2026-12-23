<script lang="ts">
	import type { PageProps } from './$types';
	import CollectionCards from '#lib/components/front/CollectionCards.svelte';
	let { data }: PageProps = $props();
</script>

<svelte:head><title>Collections · {data.site.name}</title></svelte:head>

<div class="page">
	<header><h1>Collections</h1></header>
	{#if data.cards.length}<CollectionCards cards={data.cards} heading="h2" />{:else}<p class="muted">Nothing has been published yet.</p>{/if}
</div>

<style>
	header {
		padding-block: clamp(1.75rem, 4vw, 3.25rem) clamp(1.25rem, 2.6vw, 2rem);
	}
</style>
