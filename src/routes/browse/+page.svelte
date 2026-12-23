<script lang="ts">
	import type { PageProps } from './$types';
	import Browse from '#lib/components/Browse.svelte';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Browse · {data.site.name}</title></svelte:head>

<div class="page">
	<header>
		<h1>Browse</h1>
		<p class="muted">{data.found.total} {data.found.total === 1 ? 'item' : 'items'}{data.collections.length > 1 ? ` in ${data.collections.length} collections` : ''}</p>
	</header>
	<Browse found={data.found} />
</div>

<style>
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.25rem 1.5rem;
		padding-block: clamp(1.75rem, 4vw, 3.25rem) clamp(1.25rem, 2.6vw, 2rem);
	}
	header p {
		margin: 0;
		font-size: 1.1rem;
	}
</style>
