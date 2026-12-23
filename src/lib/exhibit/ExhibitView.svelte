<script lang="ts">
	/**
	 * One exhibit, or one walking tour, whole. The archive's own page and other organizations' websites
	 * both show exactly this, so it runs on the server with nothing from a browser,
	 * holds no <style>, and names every class sw-something. Its looks are in
	 * exhibit.css, and what moves is in enhance.js.
	 */
	import type { Snippet } from 'svelte';
	import { typeset } from '#lib/shared/markdown.ts';
	import CompareBlock from './CompareBlock.svelte';
	import Figure from './Figure.svelte';
	import GalleryBlock from './GalleryBlock.svelte';
	import { ratio } from './layout.ts';
	import ItemBlock from './ItemBlock.svelte';
	import MapBlock from './MapBlock.svelte';
	import QuoteBlock from './QuoteBlock.svelte';
	import Recording from './Recording.svelte';
	import Rooms from './Rooms.svelte';
	import { setSite } from './site.ts';
	import TextBlock from './TextBlock.svelte';
	import TimelineBlock from './TimelineBlock.svelte';
	import type { Entry, ExhibitBlock, ExhibitPlace, ExhibitTour, ShownExhibit } from './types.ts';
	import Way from './Way.svelte';
	import Words from './Words.svelte';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let {
		exhibit,
		base = '',
		filePath = '/file/',
		heading = 1,
		roomPath,
		map,
		note
	}: { exhibit: ShownExhibit; base?: string; filePath?: string; heading?: 1 | 2; roomPath?: string; map?: Snippet<[Entry<ExhibitPlace>[]]>; note?: Snippet } = $props();

	setSite({
		get base() {
			return base.replace(/\/+$/, '');
		},
		get filePath() {
			return filePath;
		},
		get map() {
			return map;
		}
	});
	const home = $derived(base.replace(/\/+$/, ''));

	type Section = Extract<ExhibitBlock, { kind: 'section' }>;
	type Rest = Exclude<ExhibitBlock, Section>;
	/** What comes before the first section, then one room for each section. */
	const parts = $derived.by(() => {
		const lead: Rest[] = [];
		const rooms: { section: Section; blocks: Rest[] }[] = [];
		for (const block of exhibit.blocks) {
			if (block.kind === 'section') rooms.push({ section: block, blocks: [] });
			else (rooms.at(-1)?.blocks ?? lead).push(block);
		}
		return { lead, rooms };
	});
</script>

