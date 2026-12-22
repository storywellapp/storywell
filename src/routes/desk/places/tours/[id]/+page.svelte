<script lang="ts">
	import type { PageProps } from './$types';
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import Approve from '#lib/components/Approve.svelte';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import PlaceMap from '#lib/components/PlaceMap.svelte';
	import { formatTime, parseTime } from '#lib/shared/transcript.ts';

	let { data, form }: PageProps = $props();
	const tour = $derived(data.tour);
	const STATUS: Record<string, string> = { draft: 'Draft', review: 'Waiting for review', published: 'Published' };

	interface Stop {
		key: number;
		place_id: string;
		title: string;
		body: string;
		accession: string;
		at: number | null;
	}
	let nextKey = 0;
	const fresh = () => data.stops.map((stop) => ({ ...stop, key: nextKey++ }) as Stop);
	// svelte-ignore state_referenced_locally
	let stops = $state<Stop[]>(fresh());
	// svelte-ignore state_referenced_locally
	let access = $state(data.tour.access);
	let saved = $state('');
	const serialize = () => JSON.stringify(stops.map(({ key: _key, ...rest }) => rest));
	$effect.pre(() => {
		void data.stops;
		untrack(() => {
			stops = fresh();
			access = data.tour.access;
			saved = serialize();
		});
	});
	const dirty = $derived(serialize() !== saved);
	const placeById = $derived(new Map(data.places.map((place) => [place.id, place])));
	const itemKind = (accession: string) => data.items.find((item) => item.accession === accession.trim())?.kind;
	const mapped = $derived(
		stops
			.map((stop, index) => ({ stop, place: placeById.get(stop.place_id), n: index + 1 }))
			.filter(({ place }) => place && place.lat !== null && place.precision !== 'hidden')
			.map(({ place, n }) => ({ id: `${place!.id}-${n}`, name: place!.name, lat: place!.lat!, lng: place!.lng!, approximate: place!.precision === 'approximate', n }))
	);
	const unpublished = $derived(stops.filter((stop) => placeById.get(stop.place_id)?.status !== 'published').length);

	function add() {
		stops.push({ key: nextKey++, place_id: data.places[0]?.id ?? '', title: '', body: '', accession: '', at: null });
	}
	function move(index: number, by: number) {
		const target = index + by;
		if (target < 0 || target >= stops.length) return;
		const [stop] = stops.splice(index, 1);
		stops.splice(target, 0, stop);
	}
	function setTime(stop: Stop, value: string) {
		const ms = value.trim() ? parseTime(value) : null;
		stop.at = ms === null ? null : Math.floor(ms / 1000);
	}
	const keep = () => ({ update }: { update: (options: { reset: boolean }) => Promise<void> }) => update({ reset: false });
</script>

