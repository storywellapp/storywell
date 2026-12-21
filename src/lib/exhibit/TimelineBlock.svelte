<script lang="ts">
	import Figure from './Figure.svelte';
	import Head from './Head.svelte';
	import { chronology } from './layout.ts';
	import type { ExhibitBlock } from './types.ts';

	let { block, level }: { block: Extract<ExhibitBlock, { kind: 'timeline' }>; level: number } = $props();
	const moments = $derived(chronology(block.items));
</script>

<div data-set class="sw-block sw-timeline">
	<Head title={block.title} body={block.body} {level} />
	<ol class="sw-line-of-time">
		{#each moments as { entry, date, apart }, index (index)}
			<li class={['sw-moment', !date && 'sw-moment-same', apart > 0 && `sw-apart-${apart}`]}>
				<p class="sw-when">{date}</p>
				<Figure {entry} />
			</li>
		{/each}
	</ol>
</div>
