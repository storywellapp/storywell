<script lang="ts">
	import type { PageProps } from './$types';
	import Walk from '#lib/room/Walk.svelte';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Preview of the room: {data.exhibit.title} · Desk</title></svelte:head>

<Walk exhibit={data.exhibit} page="/desk/exhibits/{data.id}/preview" filePath="/desk/exhibits/{data.id}/preview/file/" preview="/desk/exhibits/{data.id}" />
