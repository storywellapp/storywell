<script lang="ts">
	/** A block's own heading and words, set above what it shows. */
	import { typeset } from '#lib/shared/markdown.ts';
	import Words from './Words.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { title, body, level }: { title: string; body: string; level: number } = $props();
</script>

{#if title || body}
	<div class="sw-head">
		{#if title}<svelte:element this={`h${level}`} lang={t.own(title)} class="sw-heading">{typeset(title)}</svelte:element>{/if}
		{#if body}<div class="sw-words"><Words source={body} level={level + 1} /></div>{/if}
	</div>
{/if}
