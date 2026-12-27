<script lang="ts">
	import OtherLanguages from '#lib/components/OtherLanguages.svelte';
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import Approve from '#lib/components/Approve.svelte';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import PlaceMap from '#lib/components/PlaceMap.svelte';
	import { formatMoment } from '#lib/shared/dates.ts';
	import { shownPoint } from '#lib/shared/geo.ts';

	let { data, form }: PageProps = $props();
	const place = $derived(data.place);
	const STATUS: Record<string, string> = { draft: 'Draft', review: 'Waiting for review', published: 'Published' };

	// svelte-ignore state_referenced_locally
	let where = $state(data.place.lat !== null ? `${data.place.lat}, ${data.place.lng}` : '');
	// svelte-ignore state_referenced_locally
	let precision = $state(data.place.precision);
	// svelte-ignore state_referenced_locally
	let access = $state(data.place.access);
	let locating = $state('');

	const typed = $derived.by(() => {
		const match = where.match(/(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)/);
		return match ? { lat: Number(match[1]), lng: Number(match[2]) } : null;
	});
	const preview = $derived(typed ? shownPoint(precision, typed.lat, typed.lng) : null);

	function here() {
		if (!navigator.geolocation) {
			locating = 'This browser cannot find its location.';
			return;
		}
		locating = 'Finding where you are…';
		navigator.geolocation.getCurrentPosition(
			(position) => {
				where = `${position.coords.latitude.toFixed(6)}, ${position.coords.longitude.toFixed(6)}`;
				locating = `Found, to within about ${Math.round(position.coords.accuracy)} meters.`;
			},
			() => (locating = 'The location could not be found. Check that the browser may use it.'),
			{ enableHighAccuracy: true, timeout: 15000 }
		);
	}
	const keep = () => ({ update }: { update: (options: { reset: boolean }) => Promise<void> }) => update({ reset: false });
</script>

<svelte:head><title>{place.name} · Places · Desk</title></svelte:head>

