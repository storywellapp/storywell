<script lang="ts">
	/** The way from stop to stop: found along the streets, pulled into place by hand, and kept. */
	import { untrack } from 'svelte';
	import type { Map as GLMap } from 'maplibre-gl';
	import { invalidateAll } from '$app/navigation';
	import ArchiveMap, { type MapPoint } from '#lib/map/ArchiveMap.svelte';
	import Grips, { type Grip } from '#lib/map/Grips.svelte';
	import type { MapSource } from '#lib/server/basemap.ts';
	import type { DeskRoute } from '#lib/server/routes.ts';
	import { describeDistance } from '#lib/shared/geo.ts';
	import { apart, layRoute, measure, network, spotAt, straightLeg, streetLeg, waysFrom, type Leg, type Network, type Spot } from '#lib/shared/route.ts';
	import { boxAround } from '#lib/shared/streets.ts';

	let { tour, way, source, names, dirty }: { tour: string; way: DeskRoute; source: MapSource | null; names: Map<string, string>; dirty: boolean } = $props();

	let legs = $state.raw<Leg[]>([]);
	let net = $state.raw<Network | null>(null);
	let map = $state.raw<GLMap | null>(null);
	let trial = $state.raw<{ at: number; id: string; spot: Spot; leg: Leg } | null>(null);
	let busy = $state('');
	let problem = $state('');
	let good = $state('');
	let changed = $state(false);

	$effect.pre(() => {
		const next = way.legs;
		untrack(() => {
			legs = next;
			trial = null;
			changed = false;
			if (!next.length) net = null;
		});
	});

	const shown = $derived(trial ? legs.map((leg, i) => (i === trial!.at ? trial!.leg : leg)) : legs);
	const laid = $derived(layRoute(shown));
	const points: MapPoint[] = $derived(way.points.map((point, i) => ({ ...point, id: `${point.id}-${i}`, approximate: false, name: names.get(point.id) ?? '', n: i + 1 })));
	const total = $derived(laid.legs.reduce((sum, leg) => ({ meters: sum.meters + leg.meters, minutes: sum.minutes + leg.minutes }), { meters: 0, minutes: 0 }));

	/** The leg cut at each place it was pulled to. */
	function stretches({ line, via }: Leg): Spot[][] {
		const cuts = [0];
		for (const spot of via) {
			const from = cuts.at(-1)!;
			let best = from;
			for (let i = from; i < line.length; i++) if (apart(line[i], spot) < apart(line[best], spot)) best = i;
			cuts.push(best);
		}
		cuts.push(line.length - 1);
		return cuts.slice(1).map((to, i) => line.slice(cuts[i], to + 1));
	}
	const grips: Grip[] = $derived.by(() => {
		const found = legs.flatMap((leg, i): Grip[] => {
			if (leg.straight) return [];
			const name = `the way from ${i + 1} to ${i + 2}`;
			return [
				...leg.via.map((spot, j): Grip => ({ id: `${i}-bend-${j}`, spot, look: 'bend', label: `Move this bend in ${name}. Press Delete to take it out` })),
				...stretches(leg).flatMap((line, j): Grip[] => {
					const steps = measure(line);
					const long = steps.at(-1) ?? 0;
					return long < 40 ? [] : [{ id: `${i}-add-${j}`, spot: spotAt(line, steps, long / 2), look: 'add', label: `Pull ${name} another way` }];
				})
			];
		});
		return trial ? found.map((grip) => (grip.id === trial!.id ? { ...grip, spot: trial!.spot } : grip)) : found;
	});

	function pull(id: string, spot: Spot, done: boolean) {
		if (!net) return;
		const [leg, kind, at] = id.split('-');
		const i = Number(leg);
		const via = [...legs[i].via];
		via.splice(Number(at), kind === 'bend' ? 1 : 0, spot);
		if (via.length > 12) return;
		const next = streetLeg(net, way.points[i], way.points[i + 1], via);
		// Where no street leads, the way stays as it was.
		if (next.straight) return void (done && (trial = null));
		if (done) {
			put(i, next);
			trial = null;
		} else trial = { at: i, id, spot, leg: next };
	}
	function put(i: number, leg: Leg) {
		legs = legs.map((old, j) => (j === i ? leg : old));
		changed = true;
		good = '';
	}
	function straighten(id: string) {
		const [leg, kind, at] = id.split('-');
		if (!net || kind !== 'bend') return;
		const i = Number(leg);
		put(i, streetLeg(net, way.points[i], way.points[i + 1], legs[i].via.filter((_, j) => j !== Number(at))));
	}

	/** Reads the streets off the kept map. */
	async function streets(from: MapSource): Promise<Network | string> {
		const box = boxAround(way.points);
		if (!box) return 'These stops are too far apart to find a way on foot. It works for stops within about five miles of each other.';
		const [{ holdMap }, { thingsOn }] = await Promise.all([import('#lib/map/held.ts'), import('#lib/map/squares.ts')]);
		const ways = waysFrom(await thingsOn(holdMap(from.url), box), box);
		return ways ? network(ways) : 'The map shows no streets around these stops.';
	}
	/** Parts that were never drawn, or with `all` every part, follow the streets. */
	async function find(all: boolean) {
		busy = 'find';
		problem = good = '';
		try {
			const ready = net ?? (await streets(source!));
			if (typeof ready === 'string') return void (problem = ready);
			net = ready;
			const kept = way.drawnAt !== null;
			let made = 0;
			legs = legs.map((leg, i) => {
				const never = leg.straight && (!kept || way.missing > 0);
				if (!all && !never) return leg;
				made++;
				return streetLeg(ready, way.points[i], way.points[i + 1]);
			});
			if (made) changed = true;
			if (made && legs.some((leg) => leg.straight)) problem = 'No street on this map joins some of the stops, so those parts are straight lines. If a stop is new, get the map again first.';
		} catch {
			problem = 'The connection was lost. Nothing was changed. Please try again.';
		} finally {
			busy = '';
		}
	}
	async function save() {
		busy = 'save';
		problem = good = '';
		try {
			const response = await fetch(`/desk/api/route/${tour}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ legs }) });
			const answer = (await response.json().catch(() => ({}))) as { ok?: boolean; reason?: string; movedToReview?: boolean };
			if (!answer.ok) problem = answer.reason ?? 'That did not work. Nothing was saved. Please try again.';
			else {
				await invalidateAll();
				good = answer.movedToReview ? 'The way is saved. The tour is waiting for review again, because visitors would see the change.' : 'The way is saved.';
			}
		} catch {
			problem = 'The connection was lost. Nothing was saved. Please try again.';
		}
		busy = '';
	}
</script>

<svelte:window onbeforeunload={(event) => changed && event.preventDefault()} />

<div class="card">
	{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
	{#if good}<p class="notice good" role="status">{good}</p>{/if}
	{#if way.points.length < 2}
		<p class="muted">The way can be drawn once two stops are published with their exact spot shown.</p>
	{:else}
		{#if way.drawnAt !== null && way.missing && !changed}
			<p class="notice">{way.missing} {way.missing === 1 ? 'part goes' : 'parts go'} straight from stop to stop, because the stops changed after the way was drawn.</p>
		{/if}
		{#if net && source}
			<div class="map">
				<ArchiveMap {points} {source} route={laid.route} walked={1} height={480} names={false} label="The way from stop to stop" onready={(ready) => (map = ready)} />
				{#if map}<Grips {map} {grips} onmove={pull} onremove={straighten} />{/if}
			</div>
			{#if map}<p class="hint">Drag a small circle to pull the way along another street. Come closer on the map to see more of them. Press a circle twice to let go of a bend.</p>{/if}
		{/if}
		<ol class="parts">
			{#each laid.legs as leg, i (i)}
				<li>
					<span class="which">{i + 1} to {i + 2}</span>
					<span class="long">{describeDistance(leg.meters)}{leg.straight ? ' in a straight line' : `, ${leg.minutes} ${leg.minutes === 1 ? 'minute' : 'minutes'}`}</span>
					{#if net}
						{#if leg.straight}<button type="button" class="link-btn" onclick={() => put(i, streetLeg(net!, way.points[i], way.points[i + 1]))}>Follow the streets</button>
						{:else}<button type="button" class="link-btn" onclick={() => put(i, straightLeg(way.points[i], way.points[i + 1]))}>Straight line</button>{/if}
					{/if}
				</li>
			{/each}
		</ol>
		<p class="muted small total">{describeDistance(total.meters)} in all, about {total.minutes} minutes of easy walking without the stops.</p>
		<div class="row">
			{#if changed}
				<button type="button" class="btn" disabled={Boolean(busy) || dirty} onclick={save}>{busy === 'save' ? 'Saving…' : 'Save the way'}</button>
				<button type="button" class="link-btn" onclick={() => { legs = way.legs; trial = null; changed = false; }}>Undo the changes</button>
			{:else if !net}
				<button type="button" class={['btn', { quiet: way.drawnAt !== null && !way.missing }]} disabled={Boolean(busy) || dirty || !source} onclick={() => find(false)}>{busy ? 'Looking at the streets…' : way.drawnAt === null || way.missing ? 'Find the way along the streets' : 'Change the way'}</button>
			{/if}
			{#if net}<button type="button" class="link-btn" disabled={Boolean(busy)} onclick={() => find(true)}>Start again from the streets</button>{/if}
			{#if !source}<span class="muted small">Get the map above first. The way is found on it.</span>
			{:else if dirty}<span class="muted small">Save the tour first.</span>{/if}
		</div>
	{/if}
	<p class="hint">The way is found on the map your archive keeps, so nobody else is asked. Only stops that visitors can see at their exact spot are joined. Look at the way before you publish it: a map does not know about a locked gate or a road without a sidewalk.</p>
</div>

<style>
	.card {
		display: grid;
		gap: 0.75rem;
		margin: 0.75rem 0 1.5rem;
	}
	.card p {
		margin: 0;
	}
	.parts {
		display: grid;
		gap: 0;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.parts li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 1rem;
		min-height: 44px;
		border-bottom: 1px solid var(--rule);
	}
	.which {
		min-width: 4rem;
		font-weight: 600;
	}
	.long {
		flex: 1;
		color: var(--ink-2);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1rem;
	}
</style>
