<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import FileViewer from './FileViewer.svelte';

	/** Several pictures of one thing, a page at a time. The links work without JavaScript. */
	let { files, current, alt }: { files: ComponentProps<typeof FileViewer>['file'][]; current: number; alt: string } = $props();
	const page = $derived(Math.min(Math.max(1, current), files.length));
	const file = $derived(files[page - 1]);
</script>

{#snippet turn(number: number, label: string)}
	{#if number >= 1 && number <= files.length}
		<a class="btn quiet" href="?page={number}" data-sveltekit-reset="false" data-sveltekit-replacestate>{label}</a>
	{:else}
		<span class="btn quiet off" aria-hidden="true">{label}</span>
	{/if}
{/snippet}

<div class="bar">
	{@render turn(page - 1, 'Previous page')}
	<span aria-live="polite">Page {page} of {files.length}</span>
	{@render turn(page + 1, 'Next page')}
</div>

{#key file.id}
	<FileViewer {file} alt="{alt}, page {page} of {files.length}" />
{/key}

<nav aria-label="Pages">
	<ol class="plain">
		{#each files as entry, index (entry.id)}
			<li>
				<a href="?page={index + 1}" data-sveltekit-reset="false" data-sveltekit-replacestate aria-current={index + 1 === page ? 'page' : undefined} aria-label="Page {index + 1}">{index + 1}</a>
			</li>
		{/each}
	</ol>
</nav>

<style>
	.bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		margin-bottom: 0.75rem;
		font-size: 0.95rem;
		color: var(--ink-2);
	}
	.off {
		opacity: 0.4;
		pointer-events: none;
	}
	ol {
		display: flex;
		flex-wrap: wrap;
		border-top: 1px solid var(--rule);
		padding-top: 0.4rem;
	}
	li a {
		display: grid;
		place-items: center;
		min-width: 2.75rem;
		min-height: 2.75rem;
		font: 400 0.85rem/1 var(--mono);
		color: var(--ink-2);
		text-decoration: none;
		border-bottom: 2px solid transparent;
	}
	li a:hover {
		color: var(--ink);
		border-bottom-color: var(--rule-2);
	}
	li a[aria-current] {
		color: var(--ink);
		border-bottom-color: var(--accent-text);
	}
	@media (max-width: 30rem) {
		.bar .btn {
			padding-inline: 0.7rem;
		}
	}
</style>
