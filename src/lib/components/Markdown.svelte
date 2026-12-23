<script lang="ts">
	import type { Block, Inline } from '#lib/shared/markdown.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	/** `words` is what the blocks were made from, and `language` that of the record it belongs to, when it has one. */
	let { blocks, words = '', headings = true, language = '' }: { blocks: Block[]; words?: string; headings?: boolean; language?: string } = $props();
	const lang = $derived(t.own(words, language));
</script>

{#snippet spans(nodes: Inline[])}
	{#each nodes as node, index (index)}
		{#if node.t === 'text'}{node.v}{:else if node.t === 'code'}<code>{node.v}</code>{:else if node.t === 'em'}<em
				>{@render spans(node.c)}</em
			>{:else if node.t === 'strong'}<strong>{@render spans(node.c)}</strong>{:else if node.href}<a
				href={node.href}
				rel={node.href.startsWith('http') ? 'noopener noreferrer' : undefined}>{@render spans(node.c)}</a
			>{:else}{@render spans(node.c)}{/if}
	{/each}
{/snippet}

{#each blocks as block, index (index)}
	{#if block.type === 'heading' && headings}
		{#if block.level === 2}<h2 {lang} id={block.id}>{@render spans(block.c)}</h2>
		{:else if block.level === 3}<h3 {lang} id={block.id}>{@render spans(block.c)}</h3>
		{:else}<h4 {lang} id={block.id}>{@render spans(block.c)}</h4>{/if}
	{:else if block.type === 'paragraph'}
		<p {lang}>{@render spans(block.c)}</p>
	{:else if block.type === 'list'}
		{#if block.ordered}
			<ol {lang}>{#each block.items as item, n (n)}<li>{@render spans(item)}</li>{/each}</ol>
		{:else}
			<ul {lang}>{#each block.items as item, n (n)}<li>{@render spans(item)}</li>{/each}</ul>
		{/if}
	{:else if block.type === 'quote'}
		<blockquote {lang}><p>{@render spans(block.c)}</p></blockquote>
	{:else if block.type === 'code'}
		<pre><code>{block.v}</code></pre>
	{:else if block.type === 'table'}
		<div class="scroll-x">
			<table {lang}>
				<thead><tr>{#each block.head as cell, n (n)}<th>{@render spans(cell)}</th>{/each}</tr></thead>
				<tbody>{#each block.rows as row, r (r)}<tr>{#each row as cell, n (n)}<td>{@render spans(cell)}</td>{/each}</tr>{/each}</tbody>
			</table>
		</div>
	{:else if block.type === 'rule'}
		<hr />
	{/if}
{/each}
