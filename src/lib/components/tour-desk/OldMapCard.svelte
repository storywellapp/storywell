<script lang="ts">
	/** Lays an old map or plan from the archive over today's streets. */
	import type { Map as GLMap } from 'maplibre-gl';
	import { invalidateAll } from '$app/navigation';
	import ItemPicker from '#lib/components/exhibit-desk/ItemPicker.svelte';
	import ArchiveMap, { type MapPoint } from '#lib/map/ArchiveMap.svelte';
	import Grips, { type Grip } from '#lib/map/Grips.svelte';
	import type { MapSource } from '#lib/server/basemap.ts';
	import type { DeskOldMap } from '#lib/server/old-maps.ts';
	import { cornersAround, cornersFrom, middle, MOST_PAIRS, readCorners, shift, type Corners, type Pair } from '#lib/shared/lay.ts';
	import type { Spot } from '#lib/shared/route.ts';

	let { overlays, source, points, collection, tour = null }: { overlays: DeskOldMap[]; source: MapSource | null; points: MapPoint[]; collection: string; tour?: string | null } = $props();

	interface Work {
		id: string | null;
		accession: string;
		title: string;
		src: string;
		aspect: number;
		corners: Corners;
		pairs: Pair[];
		opacity: number;
	}
	let work = $state.raw<Work | null>(null);
	let way = $state<'corners' | 'pairs'>('corners');
	/** A spot chosen on the old map, waiting for the same spot on the streets. */
	let waiting = $state.raw<[number, number] | null>(null);
	let map = $state.raw<GLMap | null>(null);
	let busy = $state(false);
	let problem = $state('');
	let good = $state('');
	let view = $state.raw<ArchiveMap>();
	let picker: ItemPicker;

	const address = $derived(`/desk/api/old-map/${collection}`);
	const mine = $derived(overlays.filter((one) => !tour || !one.whole));
	const shared = $derived(tour ? overlays.filter((one) => one.whole) : []);
	const overlay = $derived(work && { src: work.src, corners: work.corners, opacity: way === 'pairs' ? Math.min(work.opacity, 0.5) : Math.max(0.15, work.opacity) });
	const CORNERS = ['top left', 'top right', 'bottom right', 'bottom left'];
	const grips: Grip[] = $derived.by(() => {
		if (!work) return [];
		if (way === 'pairs') return work.pairs.map(({ spot }, i) => ({ id: `pair-${i}`, spot, look: 'pair', text: String(i + 1), label: `Spot ${i + 1} on today’s streets. Drag to move it` }));
		return [
			...work.corners.map((spot, i): Grip => ({ id: `corner-${i}`, spot, look: 'corner', label: `Move the ${CORNERS[i]} corner` })),
			{ id: 'middle', spot: middle(work.corners), look: 'middle', text: '✥', label: 'Move the whole map' }
		];
	});

	/** The width and height of a picture, from the picture itself when nobody wrote them down. */
	const shape = (src: string, width: number | null, height: number | null) =>
		width && height
			? Promise.resolve(width / height)
			: new Promise<number>((resolve, reject) => {
					const image = new Image();
					image.onload = () => resolve(image.naturalWidth / image.naturalHeight);
					image.onerror = () => reject(new Error('no picture'));
					image.src = src;
				});

	async function add() {
		const [item] = await picker.choose({ title: 'Which old map or plan?', most: 1, only: 'pictures' });
		if (!item) return;
		problem = good = '';
		try {
			const response = await fetch(`${address}?item=${encodeURIComponent(item.accession)}`);
			const image = response.ok ? ((await response.json()) as { id: string; width: number | null; height: number | null } | null) : null;
			if (!image) return void (problem = 'That item has no picture that can be shown.');
			const src = `/file/${image.id}/picture?size=web`;
			const aspect = await shape(src, image.width, image.height);
			const lngs = points.map(({ lng }) => lng);
			const lats = points.map(({ lat }) => lat);
			const center: Spot = [(Math.min(...lngs) + Math.max(...lngs)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2];
			const wide = Math.min(1, Math.max(0.006, (Math.max(...lngs) - Math.min(...lngs)) * 1.15));
			work = { id: null, accession: item.accession, title: item.title, src, aspect, corners: cornersAround(center, wide, aspect), pairs: [], opacity: 0.8 };
			way = 'corners';
		} catch {
			problem = 'The picture could not be opened. Please try again.';
		}
	}
	async function change(one: DeskOldMap) {
		problem = good = '';
		try {
			work = { id: one.id, accession: one.accession, title: one.title, src: one.src, aspect: await shape(one.src, one.width, one.height), corners: one.corners, pairs: one.pairs, opacity: one.opacity };
			way = one.pairs.length ? 'pairs' : 'corners';
		} catch {
			problem = 'The picture could not be opened. Please try again.';
		}
	}
	function match(pairs: Pair[]) {
		if (!work) return;
		const corners = cornersFrom(pairs, work.aspect);
		problem = pairs.length > 1 && !corners ? 'These spots do not fit together. Check that each number is the same spot on both.' : '';
		work = { ...work, pairs, corners: corners ?? work.corners };
	}
	function move(id: string, spot: Spot) {
		if (!work) return;
		const [kind, at] = id.split('-');
		if (kind === 'pair') return match(work.pairs.map((pair, i) => (i === Number(at) ? { ...pair, spot } : pair)));
		const corners = kind === 'middle' ? shift(work.corners, middle(work.corners), spot) : (work.corners.map((corner, i) => (i === Number(at) ? spot : corner)) as Corners);
		// Matched spots no longer hold once the corners are moved by hand.
		if (readCorners(corners)) work = { ...work, corners, pairs: [] };
	}
	function onPicture(event: MouseEvent) {
		if (!work || work.pairs.length >= MOST_PAIRS) return;
		const frame = (event.currentTarget as HTMLElement).getBoundingClientRect();
		waiting = [(event.clientX - frame.left) / frame.width, (event.clientY - frame.top) / frame.height];
	}
	// The map has half the room beside the picture, so everything is brought back into view.
	$effect(() => {
		void way;
		if (!map) return;
		const soon = setTimeout(() => view?.fit({ duration: 0 }), 80);
		return () => clearTimeout(soon);
	});
	$effect(() => {
		if (!map || way !== 'pairs') return;
		const mapNow = map;
		const press = ({ lngLat }: { lngLat: { lng: number; lat: number } }) => {
			if (!waiting || !work) return;
			match([...work.pairs, { at: waiting, spot: [lngLat.lng, lngLat.lat] }]);
			waiting = null;
		};
		mapNow.on('click', press);
		return () => void mapNow.off('click', press);
	});

	async function send(body: Record<string, unknown>, done: string) {
		busy = true;
		problem = good = '';
		try {
			const response = await fetch(address, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tour, ...body }) });
			const answer = (await response.json().catch(() => ({}))) as { ok?: boolean; reason?: string; movedToReview?: boolean };
			if (!answer.ok) problem = answer.reason ?? 'That did not work. Nothing was changed. Please try again.';
			else {
				await invalidateAll();
				close();
				good = answer.movedToReview ? `${done} The tour is waiting for review again, because visitors would see the change.` : done;
			}
		} catch {
			problem = 'The connection was lost. Nothing was saved. Please try again.';
		}
		busy = false;
	}
	const save = () => work && send({ id: work.id, item: work.accession, corners: work.corners, pairs: work.pairs, opacity: work.opacity }, 'The old map is in place.');
	function close() {
		work = null;
		map = null;
		waiting = null;
	}
