<script lang="ts">
	import type { Inline } from '#lib/shared/markdown.ts';
	import { getSite, wordsUrl } from './site.ts';
	import Spans from './Spans.svelte';

	let { nodes }: { nodes: Inline[] } = $props();
	const site = getSite();
</script>

{#each nodes as node, index (index)}{#if node.t === 'text'}{node.v}{:else if node.t === 'code'}<code>{node.v}</code>{:else if node.t === 'em'}<em><Spans nodes={node.c} /></em>{:else if node.t === 'strong'}<strong><Spans nodes={node.c} /></strong>{:else}{const href = $derived(wordsUrl(site, node.href))}{#if href}<a {href}><Spans nodes={node.c} /></a>{:else}<Spans nodes={node.c} />{/if}{/if}{/each}
