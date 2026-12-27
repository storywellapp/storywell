<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import { CERTAINTY, SUPPORT_LABEL } from '#lib/shared/vocab.ts';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Finding · Desk</title></svelte:head>

<p class="label"><a href="/desk/findings">Findings</a> · {data.finding.status}</p>
<h1>{data.finding.statement}</h1>

{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{:else if form?.saved}<p class="notice good" role="status">Saved.</p>{/if}

<section class="ledger first">
	<div class="margin label">Next step</div>
	<div class="body row">
		{#if data.finding.status === 'draft'}
			<form method="POST" action="?/submit" {@attach enhance()}><button class="btn">Send for review</button></form>
		{:else if data.finding.status === 'review'}
			{#if data.isAuthor}
				<p class="muted">Waiting for a second steward.</p>
			{:else}
				<form method="POST" action="?/approve" {@attach enhance()}><input type="hidden" name="seen" value={data.finding.revision} /><button class="btn">Approve and publish</button></form>
			{/if}
			<form method="POST" action="?/unpublish" {@attach enhance()}><button class="btn quiet">Back to draft</button></form>
		{:else}
			<a class="btn quiet" href="/f/{data.finding.id}">See it as visitors do</a>
			<form method="POST" action="?/unpublish" {@attach enhance()}><button class="btn quiet">Take down</button></form>
		{/if}
	</div>
</section>

<section class="ledger">
	<div class="margin label">The finding</div>
	<div class="body fields">
		<form method="POST" action="?/save" {@attach enhance(() => ({ update }) => update({ reset: false }))}>
			<div class="field"><label for="statement">Statement</label><textarea id="statement" name="statement" rows="3" required>{data.finding.statement}</textarea></div>
			<div class="field">
				<label for="certainty">How sure are you?</label>
				<select id="certainty" name="certainty" value={data.finding.certainty}>
					{#each CERTAINTY as [value, label, hint]}<option {value}>{label}: {hint}</option>{/each}
				</select>
			</div>
			<div class="field"><label for="note">Stewards’ note <span class="muted">(optional)</span></label><textarea id="note" name="note" rows="3">{data.finding.note}</textarea></div>
			<button class="btn quiet">Save</button>
		</form>
	</div>
</section>

<section class="ledger">
	<div class="margin label">Evidence</div>
	<div class="body fields">
		<ul class="rows">
			{#each data.evidence as source (source.id)}
				<li class="spread">
					<span>
						<a href="/i/{source.accession}">{source.title}</a>
						<span class="label">{source.accession}{#if source.page}&#32;· page {source.page}{/if} · {SUPPORT_LABEL[source.support]}</span>
						{#if source.quote}<br /><span class="muted">“{source.quote}”</span>{/if}
					</span>
					<form method="POST" action="?/removeEvidence" {@attach enhance()}><input type="hidden" name="id" value={source.id} /><button class="link-btn">Remove</button></form>
				</li>
			{:else}
				<li class="muted">No sources yet. A finding needs at least one.</li>
			{/each}
		</ul>
		<form method="POST" action="?/addEvidence" {@attach enhance()} class="add">
			<div class="pair">
				<div class="field"><label for="accession">Item number</label><input id="accession" name="accession" type="text" required placeholder="HS-0012" /></div>
				<div class="field"><label for="page">Page</label><input id="page" name="page" type="number" min="1" /></div>
				<div class="field">
					<label for="support">This source</label>
					<select id="support" name="support"><option value="supports">Supports this</option><option value="contradicts">Contradicts this</option><option value="context">Gives context</option></select>
				</div>
			</div>
			<div class="field"><label for="quote">Quote <span class="muted">(optional)</span></label><textarea id="quote" name="quote" rows="2"></textarea></div>
			<button class="btn quiet">Add source</button>
		</form>
	</div>
</section>

<section class="ledger">
	<div class="margin label">Remove</div>
	<div class="body">
		<form method="POST" action="?/remove"><button class="link-btn">Delete this finding</button></form>
	</div>
</section>

<style>
	h1 {
		margin-bottom: 1.25rem;
		max-width: 30ch;
	}
	.first {
		margin-top: 1rem;
	}
	.fields {
		max-width: 46rem;
	}
	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
		gap: 0 0.75rem;
	}
	.add {
		margin-top: 1.25rem;
	}
	.notice {
		margin-bottom: 1rem;
	}
</style>
