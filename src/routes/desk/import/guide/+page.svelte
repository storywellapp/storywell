<script lang="ts">
	import guide from '../../../../../docs/importing.md?raw';
	import Markdown from '#lib/components/Markdown.svelte';
	import { renderMarkdown } from '#lib/shared/markdown.ts';

	const blocks = renderMarkdown(guide).slice(1);
</script>

<svelte:head><title>Bringing in a catalogue · Desk</title></svelte:head>

<p class="label"><a href="/desk/import">Bring in a spreadsheet</a></p>
<h1>Bringing in a catalogue</h1>
<div class="prose text"><Markdown {blocks} /></div>

<style>
	.text {
		max-width: 44rem;
		margin-top: 1.5rem;
	}
	.text :global(h2) {
		margin: 2.25rem 0 0.75rem;
	}
	.text :global(h3) {
		margin: 1.5rem 0 0.5rem;
	}
</style>
