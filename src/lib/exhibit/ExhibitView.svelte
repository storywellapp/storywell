<script lang="ts">
	// A stand-in until the finished view is merged. It shows everything plainly, in order.
	import type { Entry, ExhibitItem, ShownExhibit } from './types.ts';

	let { exhibit, base = '', filePath = '/file/' }: { exhibit: ShownExhibit; base?: string; filePath?: string } = $props();
</script>

{#snippet item({ thing, caption }: Entry<ExhibitItem>)}
	<figure>
		{#if thing.media}
			<!-- svelte-ignore a11y_media_has_caption -->
			<audio controls preload="none" src="{base}{filePath}{thing.media.id}/listen"></audio>
		{:else if thing.image}<img src="{base}{filePath}{thing.image.id}/picture?size=web" alt={thing.image.alt} width={thing.image.width} height={thing.image.height} loading="lazy" />{/if}
		{#each thing.media?.lines ?? [] as line (line.at)}<p><strong>{line.speaker}</strong> {line.text}</p>{/each}
		<figcaption><a href="{base}/i/{thing.accession}">{thing.title}</a> {caption} <span class="label">{thing.credit}</span></figcaption>
	</figure>
{/snippet}

<article class="page">
	<h1>{exhibit.title}</h1>
	{#if exhibit.subtitle}<p class="lede">{exhibit.subtitle}</p>{/if}
	{#if exhibit.summary}<p>{exhibit.summary}</p>{/if}
	{#each exhibit.blocks as block, index (index)}
		{#if block.kind === 'section'}<h2 id={block.anchor}>{block.title}</h2>{:else if block.kind !== 'quote' && block.title}<h3>{block.title}</h3>{/if}
		{#if block.body}<p>{block.body}</p>{/if}
		{#if block.kind === 'quote'}<p class="muted">{block.attribution}</p>
		{:else if block.kind === 'item' || block.kind === 'recording'}{@render item(block.item)}
		{:else if block.kind === 'gallery' || block.kind === 'timeline' || block.kind === 'compare'}{#each block.items as entry, n (n)}{@render item(entry)}{/each}
		{:else if block.kind === 'map'}<ul>{#each block.places as place, n (n)}<li><a href="{base}/p/{place.thing.id}">{place.thing.name}</a> {place.caption}</li>{/each}</ul>{/if}
	{/each}
	{#if exhibit.credits}<p>{exhibit.credits}</p>{/if}
</article>
