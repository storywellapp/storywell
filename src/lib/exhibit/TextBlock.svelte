<script lang="ts">
	import Head from './Head.svelte';
	import type { ExhibitBlock } from './types.ts';

	let { block, level }: { block: Extract<ExhibitBlock, { kind: 'text' }>; level: number } = $props();
</script>

<div class={['sw-block sw-text', block.layout === 'large' && 'sw-text-large']}>
	<Head title={block.title} body={block.body} {level} />
</div>
