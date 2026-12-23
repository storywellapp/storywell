<script lang="ts">
	import type { PageProps } from './$types';
	import { page } from '$app/state';
	import ExhibitPage from '#lib/components/ExhibitPage.svelte';

	let { data }: PageProps = $props();
	let barHeight = $state(0);
</script>

<svelte:head><title>Preview: {data.exhibit.title} · Desk</title></svelte:head>

<div class="bar" bind:clientHeight={barHeight}>
	<div class="page">
		<p>
			<strong>Preview.</strong> This is what {data.audience} would see{data.status === 'published' ? '' : ' once it is published'}. Anything they may not see is left out.
		</p>
		<a class="btn quiet" href="/desk/exhibits/{data.id}">Back to editing</a>
	</div>
</div>

{#if page.url.searchParams.get('room') === 'no'}
	<div class="page"><p class="notice" role="status">The room could not open in this browser. Visitors whose browsers cannot open it see this page instead.</p></div>
{/if}

<!-- Pictures and recordings come as this visitor would get them, not as the steward would. -->
<div style:--head="{barHeight}px"><ExhibitPage exhibit={data.exhibit} filePath="/desk/exhibits/{data.id}/preview/file/" roomPath="/desk/exhibits/{data.id}/preview/room" source={data.source} /></div>

{#if !data.exhibit.blocks.length}
	<div class="page"><p class="muted">There is nothing here for {data.audience} to see yet.</p></div>
{/if}

<style>
	.bar {
		position: sticky;
		top: 0;
		z-index: 5;
		background: var(--wash);
		border-bottom: 1px solid var(--rule-2);
	}
	.page {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem 1.5rem;
		padding-block: 0.5rem;
	}
	p {
		margin: 0;
		font-size: 0.95rem;
	}
</style>
