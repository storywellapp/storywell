<script lang="ts">
	import type { PageProps } from './$types';
	import CollectionList from '#lib/components/CollectionList.svelte';
	let { data }: PageProps = $props();
</script>

<svelte:head><title>Collections · {data.site.name}</title></svelte:head>

<div class="page">
	<header><h1>Collections</h1></header>
	<CollectionList list={data.list} />
</div>

<style>
	header {
		padding-block: 3rem 2.5rem;
	}
</style>
