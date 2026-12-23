<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import MapCard from '#lib/components/tour-desk/MapCard.svelte';
	import OldMapCard from '#lib/components/tour-desk/OldMapCard.svelte';
	import StreetsCard from '#lib/components/tour-desk/StreetsCard.svelte';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { formatDay } from '#lib/shared/dates.ts';

	let { data, form }: PageProps = $props();
	const STATUS: Record<string, string> = { draft: 'Draft', review: 'Waiting for review', published: 'Published' };
	const PRECISION: Record<string, string> = { exact: 'Exact', approximate: 'Approximate', hidden: 'Not shown on maps' };
	const TABS = [
		['places', 'Places'],
		['tours', 'Tours'],
		['markers', 'Markers']
	] as const;
	const help = $derived({ places: 'places', tours: 'walking-tours', markers: 'markers-and-qr-codes' }[data.tab]);
	const active = $derived(data.markers.filter((marker) => !marker.retired_at));
</script>

<svelte:head><title>Places · Desk</title></svelte:head>

<div class="page-head"><h1>Places</h1><HelpLink topic={help} /></div>
<nav class="tabs" aria-label="Places">
	{#each TABS as [key, label] (key)}
		<a href="?tab={key}" aria-current={data.tab === key ? 'page' : undefined}>{label} <span class="number">{key === 'places' ? data.places.length : key === 'tours' ? data.tours.length : active.length}</span></a>
	{/each}
</nav>

{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}
{#if form?.drew}<p class="notice good" role="status">The streets are on the map.</p>{/if}

{#if data.tab === 'places'}
	<p class="lede">Sites that matter to the collection. New places are hidden from maps until you choose otherwise.</p>
	<form method="POST" action="?/place" use:enhance class="new">
		<input type="hidden" name="collection" value={page.data.active?.id} />
		<label for="pname" class="visually-hidden">Name</label>
		<input id="pname" name="name" type="text" placeholder="Bethel Church" required />
		<button class="btn">Add a place</button>
	</form>
	{#if data.places.length}
		<ul class="rows">
			{#each data.places as place (place.id)}
				<li>
					<a class="title" href="/desk/places/{place.id}">{place.name}</a>
					{#if place.summary}<p class="muted">{place.summary}</p>{/if}
					<p class="label">{STATUS[place.status]} · {place.lat === null ? 'no location yet' : PRECISION[place.precision]} · {place.items} {place.items === 1 ? 'item' : 'items'}</p>
				</li>
			{/each}
		</ul>
		<h2 class="label streets-title">The map visitors see</h2>
		<MapCard kept={data.kept} collection={page.data.active?.id ?? ''} about="this collection’s" />
		<OldMapCard overlays={data.overlays} source={data.source} collection={page.data.active?.id ?? ''} points={data.places.flatMap(({ id, name, lat, lng, precision }) => (lat !== null && lng !== null && precision === 'exact' ? [{ id, name, lat, lng, approximate: false }] : []))} />
		<details class="plain-map">
			<summary>The plain map, for paper and old browsers</summary>
			<StreetsCard drawn={data.drawn} about="this collection’s" collection={page.data.active?.id} />
		</details>
	{:else}
		<p class="muted">No places yet.</p>
	{/if}
{:else if data.tab === 'tours'}
	<p class="lede">Routes through places, in order, with something to read or hear at each stop.</p>
	<form method="POST" action="?/tour" use:enhance class="new">
		<input type="hidden" name="collection" value={page.data.active?.id} />
		<label for="tname" class="visually-hidden">Title</label>
		<input id="tname" name="title" type="text" placeholder="Canal Row walk" required />
		<button class="btn">Start a tour</button>
	</form>
	{#if data.tours.length}
		<ul class="rows">
			{#each data.tours as tour (tour.id)}
				<li>
					<a class="title" href="/desk/places/tours/{tour.id}">{tour.title}</a>
					<p class="label">{STATUS[tour.status]} · {tour.stops} {tour.stops === 1 ? 'stop' : 'stops'}</p>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted">No tours yet. Add the places first, then put them in order here.</p>
	{/if}
{:else}
	<p class="lede">QR codes for signs, plaques and cards. A marker’s address never changes, and nobody’s scans are counted.</p>
	{#if form?.made}
		<div class="made">
			<p>Made a marker. Its address:</p>
			<CopyLink value="{data.origin}/m/{form.made}" />
		</div>
	{/if}
	<form method="POST" action="?/marker" use:enhance class="marker-form">
		<input type="hidden" name="collection" value={page.data.active?.id} />
		<div class="field">
			<label for="target">What it opens</label>
			<select id="target" name="target" value={data.wanted || undefined} required>
				{#if data.exhibits.length}<optgroup label="Exhibits">{#each data.exhibits as exhibit (exhibit.id)}<option value="exhibit:{exhibit.id}">{exhibit.title}</option>{/each}</optgroup>{/if}
				{#if data.places.length}<optgroup label="Places">{#each data.places as place (place.id)}<option value="place:{place.id}">{place.name}</option>{/each}</optgroup>{/if}
				{#if data.tours.length}<optgroup label="Tours">{#each data.tours as tour (tour.id)}<option value="tour:{tour.id}">{tour.title}</option>{/each}</optgroup>{/if}
				{#if data.stories.length}<optgroup label="Stories">{#each data.stories as story (story.id)}<option value="story:{story.id}">{story.title}</option>{/each}</optgroup>{/if}
				{#if data.items.length}<optgroup label="Items">{#each data.items as item (item.id)}<option value="item:{item.id}">{item.accession} · {item.title}</option>{/each}</optgroup>{/if}
			</select>
		</div>
		<div class="field">
			<label for="mlabel">Where it will go <span class="muted">(optional)</span></label>
			<input id="mlabel" name="label" type="text" placeholder="Sign at the river path steps" />
		</div>
		<button class="btn">Make a marker</button>
	</form>

	{#if data.markers.length}
		<div class="spread sheet-head">
			<p class="label">{active.length} in use</p>
			{#if active.length}<a class="btn quiet" href="/desk/places/markers/print">Print the sheet</a>{/if}
		</div>
		<ul class="rows">
			{#each data.markers as marker (marker.code)}
				<li class:retired={marker.retired_at}>
					<div class="spread">
						<div>
							<p class="title small-title">{marker.name}</p>
							{#if marker.label}<p class="muted">{marker.label}</p>{/if}
							<p class="label">
								/m/{marker.code} · made {formatDay(marker.created_at)}
								{#if marker.retired_at}&#32;· retired{:else if !marker.opensForPublic}&#32;· <span class="warn">visitors will see that it is not available</span>{/if}
							</p>
						</div>
						<form method="POST" action="?/retire" use:enhance>
							<input type="hidden" name="collection" value={page.data.active?.id} />
							<input type="hidden" name="code" value={marker.code} />
							{#if marker.retired_at}<input type="hidden" name="back" value="1" /><button class="link-btn">Put back in use</button>{:else}<button class="link-btn">Retire</button>{/if}
						</form>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
{/if}

<style>
	.tabs {
		display: flex;
		gap: 1.5rem;
		margin-block: 1rem 1.25rem;
	}
	.tabs a {
		color: var(--ink-3);
		text-decoration: none;
		padding-bottom: 0.2rem;
		border-bottom: 1px solid transparent;
	}
	.tabs a[aria-current] {
		color: var(--ink);
		border-bottom-color: var(--accent-text);
	}
	.new {
		display: flex;
		gap: 0.75rem;
		max-width: 36rem;
		margin: 1.25rem 0 1.75rem;
	}
	.new input {
		flex: 1;
	}
	.title {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.25rem;
		text-decoration: none;
	}
	.small-title {
		margin: 0;
	}
	.rows p {
		margin: 0.15rem 0;
	}
	.marker-form {
		display: grid;
		grid-template-columns: 1.3fr 1fr auto;
		gap: 0 1rem;
		align-items: end;
		max-width: 56rem;
		margin: 1.25rem 0 2rem;
	}
	.marker-form .btn {
		margin-bottom: 1rem;
	}
	.sheet-head {
		align-items: center;
		max-width: 56rem;
	}
	.retired {
		opacity: 0.55;
	}
	.warn {
		color: var(--warn);
	}
	.made {
		max-width: 36rem;
		margin-bottom: 1rem;
	}
	@media (max-width: 44rem) {
		.marker-form {
			grid-template-columns: 1fr;
		}
	}
	.streets-title {
		margin-top: 2.5rem;
	}
</style>
