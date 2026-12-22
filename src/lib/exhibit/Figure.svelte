<script lang="ts">
	import Label from './Label.svelte';
	import { ratio, round, shareOf } from './layout.ts';
	import Picture from './Picture.svelte';
	import type { Entry, ExhibitItem } from './types.ts';

	let { entry, first = false, shared = false }: { entry: Entry<ExhibitItem>; first?: boolean; shared?: boolean } = $props();
	const share = $derived(shareOf(entry.thing));
	const shape = $derived(round(ratio(entry.thing)));
</script>

<figure class="sw-figure" style="--sw-share:{share};--sw-shape:{shape}" data-share={share} data-shape={shape}>
	<div class="sw-hung"><Picture item={entry.thing} {first} /></div>
	<Label {entry} {shared} />
</figure>
