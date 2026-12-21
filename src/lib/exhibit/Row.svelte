<script lang="ts">
	/** Pictures hung side by side at one height, on one baseline. */
	import Figure from './Figure.svelte';
	import { round, shareOf } from './layout.ts';
	import type { Entry, ExhibitItem } from './types.ts';

	let { items, shared = false }: { items: Entry<ExhibitItem>[]; shared?: boolean } = $props();
	const sum = $derived(round(items.reduce((total, entry) => total + shareOf(entry.thing), 0)));
</script>

<div class="sw-row" style="--sw-sum:{sum}" data-sum={sum}>
	{#each items as entry, index (index)}<Figure {entry} {shared} />{/each}
</div>
