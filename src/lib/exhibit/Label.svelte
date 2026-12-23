<script lang="ts">
	/**
	 * The label beside an object on a museum wall: what it is, who made it, when, and
	 * who it came from. `shared` is for a credit that is printed once for the whole
	 * wall. It stays in the label, unseen, for when the picture is looked at alone.
	 */
	import { inline } from '#lib/shared/markdown.ts';
	import Spans from './Spans.svelte';
	import { getSite, recordUrl } from './site.ts';
	import type { Entry, ExhibitItem } from './types.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { entry, tag = 'figcaption', seconds = null, shared = false }: { entry: Entry<ExhibitItem>; tag?: 'figcaption' | 'div'; seconds?: number | null; shared?: boolean } = $props();
	const site = getSite();
	const item = $derived(entry.thing);
	const made = $derived([item.creator, item.date_text].filter(Boolean).join(', '));
	const more = $derived(item.media ? (item.media.type === 'audio' ? t('Full record and recording') : t('Full record and film')) : t('Full record'));
</script>

<svelte:element this={tag} class="sw-label">
	<p lang={t.own(item.title)} class="sw-label-title">{item.title}</p>
	{#if made}<p class="sw-label-made">{made}</p>{/if}
	{#if entry.caption}<p lang={t.own(entry.caption)} class="sw-label-caption"><Spans nodes={inline(entry.caption)} /></p>{/if}
	{#if item.credit}<p lang={t.own(item.credit)} class={['sw-label-credit', shared && 'sw-label-shared']}>{item.credit}</p>{/if}
	<p class="sw-label-link"><a href={recordUrl(site, item, seconds)}>{more}{' '}<span class="sw-label-number">{item.accession}</span></a></p>
</svelte:element>
