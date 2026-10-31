<script lang="ts">
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<svelte:head><title>Text of {data.title} · {data.site.name}</title></svelte:head>

<div class="page">
	<header>
		<p class="number"><a href="/i/{data.accession}">{data.accession}</a></p>
		<h1>{data.title}</h1>
		<p class="muted">Text taken from the original by machine, so it can contain errors. The original is the record.</p>
	</header>
	{#if data.content_note}<p class="notice">{data.content_note}</p>{/if}
	{#each data.pages as page (page.page)}
		<section class="ledger" id="p{page.page}">
			<div class="margin label">Page {page.page}</div>
			<div class="body prose"><p>{page.body}</p></div>
		</section>
	{:else}
		<p class="muted">There is no text for this item yet.</p>
	{/each}
</div>

<style>
	header {
		padding-block: 3rem 2rem;
	}
	h1 {
		margin-block: 0.4rem 0.75rem;
		font-size: clamp(2rem, 4.5vw, 3.25rem);
	}
</style>
