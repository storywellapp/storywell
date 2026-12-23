<script lang="ts">
	import type { PageProps } from './$types';
	import ExhibitCovers from '#lib/components/ExhibitCovers.svelte';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Exhibits · {data.collection.title}</title>
	<meta name="description" content="Exhibits from {data.collection.title}." />
</svelte:head>

<div class="page">
	<header>
		<h1>Exhibits</h1>
		<p class="lede">Pictures, recordings, papers and places from the collection, arranged to be walked through.</p>
	</header>

	{#if data.exhibits.length}
		<ExhibitCovers exhibits={data.exhibits} collection={data.collection.slug} />
	{:else}
		<p class="muted">There are no exhibits here yet.</p>
	{/if}
</div>

<style>
	header {
		padding-block: clamp(1.75rem, 4vw, 3rem) clamp(1.5rem, 3vw, 2.25rem);
	}
</style>
