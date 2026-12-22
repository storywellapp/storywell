<script lang="ts">
	/** A block's own heading and words, set above what it shows. */
	import { typeset } from '#lib/shared/markdown.ts';
	import Words from './Words.svelte';

	let { title, body, level }: { title: string; body: string; level: number } = $props();
</script>

{#if title || body}
	<div class="sw-head">
		{#if title}<svelte:element this={`h${level}`} class="sw-heading">{typeset(title)}</svelte:element>{/if}
		{#if body}<div class="sw-words"><Words source={body} level={level + 1} /></div>{/if}
	</div>
{/if}
