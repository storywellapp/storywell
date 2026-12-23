<script lang="ts">
	import type { PageProps } from './$types';
	import Explore from '#lib/map/Explore.svelte';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Map · {data.site.name}</title></svelte:head>

{#key data.collection.slug}
	<Explore {data} heading="Map" maps={data.maps} />
{/key}