{#snippet show(blocks: Rest[], level: number)}
	{#each blocks as block, index (index)}
		{#if block.kind === 'text'}<TextBlock {block} {level} />
		{:else if block.kind === 'quote'}<QuoteBlock {block} />
		{:else if block.kind === 'item'}<ItemBlock {block} {level} />
		{:else if block.kind === 'gallery'}<GalleryBlock {block} {level} />
		{:else if block.kind === 'compare'}<CompareBlock {block} {level} />
		{:else if block.kind === 'recording'}<Recording {block} start={block.start} end={block.end} {level} />
		{:else if block.kind === 'map'}<MapBlock {block} {level} />
		{:else if block.kind === 'timeline'}<TimelineBlock {block} {level} />{/if}
	{/each}
{/snippet}

{#snippet onward(tour: ExhibitTour)}
	<p class="sw-walk">
		<a class="sw-walk-first" href="{home}{exhibit.path}"><span>{t('Open the full tour')}</span></a>
		{#if tour.walk}<a href="{home}{tour.walk}">{t('Walk it with your phone')}</a>{/if}
	</p>
{/snippet}

<article class={['sw-exhibit', exhibit.tour && 'sw-tour']} data-look={exhibit.look} data-part={exhibit.tour ? 'Stop' : undefined} aria-label={exhibit.title}>
	<div class="sw-in">
		<header class={['sw-opening', exhibit.cover?.image && `sw-opening-pictured sw-opening-${ratio(exhibit.cover) >= 1.3 ? 'broad' : 'tall'}`]} data-set>
			<svelte:element this={`h${heading}`} lang={t.own(exhibit.title)} class="sw-title">{typeset(exhibit.title)}</svelte:element>
			<div class="sw-opening-words">
				{#if exhibit.subtitle}<p lang={t.own(exhibit.subtitle)} class="sw-subtitle">{typeset(exhibit.subtitle)}</p>{/if}
				{#if exhibit.summary}<p lang={t.own(exhibit.summary)} class="sw-summary">{typeset(exhibit.summary)}</p>{/if}
				{@render note?.()}
				{#if exhibit.tour}
					<p class="sw-part">{exhibit.tour.facts}</p>
					{#if exhibit.tour.care}<p class="sw-part"><strong>{t('Before you go.')}</strong> <span lang={t.own(exhibit.tour.care)}>{typeset(exhibit.tour.care)}</span></p>{/if}
					{@render onward(exhibit.tour)}
				{/if}
				{#if exhibit.room}<p class="sw-walk"><a href={roomPath ?? `${home}${exhibit.path}/room`}>{t('Walk through this exhibit')}</a></p>{/if}
			</div>
			{#if exhibit.cover?.image}<Figure entry={{ thing: exhibit.cover, caption: '' }} first />{/if}
			{#if !exhibit.tour}<Rooms rooms={parts.rooms.map(({ section }) => section)} />{/if}
		</header>
		{#if exhibit.tour && exhibit.tour.stops.length}<Way tour={exhibit.tour} />{/if}

		{@render show(parts.lead, heading + 1)}

		{#each parts.rooms as { section, blocks } (section.anchor)}
			<section class="sw-room" id={section.anchor} aria-labelledby="{section.anchor}-title">
				<div class={['sw-block sw-room-head', section.stop && 'sw-stop-head', section.layout === 'cover' && section.cover?.image && 'sw-room-pictured']} data-set>
					{#if section.stop}<p class="sw-stop-n"><span class="sw-unseen">{t('Stop')} </span>{section.stop.n}</p>{/if}
					<svelte:element this={`h${heading + 1}`} lang={t.own(section.title)} class="sw-room-title" id="{section.anchor}-title">{typeset(section.title)}</svelte:element>
					{#if section.stop && (section.stop.place || section.stop.landmark)}
						<p class="sw-stop-place">
							{#if section.stop.place}<a href="{home}/p/{encodeURIComponent(section.stop.place.id)}">{section.stop.place.name}</a>{/if}
							{#if section.stop.landmark}<span lang={t.own(section.stop.landmark)}>{typeset(section.stop.landmark)}</span>{/if}
						</p>
					{/if}
					{#if section.body}<div class="sw-words sw-room-words"><Words source={section.body} level={heading + 2} /></div>{/if}
					{#if section.layout === 'cover' && section.cover?.image}<Figure entry={{ thing: section.cover, caption: '' }} />{/if}
				</div>
				{@render show(blocks, heading + 2)}
			</section>
		{/each}

		<footer class="sw-block sw-credits">
			{#if exhibit.credits}
				<svelte:element this={`h${heading + 1}`} class="sw-heading">{t('Credits')}</svelte:element>
				<div class="sw-words"><Words source={exhibit.credits} level={heading + 2} /></div>
			{/if}
			{#if exhibit.tour}{@render onward(exhibit.tour)}{/if}
			<p class="sw-kept">
				{#if home}
					{#if exhibit.tour}
						<T of={'This tour is kept by <a>{archive}</a>.'} values={{ archive: exhibit.archive }}>{#snippet a(words)}<a href="{home}{exhibit.path}">{words}</a>{/snippet}</T>
					{:else}
						<T of={'This exhibit is kept by <a>{archive}</a>.'} values={{ archive: exhibit.archive }}>{#snippet a(words)}<a href="{home}{exhibit.path}">{words}</a>{/snippet}</T>
					{/if}
				{:else if exhibit.collection.slug}
					<T of={'Everything here is from <a>{title}</a>, kept by {archive}.'} values={{ title: exhibit.collection.title, archive: exhibit.archive }}>{#snippet a(words)}<a href="/c/{exhibit.collection.slug}">{words}</a>{/snippet}</T>
				{/if}
			</p>
		</footer>
	</div>
</article>
