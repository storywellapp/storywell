<script lang="ts">
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<svelte:head><title>Text of {data.title} · {data.site.name}</title></svelte:head>

<div class="page">
	<header>
		<p class="number"><a href="/i/{data.accession}">{data.accession}</a></p>
		<h1>{data.title}</h1>
		{#if data.note}<p class="muted">{data.note}</p>{/if}
	</header>
	{#if data.content_note}<p class="notice">{data.content_note}</p>{/if}
	{#if data.alt}
		<section class="ledger">
			<div class="margin label">What it shows</div>
			<div class="body prose"><p>{data.alt}</p></div>
		</section>
	{/if}
	{#each data.pages as page (page.page)}
		<section class="ledger" id="p{page.page}">
			<div class="margin label">
				Page {page.page}
				{#if data.scans}<br /><a href="/i/{data.accession}?page={page.page}">See the picture</a>{/if}
			</div>
			<div class="body prose">
				{#if page.body}<p>{page.body}</p>{:else}<p class="muted none">There are no words for this page yet.</p>{/if}
				{#if page.note}<p class="label note">{page.note}</p>{/if}
			</div>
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
	.margin a {
		display: inline-block;
		padding-block: 0.5rem;
	}
	.none {
		font-size: 1rem;
		font-family: var(--sans);
	}
	.note {
		max-width: 60ch;
	}
</style>
