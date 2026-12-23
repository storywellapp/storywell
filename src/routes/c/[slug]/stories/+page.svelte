<script lang="ts">
	import type { PageProps } from './$types';
	import StoryCards from '#lib/components/front/StoryCards.svelte';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Stories · {data.collection.title}</title></svelte:head>

<div class="page">
	<header><h1>Stories</h1></header>
	{#if data.stories.length}<StoryCards stories={data.stories} heading="h2" />{:else}<p class="muted">There are no stories here yet.</p>{/if}
</div>

<style>
	header {
		padding-block: clamp(1.75rem, 4vw, 3rem) clamp(1.25rem, 2.6vw, 2rem);
	}
</style>
