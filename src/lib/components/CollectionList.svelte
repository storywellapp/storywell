<script lang="ts">
	let { list }: { list: { id: string; slug: string; title: string; summary: string; count: number }[] } = $props();
</script>

{#if list.length}
	<ul class="rows">
		{#each list as collection (collection.id)}
			<li>
				<a href="/c/{collection.slug}">
					<span class="title">{collection.title}</span>
					<span class="label">{collection.count} {collection.count === 1 ? 'item' : 'items'}</span>
					{#if collection.summary}<span class="muted summary">{collection.summary}</span>{/if}
				</a>
			</li>
		{/each}
	</ul>
{:else}
	<p class="muted">Nothing has been published yet.</p>
{/if}

<style>
	a {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.3rem 1.5rem;
		align-items: baseline;
		padding-block: 0.4rem;
		text-decoration: none;
	}
	.title {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.6rem;
		line-height: 1.2;
	}
	.summary {
		grid-column: 1;
		max-width: 60ch;
	}
	a:hover .title {
		text-decoration: underline;
		text-decoration-thickness: 1px;
		text-decoration-color: var(--accent-text);
		text-underline-offset: 0.15em;
	}
</style>
