<script lang="ts">
	import type { Entry, ExhibitPlace, ShownExhibit } from '#lib/exhibit/types.ts';
	import type { MapSource } from '#lib/server/basemap.ts';
	import '#lib/exhibit/exhibit.css';
	import '#lib/exhibit/house.css';
	import { enhance } from '#lib/exhibit/enhance.js';
	import ExhibitMap from './ExhibitMap.svelte';
	import ExhibitView from '#lib/exhibit/ExhibitView.svelte';
	import Translated from './Translated.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	/** An exhibit on the archive's own pages: the shared view, its styles, and what it gains with JavaScript. */
	let { exhibit, filePath, roomPath, source = null }: { exhibit: ShownExhibit; filePath?: string; roomPath?: string; source?: MapSource | null } = $props();
	let holder: HTMLElement;

	$effect(() => {
		// Set up again if the page turns to a different exhibit.
		void exhibit;
		return enhance(holder, t);
	});
</script>

{#snippet translated()}<Translated of={[exhibit.title, exhibit.summary, ...exhibit.blocks.map((block) => block.body)]} />{/snippet}

{#snippet streets(places: Entry<ExhibitPlace>[])}{#if source}<ExhibitMap {places} {source} />{/if}{/snippet}

<div class="sw-house" bind:this={holder}><ExhibitView {exhibit} {filePath} {roomPath} map={source ? streets : undefined} note={translated} /></div>
