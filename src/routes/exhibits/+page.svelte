<script lang="ts">
	import type { PageProps } from './$types';
	import ExhibitCovers from '#lib/components/ExhibitCovers.svelte';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Exhibits · {data.site.name}</title></svelte:head>

<div class="page">
	<header><h1>Exhibits</h1></header>
	{#if data.exhibits.length}<ExhibitCovers exhibits={data.exhibits} lead />{:else}<p class="muted">There are no exhibits here yet.</p>{/if}
</div>

<style>
	header {
		padding-block: clamp(1.75rem, 4vw, 3.25rem) clamp(1.25rem, 2.6vw, 2rem);
	}
</style>