</script>

<div class="card">
	{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
	{#if good}<p class="notice good" role="status">{good}</p>{/if}
	{#if !source}
		<p class="muted">Get the map above first. Then an old map or plan from the archive can lie on top of it.</p>
	{:else if work}
		<div class="head"><strong>{work.title}</strong> <span class="muted small">{work.accession}</span></div>
		<div class="row" role="group" aria-label="How to line it up">
			<button type="button" class="chip" aria-pressed={way === 'corners'} onclick={() => ((way = 'corners'), (waiting = null))}>Drag the corners</button>
			<button type="button" class="chip" aria-pressed={way === 'pairs'} onclick={() => (way = 'pairs')}>Match the same spots</button>
		</div>
		<div class={['bench', { two: way === 'pairs' }]}>
			{#if way === 'pairs'}
				<div class="paper">
					<button type="button" class="picture" onclick={onPicture} aria-label="The old map. Press a spot that is still there today"><img src={work.src} alt="" /></button>
					{#each work.pairs as pair, i (i)}<button type="button" class="mark" style:left="{pair.at[0] * 100}%" style:top="{pair.at[1] * 100}%" title="Take spot {i + 1} away" aria-label="Take spot {i + 1} away" onclick={() => match(work!.pairs.filter((_, j) => j !== i))}>{i + 1}</button>{/each}
					{#if waiting}<span class="mark next" style:left="{waiting[0] * 100}%" style:top="{waiting[1] * 100}%">{work.pairs.length + 1}</span>{/if}
				</div>
			{/if}
			<div class="under">
				<ArchiveMap bind:this={view} {points} {source} {overlay} height={480} names={false} label="The old map on today’s streets" onready={(ready) => (map = ready)} />
				{#if map}<Grips {map} {grips} onmove={move} />{/if}
			</div>
		</div>
		<p class="hint" role="status">
			{#if way === 'corners'}Drag the four corners until the streets on the old map lie on today’s. The round handle moves it all.
			{:else if waiting}Now press the same spot on today’s streets.
			{:else if work.pairs.length >= MOST_PAIRS}Four spots are matched. Drag a number on today’s streets to correct it, or press one on the old map to take it away.
			{:else}Press a spot on the old map that is still there today, such as a street corner. {work.pairs.length < 2 ? 'Two spots are enough to begin.' : 'One or two more, far apart, make it more exact.'}{/if}
		</p>
		<div class="field sheer"><label for="sheer-{collection}">How strongly the old map shows at first</label><input id="sheer-{collection}" type="range" min="0" max="1" step="0.05" value={work.opacity} oninput={(event) => (work = { ...work!, opacity: Number(event.currentTarget.value) })} /></div>
		<div class="row">
			<button type="button" class="btn" disabled={busy} onclick={save}>{busy ? 'Saving…' : 'Save the old map'}</button>
			<button type="button" class="link-btn" onclick={close}>Cancel</button>
		</div>
	{:else}
		{#if mine.length}
			<ul class="list">
				{#each mine as one (one.id)}
					<li>
						<img src={one.src} alt="" loading="lazy" />
						<span class="what"><strong>{one.title}</strong><span class="muted small">{one.date || one.accession}</span></span>
						<button type="button" class="link-btn" onclick={() => change(one)}>Move it</button>
						<button type="button" class="link-btn" disabled={busy} onclick={() => confirm('Take this old map off the streets? The item stays in the archive.') && send({ remove: one.id }, 'The old map is off the streets. The item is still in the archive.')}>Take it off</button>
					</li>
				{/each}
			</ul>
		{/if}
		<div class="row"><button type="button" class="btn quiet" disabled={!points.length} onclick={add}>Lay an old map over the streets</button></div>
		{#if shared.length}<p class="muted small">Also on this tour, from the map of all places: {shared.map((one) => one.title).join('; ')}.</p>{/if}
	{/if}
	<p class="hint">Any map or plan in the archive can lie on today’s streets. Visitors slide between then and now. Only people who may see the item get it. If the item is closed or withdrawn, it is gone from here too.</p>
</div>
<ItemPicker bind:this={picker!} {address} />

<style>
	.card {
		display: grid;
		gap: 0.75rem;
		margin: 0.75rem 0 1.5rem;
	}
	.card p {
		margin: 0;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1rem;
	}
	.bench {
		display: grid;
		gap: 0.75rem;
	}
	.bench.two {
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr));
		align-items: start;
	}
	.paper {
		position: relative;
	}
	.picture {
		display: block;
		width: 100%;
		padding: 0;
		border: 0;
		background: none;
		cursor: crosshair;
	}
	.picture img {
		display: block;
		width: 100%;
		border-radius: 10px;
	}
	.mark {
		position: absolute;
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		margin: -14px 0 0 -14px;
		padding: 0;
		border: 2px solid var(--raised);
		border-radius: 50%;
		background: var(--accent-text);
		color: var(--raised);
		font: 700 0.8rem/1 var(--sans);
		box-shadow: 0 1px 4px rgb(20 22 26 / 35%);
	}
	.next {
		background: var(--ink);
		pointer-events: none;
	}
	.list {
		display: grid;
		gap: 0.5rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.list li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1rem;
	}
	.list img {
		width: 56px;
		height: 56px;
		border-radius: 6px;
		object-fit: cover;
	}
	.what {
		display: grid;
		flex: 1 1 10rem;
	}
	.sheer {
		margin: 0;
	}
	.sheer input {
		max-width: 20rem;
		accent-color: var(--accent-text);
	}
</style>
