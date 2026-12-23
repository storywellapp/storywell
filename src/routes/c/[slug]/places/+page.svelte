<script lang="ts">
	import type { PageProps } from './$types';
	import Explore from '#lib/map/Explore.svelte';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Places · {data.collection.title}</title></svelte:head>

<Explore {data} heading="Places" />