<svelte:window onbeforeunload={(event) => dirty && event.preventDefault()} />
<svelte:head><title>{tour.title} · Tours · Desk</title></svelte:head>
<datalist id="items">{#each data.items as item (item.accession)}<option value={item.accession}>{item.title}</option>{/each}</datalist>

<div class="spread top">
	<p class="number"><a href="/desk/places?tab=tours">Tours</a> · {STATUS[tour.status]}</p>
	<div class="row">
		<HelpLink topic="walking-tours" />
		<a class="btn quiet" href="/c/{data.collectionSlug}/tours/{tour.slug}">{tour.status === 'published' ? 'Open the tour' : 'Preview'}</a>
	</div>
</div>

{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}
{#if form?.movedToReview}<p class="notice">This tour has gone back for review, and it is hidden until a second steward approves the change.</p>{:else if form?.saved}<p class="notice good" role="status">Saved.</p>{/if}

<h1 class="visually-hidden">Tour: {tour.title}</h1>
<form method="POST" action="?/save" use:enhance={keep} class="editor">
	<input type="hidden" name="stops" value={serialize()} />
	<input class="headline" name="title" type="text" value={tour.title} aria-label="Title" required />
	<div class="field"><label for="summary">What the walk is about</label><textarea id="summary" name="summary" rows="2">{tour.summary}</textarea></div>
	<div class="pair">
		<div class="field"><label for="length">How long it takes</label><input id="length" name="length_note" type="text" value={tour.length_note} placeholder="About 40 minutes, a mile and a half" /></div>
		<div class="field"><label for="slug">Address</label><input id="slug" name="slug" type="text" value={tour.slug} /><span class="hint">/c/{data.collectionSlug}/tours/{tour.slug}</span></div>
	</div>
	<div class="field"><label for="care">A note for walkers</label><textarea id="care" name="care_note" rows="2" placeholder="The river path is unpaved. Stop 4 is a cemetery: please keep to the path and keep voices low.">{tour.care_note}</textarea><span class="hint">Access, the ground, and anything walkers should respect along the way.</span></div>
	<fieldset class="who">
		<legend class="field-label">Who can take it</legend>
		<label class="check"><input type="radio" name="access" value="public" bind:group={access} /> <span>Anyone</span></label>
		<label class="check"><input type="radio" name="access" value="circle" bind:group={access} /> <span>A circle</span></label>
		<label class="check"><input type="radio" name="access" value="stewards" bind:group={access} /> <span>Stewards only</span></label>
		{#if access === 'circle'}<select name="circle" aria-label="Circle">{#each data.circles as circle (circle.id)}<option value={circle.id} selected={circle.id === tour.circle_id}>{circle.name}</option>{/each}</select>{/if}
	</fieldset>

	{#if mapped.length}
		<div class="map"><PlaceMap points={mapped} route height={300} label="The route" /></div>
	{/if}

	<h2>Stops</h2>
	{#if unpublished}<p class="muted small">{unpublished} {unpublished === 1 ? 'stop is at a place' : 'stops are at places'} not yet published. Visitors will not see {unpublished === 1 ? 'it' : 'them'} until {unpublished === 1 ? 'it is' : 'they are'}.</p>{/if}
	<ol class="stops">
		{#each stops as stop, index (stop.key)}
			<li class="stop">
				<div class="stop-head">
					<span class="n number">{index + 1}</span>
					<select bind:value={stop.place_id} aria-label="Place">{#each data.places as place (place.id)}<option value={place.id}>{place.name}{place.precision === 'hidden' ? ' (not on maps)' : ''}</option>{/each}</select>
					<span class="controls">
						<button type="button" class="icon" onclick={() => move(index, -1)} disabled={index === 0} aria-label="Move up">↑</button>
						<button type="button" class="icon" onclick={() => move(index, 1)} disabled={index === stops.length - 1} aria-label="Move down">↓</button>
						<button type="button" class="icon" onclick={() => stops.splice(index, 1)} aria-label="Remove this stop">×</button>
					</span>
				</div>
				<div class="field"><label for="st-{stop.key}">Title at this stop <span class="muted">(optional)</span></label><input id="st-{stop.key}" type="text" bind:value={stop.title} placeholder={placeById.get(stop.place_id)?.name} /></div>
				<div class="field"><label for="sb-{stop.key}">What to say here</label><textarea id="sb-{stop.key}" rows="4" bind:value={stop.body}></textarea></div>
				<div class="pair">
					<div class="field"><label for="si-{stop.key}">Show an item <span class="muted">(optional)</span></label><input id="si-{stop.key}" type="text" list="items" bind:value={stop.accession} placeholder="HS-0011" /></div>
					{#if itemKind(stop.accession) === 'oral-history'}
						<div class="field"><label for="sa-{stop.key}">Play from</label><input id="sa-{stop.key}" type="text" value={stop.at === null ? '' : formatTime(stop.at * 1000)} onchange={(event) => setTime(stop, event.currentTarget.value)} placeholder="0:44" /></div>
					{/if}
				</div>
			</li>
		{/each}
	</ol>
	{#if data.places.length}
		<button type="button" class="chip" onclick={add}>+ Add a stop</button>
	{:else}
		<p class="muted"><a href="/desk/places">Add places</a> first, then put them in order here.</p>
	{/if}

	<div class="savebar" class:dirty>
		<span class="muted small">{dirty ? 'Unsaved changes' : 'All changes saved'}</span>
		<button class="btn">Save the tour</button>
	</div>
</form>

<section class="ledger">
	<div class="margin label">Next step</div>
	<div class="body">
		{#if tour.status === 'draft'}
			<form method="POST" action="?/submit" use:enhance>
				<label class="check"><input type="checkbox" name="harm" /> <span><strong>Harm.</strong> The route does not lead walkers onto private land, or to graves or sacred sites, against the wishes of the people closest to them.</span></label>
				<label class="check"><input type="checkbox" name="accuracy" /> <span><strong>Accuracy.</strong> What is said at each stop is supported by the records, and doubts are marked.</span></label>
				<p><button class="btn" disabled={dirty}>{data.secondReview ? 'Send for review' : 'Publish'}</button></p>
			</form>
		{:else if tour.status === 'review'}
			{#if data.secondReview && data.isSubmitter}
				<p class="muted">Waiting for a second steward to approve it.</p>
			{:else}
				<div class="row">
					<Approve revision={tour.revision} disabled={dirty} />
					<form method="POST" action="?/unpublish" use:enhance><button class="btn quiet">Send back to draft</button></form>
				</div>
			{/if}
		{:else}
			<form method="POST" action="?/unpublish" use:enhance><p class="muted">Published. Taking it down is immediate.</p><button class="btn danger">Take it down</button></form>
		{/if}
		{#if tour.status !== 'published'}
			<details class="delete">
				<summary>Delete this tour</summary>
				<form method="POST" action="?/remove" use:enhance={({ cancel }) => { if (!confirm('Delete this tour? Its places stay.')) cancel(); }}>
					<button class="btn danger">Delete the tour</button>
				</form>
			</details>
		{/if}
	</div>
</section>

<style>
	.top {
		align-items: center;
		margin-bottom: 0.5rem;
	}
	.top .number a {
		color: inherit;
	}
	.editor {
		max-width: 46rem;
	}
	.headline {
		width: 100%;
		margin: 0 0 1rem;
		padding: 0.1rem 0;
		border: 0;
		border-bottom: 1px solid transparent;
		background: none;
		font-family: var(--serif);
		font-size: clamp(2rem, 4.5vw, 2.9rem);
		color: var(--ink);
	}
	.headline:focus {
		outline: none;
		box-shadow: none;
		border-bottom-color: var(--accent-text);
	}
	.pair {
		display: grid;
		align-items: start;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: 0 1rem;
	}
	.who {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.25rem;
		margin: 0.5rem 0 1.5rem;
		padding: 0;
		border: 0;
	}
	.who legend {
		width: 100%;
	}
	.who select {
		width: auto;
	}
	.map {
		margin-bottom: 1.5rem;
	}
	h2 {
		font-size: 1.5rem;
		margin: 1.5rem 0 0.75rem;
	}
	.stops {
		display: grid;
		gap: 0.85rem;
		margin: 0 0 1rem;
		padding: 0;
		list-style: none;
	}
	.stop {
		padding: 0.85rem 1rem 0.5rem;
		background: var(--raised);
		border: 1px solid var(--rule);
		border-radius: 4px;
	}
	.stop-head {
		display: grid;
		grid-template-columns: auto 1fr auto;
		gap: 0.75rem;
		align-items: center;
		margin-bottom: 0.75rem;
	}
	.n {
		display: grid;
		place-items: center;
		width: 1.8rem;
		height: 1.8rem;
		border-radius: 50%;
		background: var(--accent-text);
		color: var(--on-accent);
		font-size: 0.8rem;
	}
	.stop-head select {
		font-family: var(--serif);
		font-size: 1.1rem;
	}
	.controls {
		display: flex;
		gap: 0.1rem;
	}
	.icon {
		width: 1.9rem;
		height: 1.9rem;
		padding: 0;
		border: 1px solid transparent;
		border-radius: 3px;
		background: none;
		color: var(--ink-2);
		cursor: pointer;
	}
	.icon:hover:not(:disabled) {
		border-color: var(--rule);
	}
	.icon:disabled {
		opacity: 0.3;
	}
	.chip {
		padding: 0.4rem 0.9rem;
		border: 1px solid var(--rule);
		border-radius: 999px;
		background: var(--raised);
		font: inherit;
		cursor: pointer;
	}
	.chip:hover {
		border-color: var(--accent-text);
		color: var(--accent-text);
	}
	.savebar {
		position: sticky;
		bottom: 0;
		display: flex;
		justify-content: flex-end;
		align-items: center;
		gap: 1rem;
		margin: 1.5rem 0 2rem;
		padding: 0.75rem 0;
		background: linear-gradient(to bottom, transparent, var(--ground) 30%);
	}
	.savebar.dirty .muted {
		color: var(--accent-text);
	}
	.delete {
		margin-top: 1.5rem;
	}
</style>
