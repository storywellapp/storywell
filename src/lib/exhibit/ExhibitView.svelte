<!-- PLACEHOLDER. feat/view builds the real file, with the same props. -->
<script lang="ts">
	import Markdown from '#lib/components/Markdown.svelte';
	import { renderMarkdown } from '#lib/shared/markdown.ts';
	import { formatTime } from '#lib/shared/transcript.ts';
	import type { ExhibitItem, ShownExhibit } from './types.ts';

	let { exhibit, base = '', filePath = '/file/', heading = 1 }: { exhibit: ShownExhibit; base?: string; filePath?: string; heading?: number } = $props();
	const level = (n: number) => `h${Math.min(6, heading + n)}`;
	const href = (item: ExhibitItem) => `${base}/i/${item.accession}`;
	const spread = (points: { lat: number; lng: number }[]) => {
		const lats = points.map((p) => p.lat);
		const lngs = points.map((p) => p.lng);
		const size = Math.max(Math.max(...lats) - Math.min(...lats), (Math.max(...lngs) - Math.min(...lngs)) / 2, 0.002);
		const [midLat, midLng] = [(Math.max(...lats) + Math.min(...lats)) / 2, (Math.max(...lngs) + Math.min(...lngs)) / 2];
		return (p: { lat: number; lng: number }) => ({ x: 400 + ((p.lng - midLng) / size) * 300, y: 180 - ((p.lat - midLat) / size) * 300 });
	};
</script>

{#snippet title(text: string, n: number)}
	{#if text}<svelte:element this={level(n)} class="sw-heading">{text}</svelte:element>{/if}
{/snippet}

{#snippet picture(item: ExhibitItem, caption: string)}
	<figure class="sw-figure">
		{#if item.image}
			<a href={href(item)}><img src="{base}{filePath}{item.image.id}?size=web" width={item.image.width} height={item.image.height} alt={item.image.alt} loading="lazy" /></a>
		{/if}
		<figcaption><a href={href(item)}>{item.title}</a>{#if item.date_text}, {item.date_text}{/if}{#if caption}<span class="sw-caption">{caption}</span>{/if}<span class="sw-credit">{item.credit}</span></figcaption>
	</figure>
{/snippet}

<article class="sw-exhibit" data-look={exhibit.look}>
	<header class="sw-intro">
		<svelte:element this={level(0)} class="sw-title">{exhibit.title}</svelte:element>
		{#if exhibit.subtitle}<p class="sw-subtitle">{exhibit.subtitle}</p>{/if}
		{#if exhibit.summary}<p class="sw-summary">{exhibit.summary}</p>{/if}
	</header>
	{#each exhibit.blocks as block, index (index)}
		<section class="sw-block sw-{block.kind}" id={block.kind === 'section' ? block.anchor : undefined}>
			{#if block.kind === 'section'}
				{@render title(block.title, 1)}
				<Markdown blocks={renderMarkdown(block.body)} headings={false} />
			{:else if block.kind === 'text'}
				{@render title(block.title, 2)}
				<Markdown blocks={renderMarkdown(block.body)} headings={false} />
			{:else if block.kind === 'quote'}
				<blockquote><p>{block.body}</p><footer>{block.attribution}{#if block.item} <a href="{href(block.item)}{block.start !== null ? `?t=${block.start}` : ''}">{block.start !== null ? `Listen from ${formatTime(block.start * 1000)}` : block.item.title}</a>{/if}</footer></blockquote>
			{:else if block.kind === 'item'}
				{@render title(block.title, 2)}
				{@render picture(block.item.thing, block.item.caption)}
				<Markdown blocks={renderMarkdown(block.body)} headings={false} />
			{:else if block.kind === 'recording'}
				{@const media = block.item.thing.media}
				{@render title(block.title, 2)}
				{#if media}
					{#if media.type === 'video'}
						<video controls preload="metadata" src="{base}{filePath}{media.id}">{#if media.captions}<track kind="captions" src="{base}/i/{block.item.thing.accession}/captions/{media.id}" default />{/if}</video>
					{:else}
						<audio controls preload="metadata" src="{base}{filePath}{media.id}"></audio>
					{/if}
					<ol class="sw-lines">{#each media.lines as line, n (n)}<li><button type="button" class="sw-line" data-at={line.at}>{formatTime(line.at * 1000)}</button> <span>{#if line.speaker}<b>{line.speaker}</b> {/if}{line.text}</span></li>{/each}</ol>
				{/if}
				<p class="sw-credit">{block.item.thing.credit}</p>
			{:else if block.kind === 'map'}
				{@const points = block.places.filter((entry) => entry.thing.point)}
				{@render title(block.title, 2)}
				{#if points.length}
					{@const at = spread(points.map((entry) => entry.thing.point!))}
					<svg class="sw-map" viewBox="0 0 800 360" role="img" aria-label="Map: {points.map((entry) => entry.thing.name).join(', ')}">
						{#each points as entry (entry.thing.id)}
							{@const spot = at(entry.thing.point!)}
							<circle cx={spot.x} cy={spot.y} r={entry.thing.point!.approximate ? 26 : 7} class={entry.thing.point!.approximate ? 'sw-area' : 'sw-dot'} />
							<text x={spot.x + 14} y={spot.y - 10}>{entry.thing.name}</text>
						{/each}
					</svg>
				{/if}
				<ul class="sw-places">{#each block.places as entry (entry.thing.id)}<li><a href="{base}/p/{entry.thing.id}">{entry.thing.name}</a> {entry.caption || entry.thing.summary}</li>{/each}</ul>
			{:else}
				{@render title(block.title, 2)}
				<div class="sw-wall">{#each block.items as entry, n (n)}{@render picture(entry.thing, entry.caption)}{/each}</div>
			{/if}
		</section>
	{/each}
	<footer class="sw-from"><a href="{base}{exhibit.path}">{exhibit.archive}</a></footer>
</article>
