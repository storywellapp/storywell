<script lang="ts">
	import Figure from './Figure.svelte';
	import Head from './Head.svelte';
	import { hang, shareOf, sharedCredit } from './layout.ts';
	import Row from './Row.svelte';
	import type { ExhibitBlock } from './types.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { block, level }: { block: Extract<ExhibitBlock, { kind: 'gallery' }>; level: number } = $props();
	const rows = $derived(hang(block.items.map((entry) => shareOf(entry.thing))));
	const credit = $derived(sharedCredit(block.items));
	const shared = $derived(credit !== '');
</script>

<div data-set class="sw-block sw-gallery">
	<Head title={block.title} body={block.body} {level} />
	{#if block.layout === 'strip'}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div class="sw-strip" role="region" aria-label={block.title || t('Pictures, side by side')} tabindex="0">
			{#each block.items as entry, index (index)}<Figure {entry} {shared} />{/each}
		</div>
	{:else if block.layout === 'grid'}
		<div class="sw-grid">
			{#each block.items as entry, index (index)}<Figure {entry} {shared} />{/each}
		</div>
	{:else}
		<div class="sw-wall">
			{#each rows as row, index (index)}<Row items={row.map((at) => block.items[at])} {shared} />{/each}
		</div>
	{/if}
	{#if credit}<p class="sw-credit">{credit}</p>{/if}
</div>
