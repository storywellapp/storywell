<script lang="ts">
	import Head from './Head.svelte';
	import { sharedCredit } from './layout.ts';
	import Row from './Row.svelte';
	import type { ExhibitBlock } from './types.ts';

	let { block, level }: { block: Extract<ExhibitBlock, { kind: 'compare' }>; level: number } = $props();
	const credit = $derived(sharedCredit(block.items));
</script>

<div data-set class="sw-block sw-compare">
	<Head title={block.title} body={block.body} {level} />
	<Row items={block.items} shared={credit !== ''} />
	{#if credit}<p class="sw-credit">{credit}</p>{/if}
</div>