<datalist id="items">{#each data.items as item (item.accession)}<option value={item.accession}>{item.title}</option>{/each}</datalist>

<div class="spread top">
	<div>
		<p class="number"><a href="/desk/places">Places</a> · {STATUS[place.status]}</p>
		<h1>{place.name}</h1>
	</div>
	<div class="row">
		<HelpLink topic="places" />
		<OtherLanguages kind="place" id={place.id} />
		<a class="btn quiet" href="/p/{place.id}">See it as visitors do</a>
	</div>
</div>

{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}
{#if form?.movedToReview}<p class="notice">This place has gone back for review, and it is hidden until a second steward approves the change.</p>{:else if form?.saved}<p class="notice good" role="status">Saved.</p>{/if}

<form method="POST" action="?/save" {@attach enhance(keep)}>
	<section class="ledger">
		<div class="margin label">The place</div>
		<div class="body fields">
			<div class="field"><label for="name">Name</label><input id="name" name="name" type="text" value={place.name} required /></div>
			<div class="field"><label for="summary">What happened here</label><textarea id="summary" name="summary" rows="3">{place.summary}</textarea></div>
		</div>
	</section>

	<section class="ledger">
		<div class="margin label">Where it is</div>
		<div class="body fields">
			<div class="field">
				<label for="where">Coordinates or a map link</label>
				<input id="where" name="where" type="text" bind:value={where} placeholder="33.7731, -84.4311" autocomplete="off" />
				<span class="hint">Paste from a map app, or stand there and use your location. {locating}</span>
			</div>
			<p class="row"><button type="button" class="btn quiet" onclick={here}>Use where I am</button>{#if typed}<a href="https://www.openstreetmap.org/?mlat={typed.lat}&mlon={typed.lng}#map=17/{typed.lat}/{typed.lng}" rel="noreferrer noopener" target="_blank">Check it on OpenStreetMap</a>{/if}</p>

			<fieldset class="precision">
				<legend class="field-label">How precisely to show it</legend>
				<label class={['choice', { on: precision === 'exact' }]}><input type="radio" name="precision" value="exact" bind:group={precision} /><span><strong>Exact</strong><span class="muted">A public site: a marker, a building on a public street.</span></span></label>
				<label class={['choice', { on: precision === 'approximate' }]}><input type="radio" name="precision" value="approximate" bind:group={precision} /><span><strong>Approximate</strong><span class="muted">Within about a kilometer. The area matters, the spot should not be visited.</span></span></label>
				<label class={['choice', { on: precision === 'hidden' }]}><input type="radio" name="precision" value="hidden" bind:group={precision} /><span><strong>Not on maps</strong><span class="muted">For graves, burial grounds, sacred sites and private homes. The page still tells its story.</span></span></label>
			</fieldset>

			{#if preview}
				<div class="preview">
					<PlaceMap points={[{ id: place.id, name: place.name, lat: preview.lat, lng: preview.lng, approximate: preview.approximate }]} height={220} label="How visitors will see it" />
					<p class="label">How visitors will see it{preview.approximate ? `: rounded to ${preview.lat}, ${preview.lng}` : ''}</p>
				</div>
			{:else if typed && precision === 'hidden'}
				<p class="muted">Visitors will not see any location. The coordinates stay in the Desk.</p>
			{/if}
		</div>
	</section>

	<section class="ledger">
		<div class="margin label">Who can see it</div>
		<div class="body fields">
			<div class="row who">
				<label class="check"><input type="radio" name="access" value="public" bind:group={access} /> <span>Anyone</span></label>
				<label class="check"><input type="radio" name="access" value="circle" bind:group={access} /> <span>A circle</span></label>
				<label class="check"><input type="radio" name="access" value="stewards" bind:group={access} /> <span>Stewards only</span></label>
				{#if access === 'circle'}
					<select name="circle" aria-label="Circle">{#each data.circles as circle (circle.id)}<option value={circle.id} selected={circle.id === place.circle_id}>{circle.name}</option>{/each}</select>
				{/if}
			</div>
			<p><button class="btn">Save the place</button></p>
		</div>
	</section>
</form>

<section class="ledger">
	<div class="margin label">Items here</div>
	<div class="body fields">
		{#if data.links.length}
			<ul class="rows">
				{#each data.links as link (link.item_id)}
					<li class="spread">
						<span><a href="/desk/items/{link.item_id}">{link.accession} · {link.title}</a>{#if link.note}<span class="muted"> · {link.note}</span>{/if}</span>
						<form method="POST" action="?/unlink" {@attach enhance()}><input type="hidden" name="item" value={link.item_id} /><button class="link-btn">Remove</button></form>
					</li>
				{/each}
			</ul>
		{/if}
		<form method="POST" action="?/link" {@attach enhance()} class="link-form">
			<div class="field"><label for="acc">Item number</label><input id="acc" name="accession" type="text" list="items" required placeholder="HS-0005" /></div>
			<div class="field"><label for="note">How it relates <span class="muted">(optional)</span></label><input id="note" name="note" type="text" placeholder="Shows the houses before 1958" /></div>
			<button class="btn quiet">Link the item</button>
		</form>
		<p class="muted small">Visitors see only the linked items they are allowed to see.</p>
		{#if data.tours.length}<p class="muted small">Part of {data.tours.map((t) => t.title).join(', ')}.</p>{/if}
	</div>
</section>

<section class="ledger">
	<div class="margin label">Next step</div>
	<div class="body">
		{#if place.status === 'draft'}
			<form method="POST" action="?/submit" {@attach enhance()}>
				<label class="check"><input type="checkbox" name="harm" /> <span><strong>Harm.</strong> Showing this place, at this precision, does not lead anyone to graves, sacred sites or someone’s home against the wishes of the people closest to it.</span></label>
				<p><button class="btn">{data.secondReview ? 'Send for review' : 'Publish'}</button></p>
			</form>
		{:else if place.status === 'review'}
			{#if data.secondReview && data.isSubmitter}
				<p class="muted">Waiting for a second steward to approve it.</p>
			{:else}
				<div class="row">
					<Approve revision={place.revision} />
					<form method="POST" action="?/unpublish" {@attach enhance()}><button class="btn quiet">Send back to draft</button></form>
				</div>
			{/if}
		{:else}
			<form method="POST" action="?/unpublish" {@attach enhance()}><p class="muted">Published. Taking it down is immediate.</p><button class="btn danger">Take it down</button></form>
		{/if}
		{#if place.status !== 'published'}
			<details class="delete">
				<summary>Delete this place</summary>
				<form method="POST" action="?/remove" {@attach enhance(({ cancel }) => { if (!confirm('Delete this place? Tours lose this stop, and its markers are retired.')) cancel(); })}>
					<p class="muted">Tours lose this stop, and markers that open it are retired. Items stay in the archive.</p>
					<button class="btn danger">Delete the place</button>
				</form>
			</details>
		{/if}
	</div>
</section>

{#if data.events.length}
	<section class="ledger">
		<div class="margin label">History</div>
		<div class="body"><ul class="plain history">{#each data.events as event (event.seq)}<li><span class="label">{formatMoment(event.at)}</span> {event.actor_name} · {event.action.replace('place.', '').replace('_', ' ')}</li>{/each}</ul></div>
	</section>
{/if}

<style>
	.top {
		align-items: flex-start;
		margin-bottom: 1.25rem;
		flex-wrap: wrap;
		gap: 1rem;
	}
	.top .number a {
		color: inherit;
	}
	.fields {
		max-width: 44rem;
	}
	.row {
		align-items: center;
		gap: 0.5rem 1.25rem;
		flex-wrap: wrap;
	}
	.precision {
		display: grid;
		gap: 0.5rem;
		margin: 1.25rem 0;
		padding: 0;
		border: 0;
	}
	.choice {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.75rem;
		padding: 0.75rem 1rem;
		border: 1px solid var(--rule);
		border-radius: var(--r);
		cursor: pointer;
	}
	.choice.on {
		border-color: var(--accent-text);
		box-shadow: inset 0 0 0 1px var(--accent-text);
	}
	.choice > span {
		display: grid;
		gap: 0.1rem;
	}
	.choice .muted {
		font-size: 0.92rem;
	}
	.preview {
		max-width: 30rem;
	}
	.preview .label {
		margin-top: 0.4rem;
	}
	.who select {
		width: auto;
	}
	.link-form {
		display: grid;
		grid-template-columns: 10rem 1fr auto;
		gap: 0 1rem;
		align-items: end;
		margin-top: 1rem;
	}
	.link-form .btn {
		margin-bottom: 1rem;
	}
	.delete {
		margin-top: 1.5rem;
	}
	.history li {
		padding: 0.2rem 0;
		font-size: 0.92rem;
	}
	@media (max-width: 40rem) {
		.link-form {
			grid-template-columns: 1fr;
		}
	}
</style>
