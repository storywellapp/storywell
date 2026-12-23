<script lang="ts">
	/** Words typed by a curator, in Markdown. Nothing typed is ever placed on the page as HTML. */
	import { renderMarkdown } from '#lib/shared/markdown.ts';
	import Spans from './Spans.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { source, level = 4 }: { source: string; level?: number } = $props();
	const blocks = $derived(renderMarkdown(source));
	const tag = $derived(`h${Math.min(6, level)}`);
</script>

{#each blocks as block, index (index)}
	{#if block.type === 'title' || block.type === 'heading'}
		<svelte:element this={tag} lang={t.own()} class="sw-minor"><Spans nodes={block.c} /></svelte:element>
	{:else if block.type === 'paragraph'}
		<p lang={t.own()}><Spans nodes={block.c} /></p>
	{:else if block.type === 'list'}
		<svelte:element this={block.ordered ? 'ol' : 'ul'} lang={t.own()} class="sw-list">
			{#each block.items as item, n (n)}<li><Spans nodes={item} /></li>{/each}
		</svelte:element>
	{:else if block.type === 'quote'}
		<blockquote lang={t.own()}><p><Spans nodes={block.c} /></p></blockquote>
	{:else if block.type === 'code'}
		<pre class="sw-typed">{block.v}</pre>
	{:else if block.type === 'table'}
		<div class="sw-table">
			<table lang={t.own()}>
				<thead><tr>{#each block.head as cell, n (n)}<th scope="col"><Spans nodes={cell} /></th>{/each}</tr></thead>
				<tbody>{#each block.rows as row, r (r)}<tr>{#each row as cell, n (n)}<td><Spans nodes={cell} /></td>{/each}</tr>{/each}</tbody>
			</table>
		</div>
	{:else if block.type === 'rule'}
		<hr />
	{/if}
{/each}
