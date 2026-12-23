<script lang="ts">
	import type { Entry, ExhibitPlace } from '#lib/exhibit/types.ts';
	import type { MapSource } from '#lib/server/basemap.ts';
	import ArchiveMap from '#lib/map/ArchiveMap.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	/** The places of an exhibit on the archive's own street map. A place and its entry in the list beside it light up together. */
	let { places, source }: { places: Entry<ExhibitPlace>[]; source: MapSource } = $props();
	let holder: HTMLElement;
	let current = $state<string | null>(null);

	const points = $derived(places.flatMap(({ thing }, i) => (thing.point ? [{ id: thing.id, name: thing.name, n: i + 1, href: `/p/${encodeURIComponent(thing.id)}`, ...thing.point }] : [])));
	const entries = () => [...(holder.closest('.sw-places-body')?.querySelectorAll<HTMLElement>('.sw-place') ?? [])];

	$effect(() => {
		const list = holder.closest('.sw-places-body')?.querySelector('.sw-place-list');
		const look = (event: Event) => (current = (event.target as Element).closest<HTMLElement>('.sw-place')?.dataset.place ?? null);
		const leave = () => (current = null);
		list?.addEventListener('pointerover', look);
		list?.addEventListener('focusin', look);
		list?.addEventListener('pointerleave', leave);
		return () => {
			list?.removeEventListener('pointerover', look);
			list?.removeEventListener('focusin', look);
			list?.removeEventListener('pointerleave', leave);
		};
	});

	function choose(id: string) {
		current = id;
		const entry = entries().find((one) => one.dataset.place === id);
		entry?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
		entry?.querySelector('a')?.focus({ preventScroll: true });
		for (const one of entries()) one.classList.toggle('sw-on', one === entry);
	}
</script>

<div class="sw-streets" bind:this={holder}><ArchiveMap {points} {source} {current} height="100%" label={t('Places in this part of the exhibit')} onselect={choose} /></div>
