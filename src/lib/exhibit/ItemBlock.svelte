<script lang="ts">
	import Figure from './Figure.svelte';
	import Head from './Head.svelte';
	import Recording from './Recording.svelte';
	import type { ExhibitBlock } from './types.ts';

	let { block, level }: { block: Extract<ExhibitBlock, { kind: 'item' }>; level: number } = $props();
	const beside = $derived(block.layout.startsWith('beside') && Boolean(block.title || block.body));
	// A recording with no picture has something to play, so it is shown as one.
	const plays = $derived(block.item.thing.media !== null && block.item.thing.image === null);
</script>

{#if plays}
	<Recording {block} start={null} end={null} {level} />
{:else}
	<div
		data-set
		class={['sw-block sw-item', beside ? `sw-beside sw-${block.layout}` : block.layout === 'full' ? 'sw-full' : 'sw-wide']}
	>
		<Head title={block.title} body={block.body} {level} />
		<Figure entry={block.item} />
	</div>
{/if}
