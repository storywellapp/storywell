<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import TermLookup from '#lib/components/TermLookup.svelte';

	let { data, form }: PageProps = $props();
	const person = $derived(data.person);
	// svelte-ignore state_referenced_locally
	let uri = $state(data.person.uri);

	function choose(term: { label: string; uri: string }) {
		(document.getElementById('name') as HTMLInputElement).value = term.label;
		uri = term.uri;
	}
</script>

<svelte:head><title>{person.name} · Desk</title></svelte:head>

<p class="label"><a href="/desk/names">Names</a> · {person.status}</p>
<h1>{person.name}</h1>

{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{:else if form?.saved}<p class="notice good" role="status">Saved.</p>{/if}

<section class="ledger first">
	<div class="margin label">Who this is</div>
	<div class="body fields">
		<form method="POST" action="?/save" {@attach enhance(() => ({ update }) => update({ reset: false }))}>
			<div class="field"><label for="name">Name</label><input id="name" name="name" type="text" value={person.name} required /></div>
			<input type="hidden" name="uri" value={uri} />
			{#if uri}<p class="muted standard">This is <a href={uri.replace('http://', 'https://')} rel="noreferrer">their name at the Library of Congress</a>. <button type="button" class="link-btn" onclick={() => (uri = '')}>That is someone else</button></p>{/if}
			{#if !person.living}<TermLookup id="look-up-name" collectionId={person.collection_id} kind="names" words={person.name} {choose} />{/if}
			<div class="pair">
				<div class="field"><label for="born">Born</label><input id="born" name="born" type="text" value={person.born} /></div>
				<div class="field"><label for="died">Died</label><input id="died" name="died" type="text" value={person.died} /></div>
			</div>
			<div class="field"><label for="summary">What the records say</label><textarea id="summary" name="summary" rows="3">{person.summary}</textarea></div>
			<label class="check"><input type="checkbox" name="living" checked={person.living === 1} /> <span>This person is or may be living. Keep them out of public view.</span></label>
			<div class="pair">
				<div class="field">
					<label for="access">Who can see this person</label>
					<select id="access" name="access" value={person.access}>
						<option value="stewards">Stewards only</option>
						<option value="circle">One circle</option>
						<option value="public">Anyone</option>
					</select>
				</div>
				<div class="field">
					<label for="circle">Circle</label>
					<select id="circle" name="circle" value={person.circle_id ?? ''}>
						<option value="">None</option>
						{#each data.circles as circle (circle.id)}<option value={circle.id}>{circle.name}</option>{/each}
					</select>
				</div>
			</div>
			<div class="row">
				<button class="btn quiet">Save</button>
			</div>
		</form>
		<div class="row publish">
			{#if person.status === 'review' && !data.isSubmitter}
				<form method="POST" action="?/approve" {@attach enhance()}><input type="hidden" name="seen" value={person.revision} /><button class="btn">Approve and publish</button></form>
			{:else if person.status === 'review'}
				<p class="muted">Waiting for a second steward.</p>
			{/if}
			<form method="POST" action="?/publish" {@attach enhance()}>
				<button class={person.status === 'draft' ? 'btn' : 'btn quiet'}>
					{person.status === 'draft' ? (data.secondReview ? 'Send for review' : 'Publish') : person.status === 'review' ? 'Back to draft' : 'Unpublish'}
				</button>
			</form>
		</div>
	</div>
</section>

<section class="ledger">
	<div class="margin label">Spellings</div>
	<div class="body fields">
		<ul class="plain">
			{#each data.spellings as spelling (spelling.id)}
				<li class="spread">
					<span>{spelling.name}</span>
					<form method="POST" action="?/removeSpelling" {@attach enhance()}><input type="hidden" name="id" value={spelling.id} /><button class="link-btn">Remove</button></form>
				</li>
			{/each}
		</ul>
		<form method="POST" action="?/addSpelling" {@attach enhance()} class="row add">
			<input name="spelling" type="text" placeholder="Another spelling found in the records" aria-label="Another spelling" required />
			<button class="btn quiet">Add</button>
		</form>
	</div>
</section>

<section class="ledger">
	<div class="margin label">Records</div>
	<div class="body fields">
		<ul class="rows">
			{#each data.mentions as mention (mention.id)}
				<li class="spread">
					<span>
						<a href="/i/{mention.accession}">{mention.title}</a>
						<span class="label">{mention.accession}{#if mention.page}&#32;· page {mention.page}{/if}</span>
						{#if mention.as_written}<br /><span class="muted">Written “{mention.as_written}”</span>{/if}
						{#if mention.reading === 'uncertain'}<span class="tag">Uncertain reading</span>{/if}
					</span>
					<form method="POST" action="?/removeMention" {@attach enhance()}><input type="hidden" name="id" value={mention.id} /><button class="link-btn">Remove</button></form>
				</li>
			{:else}
				<li class="muted">Not linked to any record yet.</li>
			{/each}
		</ul>
		<form method="POST" action="?/addMention" {@attach enhance()} class="add">
			<div class="pair">
				<div class="field"><label for="accession">Item number</label><input id="accession" name="accession" type="text" required /></div>
				<div class="field"><label for="page">Page</label><input id="page" name="page" type="number" min="1" /></div>
				<div class="field"><label for="as_written">Exactly as written</label><input id="as_written" name="as_written" type="text" /></div>
			</div>
			<label class="check"><input type="checkbox" name="uncertain" /> <span>The handwriting or print is hard to read.</span></label>
			<div class="field"><label for="mention-note">Note <span class="muted">(optional)</span></label><input id="mention-note" name="note" type="text" /></div>
			<button class="btn quiet">Link record</button>
		</form>
	</div>
</section>

<section class="ledger">
	<div class="margin label">Remove</div>
	<div class="body"><form method="POST" action="?/remove"><button class="link-btn">Delete this person</button></form></div>
</section>

<style>
	h1 {
		margin-bottom: 1.25rem;
	}
	.first {
		margin-top: 1rem;
	}
	.fields {
		max-width: 44rem;
	}
	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
		gap: 0 0.75rem;
	}
	.publish {
		margin-top: 0.75rem;
	}
	.add {
		margin-top: 1rem;
	}
	.add input[type='text'] {
		flex: 1 1 12rem;
	}
	.row input {
		width: auto;
	}
	.notice {
		margin-bottom: 1rem;
	}
</style>
