<script lang="ts">
	import { kindLabel } from '#lib/shared/vocab.ts';
	import Noted from './Noted.svelte';
	import { getSite, imageUrl, recordUrl } from './site.ts';
	import type { ExhibitItem } from './types.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	/** `first` is for a picture at the very top, which should not wait to load. */
	let { item, first = false }: { item: ExhibitItem; first?: boolean } = $props();
	const site = getSite();
</script>

{#if item.image}
	{const image = $derived(item.image)}
	<Noted note={item.content_note} what="picture">
		<a class="sw-picture" href={recordUrl(site, item)}>
			<img
				src={imageUrl(site, image)}
				alt={image.alt || item.title}
				width={image.width}
				height={image.height}
				loading={first ? 'eager' : 'lazy'}
				fetchpriority={first ? 'high' : undefined}
				decoding="async"
				crossorigin={site.base ? 'anonymous' : undefined}
			/>
		</a>
	</Noted>
{:else}
	<!-- With no picture to show, the item hangs as a catalog slip. Its label repeats the words. -->
	<div class="sw-slip" aria-hidden="true">
		<span class="sw-slip-kind">{t(kindLabel(item.kind))}</span>
		<span lang={t.own(item.title)} class="sw-slip-title">{item.title}</span>
	</div>
{/if}
