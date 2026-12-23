<script lang="ts">
	import { renderMarkdown, typeset } from '#lib/shared/markdown.ts';
	import { clock } from './layout.ts';
	import { getSite, recordUrl } from './site.ts';
	import Spans from './Spans.svelte';
	import type { ExhibitBlock } from './types.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { block }: { block: Extract<ExhibitBlock, { kind: 'quote' }> } = $props();
	const site = getSite();
	// The marks are set here, hung in the margin, so any typed around the whole quote are dropped.
	const words = $derived(renderMarkdown(block.body.trim().replace(/^["\u201c]([^"\u201c\u201d]*)["\u201d]$/, '$1')));
	const lines = $derived(words.flatMap((part) => ('c' in part ? [part.c] : [])));
</script>

<figure class={['sw-block sw-quote', block.layout === 'large' && 'sw-quote-large']}>
	<blockquote class="sw-said" cite={block.item ? recordUrl(site, block.item) : undefined}>
		{#each lines as line, index (index)}
			<p>{#if index === 0}<span class="sw-open">“</span>{/if}<Spans nodes={line} />{#if index === lines.length - 1}”{/if}</p>
		{/each}
	</blockquote>
	{#if block.attribution || block.item}
		<figcaption class="sw-label">
			{#if block.attribution}<p lang={t.own(block.attribution)} class="sw-label-title">{typeset(block.attribution)}</p>{/if}
			{#if block.item}
				<p class="sw-label-made">{t('From {title}', { title: [block.item.title, block.item.date_text].filter(Boolean).join(', ') })}</p>
				<p class="sw-label-link">
					{#if block.start !== null && block.item.media}
						<a href={recordUrl(site, block.item, block.start)}>{block.item.media.type === 'audio' ? t('Hear this said, at {time}', { time: clock(block.start) }) : t('See this said, at {time}', { time: clock(block.start) })}</a>
					{:else}
						<a href={recordUrl(site, block.item)}>{t('Full record')}{' '}<span class="sw-label-number">{block.item.accession}</span></a>
					{/if}
				</p>
			{/if}
		</figcaption>
	{/if}
</figure>
