<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '$app/forms';
	import { confirmFirst } from '#lib/client/confirm.ts';
	import { formatBytes, formatDay, formatMoment } from '#lib/shared/dates.ts';
	import KindSelect from '#lib/components/KindSelect.svelte';
	import OwnFieldInputs from '#lib/components/OwnFieldInputs.svelte';
	import { CHECKLIST, RIGHTS } from '#lib/shared/vocab.ts';

	let { data, form }: PageProps = $props();

	const item = $derived(data.item);
	const stateLabel = { draft: 'Draft', review: 'Waiting for review', published: 'Published', withdrawn: 'Withdrawn' };

	// svelte-ignore state_referenced_locally
	let recordAccess = $state(data.item.record_access as string);
	// svelte-ignore state_referenced_locally
	let fileAccess = $state(data.item.file_access as string);
	let problem = $state('');

	const explain = $derived.by(() => {
		const findable = { public: 'Anyone can find this record', circle: 'Only the circles you choose can find this record', stewards: 'Only stewards can find this record' }[recordAccess];
		const openable = { public: 'anyone can open the files', circle: 'only chosen circles can open the files', stewards: 'only stewards can open the files', none: 'the files are not available online' }[fileAccess];
		return `${findable}, and ${openable}.`;
	});

</script>

{#snippet nextStep()}
<section class="ledger step">
	<div class="margin label">Next step</div>
	<div class="body">
		{#if item.status === 'draft'}
			<form method="POST" action="?/submit" use:enhance>
				<h2>Before this is published</h2>
				<p class="muted">{data.secondReview ? 'A second steward will look at it before it goes live.' : 'This will publish it.'}</p>
				{#each CHECKLIST as question}
					<label class="check">
						<input type="checkbox" name={question.key} />
						<span><strong>{question.title}.</strong> {question.text}</span>
					</label>
				{/each}
				<p class="send"><button class="btn">{data.secondReview ? 'Send for review' : 'Publish'}</button></p>
			</form>
		{:else if item.status === 'review'}
			{#if data.steward && !(data.secondReview && data.isSubmitter)}
				<h2>Approve this?</h2>
				<p class="muted">Read it through. Approving makes it visible to the people chosen under “Who can see this”.</p>
				<div class="row">
					<form method="POST" action="?/approve" use:enhance><button class="btn">Approve and publish</button></form>
					<form method="POST" action="?/sendBack" use:enhance><button class="btn quiet">Send back to draft</button></form>
				</div>
			{:else}
				<h2>Waiting for a second steward</h2>
				<p class="muted">Someone other than the person who sent this needs to approve it.</p>
			{/if}
		{:else if item.status === 'published'}
			{#if data.steward}
				<h2>This is published</h2>
				<details>
					<summary>Withdraw this item</summary>
					<form method="POST" action="?/withdraw" use:enhance class="stack">
						<p class="muted">It leaves public view and search immediately. One steward can do this, and it can be undone.</p>
						<div class="field">
							<label for="tombstone">What visitors will read <span class="muted">(optional)</span></label>
							<input id="tombstone" name="tombstone" type="text" placeholder="Withdrawn at the request of the family." />
						</div>
						<button class="btn danger">Withdraw now</button>
					</form>
				</details>
			{:else}
				<p class="muted">This is published. A steward can make changes.</p>
			{/if}
		{:else if data.steward}
			<h2>This is withdrawn</h2>
			<p class="muted">It is hidden from everyone except stewards.</p>
			<div class="row">
				<form method="POST" action="?/restore" use:enhance><button class="btn quiet">Send back to review</button></form>
				{#if data.canDelete}
					<form method="POST" action="?/destroy" use:enhance={confirmFirst((message) => (problem = message))}>
						<button class="btn danger">Delete for good</button>
					</form>
				{:else if data.secondReview}
					<span class="muted small">A second steward can delete this for good.</span>
				{/if}
			</div>
		{/if}
	</div>
</section>
{/snippet}

<svelte:head><title>{item.title} · Desk</title></svelte:head>

<div class="spread top">
	<div>
		<p class="number">{item.accession} · {stateLabel[item.status]}</p>
		<h1>{item.title}</h1>
	</div>
	<a class="btn quiet" href="/i/{item.accession}">See it as visitors do</a>
</div>

{#if form?.problem || problem}<p class="notice" role="alert">{form?.problem || problem}</p>{/if}
{#if form?.movedToReview}<p class="notice">This has gone back for review, and it is hidden until a second steward approves it.</p>{:else if form?.saved}<p class="notice good" role="status">Saved.</p>{/if}

{#if data.deposit}
	<section class="ledger">
		<div class="margin label">Given by</div>
		<div class="body">
			<p><a href="/desk/deposits/{data.deposit.id}">{data.deposit.depositor_name}</a></p>
			<p class="muted">
				{data.deposit.terms.show_public ? 'Asked for this to be shown publicly.' : 'Did not ask for this to be shown publicly.'}
				{data.deposit.terms.allow_download ? ' Downloads allowed.' : ' Downloads not allowed.'}
			</p>
		</div>
	</section>
{/if}

{#if data.interview}
	<section class="ledger interview">
		<div class="margin label">Interview</div>
		<div class="body">
			<p class="narrator">{data.interview.narrator}</p>
			<p><span class="pill" data-status={data.interview.status}>{data.interview.statusLabel}</span></p>
			<p class="muted">
				{#if data.interview.lines}{data.interview.lines} lines of transcript{#if data.interview.private}, {data.interview.private} kept private{/if}.{:else}No transcript yet.{/if}
			</p>
			<p><a class="btn quiet" href="/desk/items/{item.id}/interview">Open the interview tools</a></p>
		</div>
	</section>
{/if}

{#if item.status !== 'draft'}{@render nextStep()}{/if}

<form method="POST" action="?/save" use:enhance={() => ({ update }) => update({ reset: false })}>
	<section class="ledger">
		<div class="margin label">What it is</div>
		<div class="body fields">
			<div class="field"><label for="title">Title</label><input id="title" name="title" type="text" value={item.title} required /><span class="hint">Describe it in respectful, plain terms.</span></div>
			<div class="field"><label for="title_as_found">Title as found <span class="muted">(optional)</span></label><input id="title_as_found" name="title_as_found" type="text" value={item.title_as_found} /><span class="hint">The original wording, kept for accuracy, even if harmful.</span></div>
			<div class="pair">
				<div class="field">
					<label for="kind">Kind</label>
					<KindSelect id="kind" name="kind" value={item.kind} collectionKind={data.collectionKind} />
				</div>
				<div class="field"><label for="date_text">Date</label><input id="date_text" name="date_text" type="text" value={item.date_text} placeholder="about 1893" /></div>
			</div>
			<div class="pair">
				<div class="field">
					<label for="series">Part of <span class="muted">(optional)</span></label>
					<input id="series" name="series" type="text" value={item.series} list="all-series" maxlength="300" />
					<datalist id="all-series">{#each data.allSeries as name (name)}<option value={name}></option>{/each}</datalist>
					<span class="hint">A series, album, box or body of work, such as Auburn Avenue, 1978-1984. Items with the same words here are shown together.</span>
				</div>
				<div class="field"><label for="local_id">Your own number <span class="muted">(optional)</span></label><input id="local_id" name="local_id" type="text" value={item.local_id} maxlength="100" /><span class="hint">The object or catalog number you already use, such as 1994.12.3.</span></div>
			</div>
			<div class="field"><label for="summary">One-line summary</label><input id="summary" name="summary" type="text" value={item.summary} /></div>
			<div class="field"><label for="description">Description</label><textarea id="description" name="description" rows="6">{item.description}</textarea></div>
			<div class="field"><label for="content_note">Note before viewing <span class="muted">(optional)</span></label><textarea id="content_note" name="content_note" rows="2">{item.content_note}</textarea><span class="hint">Warn people about violence, racist language or images of the dead.</span></div>
		</div>
	</section>
	<section class="ledger">
		<div class="margin label">Where it came from</div>
		<div class="body fields">
			<div class="pair">
				<div class="field"><label for="creator">By</label><input id="creator" name="creator" type="text" value={item.creator} /></div>
				<div class="field"><label for="publisher">Publisher</label><input id="publisher" name="publisher" type="text" value={item.publisher} /></div>
			</div>
			<div class="pair">
				<div class="field"><label for="place">Place</label><input id="place" name="place" type="text" value={item.place} /></div>
				<div class="field"><label for="language">Language</label><input id="language" name="language" type="text" value={item.language} /></div>
			</div>
			<div class="field"><label for="source">Source</label><input id="source" name="source" type="text" value={item.source} /><span class="hint">Who holds the original, and where.</span></div>
			<div class="field"><label for="source_url">Link to the original</label><input id="source_url" name="source_url" type="url" value={item.source_url} /></div>
			<div class="field"><label for="subjects">Subjects</label><input id="subjects" name="subjects" type="text" value={data.subjects.some((subject) => subject.includes(',')) ? data.subjects.join('; ') + ';' : data.subjects.join(', ')} /><span class="hint">Separate with commas, or with semicolons if a subject has a comma in it.</span></div>
		</div>
	</section>
	<OwnFieldInputs fields={data.own} />
	<section class="ledger">
		<div class="margin label">Rights</div>
		<div class="body fields">
			<div class="field">
				<label for="rights">Copyright status</label>
				<select id="rights" name="rights" value={item.rights}>{#each RIGHTS as [value, label]}<option {value}>{label}</option>{/each}</select>
			</div>
			<div class="field"><label for="rights_holder">Rights holder</label><input id="rights_holder" name="rights_holder" type="text" value={item.rights_holder} /></div>
			<div class="field"><label for="rights_note">Notes on rights</label><input id="rights_note" name="rights_note" type="text" value={item.rights_note} /></div>
			<button class="btn">Save changes</button>
			{#if item.status === 'published' && data.secondReview}<p class="muted hint">Changes to a published item go back for review, and it is hidden until a second steward approves them.</p>{/if}
		</div>
	</section>
</form>

<section class="ledger">
	<div class="margin label">Files</div>
	<div class="body">
		{#if data.files.length === 0}<p class="muted">No files.</p>{/if}
		<ul class="rows">
			{#each data.files as file (file.id)}
				<li>
					<a href="/file/{file.id}/{encodeURIComponent(file.name)}">{file.name}</a>
					<p class="label">
						{formatBytes(file.size)}{#if file.pages} · {file.pages} pages{/if}{#if file.text_state === 'extracted'} · text read{:else if file.text_state === 'needs_ocr'} · scan, no text yet{/if}
					</p>
					<p class="label hash">SHA-256 {file.sha256}</p>
					<details>
						<summary class="small">{file.text_state === 'needs_ocr' ? 'Type or paste the text of this scan' : 'Add a transcription'}</summary>
						<form method="POST" action="?/transcribe" use:enhance class="stack">
							<input type="hidden" name="file" value={file.id} />
							<div class="field"><label for="page-{file.id}">Page</label><input id="page-{file.id}" name="page" type="number" min="1" value="1" /></div>
							<div class="field"><label for="text-{file.id}">Text</label><textarea id="text-{file.id}" name="body" rows="6"></textarea><span class="hint">Makes this page searchable, and readable with a screen reader. For recordings, paste the whole transcript as page 1.</span></div>
							<button class="btn quiet">Save the text</button>
						</form>
					</details>
				</li>
			{/each}
		</ul>
	</div>
</section>

{#if data.steward}
	<section class="ledger">
		<div class="margin label">Who can see this</div>
		<div class="body">
			<form method="POST" action="?/access" use:enhance>
				<fieldset>
					<legend>Who can find this record?</legend>
					{#each [['public', 'Anyone', 'Listed publicly and found in search.'], ['circle', 'Chosen circles', 'Only people in the circles you pick.'], ['stewards', 'Stewards only', 'Hidden from everyone else.']] as [value, title, hint]}
						<label class="check">
							<input type="radio" name="record_access" {value} bind:group={recordAccess} />
							<span><strong>{title}.</strong> <span class="muted">{hint}</span></span>
						</label>
					{/each}
					{#if recordAccess === 'circle'}
						<div class="circles">
							{#each data.circles as circle (circle.id)}
								<label class="check"><input type="checkbox" name="record_circle" value={circle.id} checked={data.chosen.record.includes(circle.id)} /> {circle.name}</label>
							{:else}
								<p class="muted"><a href="/desk/people">Make a circle</a> first.</p>
							{/each}
						</div>
					{/if}
				</fieldset>
				<fieldset>
					<legend>Who can open the files and read their text?</legend>
					{#each [['public', 'Anyone', 'Open and downloadable.'], ['circle', 'Chosen circles', 'Others see the record and can ask for access.'], ['stewards', 'Stewards only', 'Others see the record and can ask for access.'], ['none', 'Not online', 'A catalog entry only. Use this when you do not have permission to host a copy.']] as [value, title, hint]}
						<label class="check">
							<input type="radio" name="file_access" {value} bind:group={fileAccess} />
							<span><strong>{title}.</strong> <span class="muted">{hint}</span></span>
						</label>
					{/each}
					{#if fileAccess === 'circle'}
						<div class="circles">
							{#each data.circles as circle (circle.id)}
								<label class="check"><input type="checkbox" name="file_circle" value={circle.id} checked={data.chosen.file.includes(circle.id)} /> {circle.name}</label>
							{:else}
								<p class="muted"><a href="/desk/people">Make a circle</a> first.</p>
							{/each}
						</div>
					{/if}
				</fieldset>
				<div class="field seal">
					<label for="sealed_until">Closed until <span class="muted">(optional)</span></label>
					<input id="sealed_until" name="sealed_until" type="date" value={item.sealed_until ? new Date(item.sealed_until).toISOString().slice(0, 10) : ''} />
					<span class="hint">
						{#if data.interview?.narratorSealed}The narrator asked for this to stay closed until {new Date(data.interview.narratorSealed).getUTCFullYear()}, so it cannot open sooner.
						{:else}The record can still be found, but the files stay closed to everyone except stewards until this date.{/if}
					</span>
				</div>
				{#if data.interview?.narratorListen === 'stewards'}<p class="muted small">The narrator asked that only stewards can listen.</p>{/if}
				<p class="notice plainly">{explain}{#if item.sealed_until && item.sealed_until > Date.now()} The files are closed until {formatDay(item.sealed_until)}.{/if}</p>
				<button class="btn quiet">Save who can see this</button>
			</form>
		</div>
	</section>
{/if}

{#if item.status === 'draft'}{@render nextStep()}{/if}

{#if data.steward}
	<section class="ledger">
		<div class="margin label">Voices</div>
		<div class="body">
			{#each data.voices as voice (voice.id)}
				<div class="voice">
					<p>{voice.body}</p>
					<p class="label">{voice.author}{#if voice.relation}, {voice.relation}{/if}{#if voice.status === 'review'} · waiting for a second steward{/if}</p>
					<div class="row">
						{#if voice.status === 'review' && voice.created_by !== data.me}
							<form method="POST" action="?/approveVoice" use:enhance><input type="hidden" name="id" value={voice.id} /><button class="link-btn small">Approve</button></form>
						{/if}
						<form method="POST" action="?/removeVoice" use:enhance><input type="hidden" name="id" value={voice.id} /><button class="link-btn small">Remove</button></form>
					</div>
				</div>
			{/each}
			<details>
				<summary>Add someone’s account of this item</summary>
				<form method="POST" action="?/addVoice" use:enhance class="stack">
					<div class="field"><label for="v-body">In their words</label><textarea id="v-body" name="body" required></textarea></div>
					<div class="pair">
						<div class="field"><label for="v-author">Their name</label><input id="v-author" name="author" type="text" required /></div>
						<div class="field"><label for="v-relation">Connection</label><input id="v-relation" name="relation" type="text" placeholder="granddaughter" /></div>
					</div>
					<button class="btn quiet">Add this voice</button>
				</form>
			</details>
		</div>
	</section>

	<section class="ledger">
		<div class="margin label">Names here</div>
		<div class="body">
			{#each data.mentions as mention (mention.id)}
				<p>{mention.name}{#if mention.as_written} <span class="muted">written “{mention.as_written}”</span>{/if}{#if mention.page} <span class="label">page {mention.page}</span>{/if}</p>
			{:else}
				<p class="muted">No names linked yet.</p>
			{/each}
			<p><a href="/desk/names">Manage names</a></p>
		</div>
	</section>
{/if}

<section class="ledger">
	<div class="margin label">History</div>
	<div class="body">
		<ul class="plain log">
			{#each data.events as event (event.seq)}
				<li><span class="label">{formatMoment(event.at)}</span> {event.action.replace('item.', '').replace('_', ' ')} <span class="muted">{event.actor_name}</span></li>
			{/each}
		</ul>
	</div>
</section>

<style>
	.interview .narrator {
		font-family: var(--serif);
		font-size: 1.35rem;
		margin: 0 0 0.35rem;
	}
	.pill {
		display: inline-block;
		padding: 0.15rem 0.6rem;
		border-radius: 999px;
		font-size: 0.82rem;
		background: var(--wash);
		color: var(--ink-2);
	}
	.pill[data-status='approved'],
	.pill[data-status='waived'] {
		background: color-mix(in srgb, var(--good) 14%, transparent);
		color: var(--good);
	}
	.pill[data-status='changes'],
	.pill[data-status='withdrawn'] {
		background: color-mix(in srgb, var(--warn) 14%, transparent);
		color: var(--warn);
	}
	.seal {
		max-width: 16rem;
	}
	.top {
		margin-bottom: 1.25rem;
		align-items: flex-start;
	}
	.step h2,
	h2 {
		font-size: 1.5rem;
		margin-bottom: 0.3rem;
	}
	.fields {
		max-width: 44rem;
	}
	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
		align-items: start;
		gap: 0 0.75rem;
	}
	fieldset {
		border: 0;
		padding: 0;
		margin: 0 0 1.25rem;
	}
	legend {
		font-weight: 500;
		padding: 0;
		margin-bottom: 0.25rem;
	}
	.circles {
		padding-left: 1.8rem;
	}
	.plainly {
		max-width: 44rem;
		margin-bottom: 0.9rem;
	}
	summary {
		cursor: pointer;
		padding-block: 0.3rem;
	}
	details form {
		margin-top: 0.75rem;
		max-width: 36rem;
	}
	.send {
		margin-top: 0.85rem;
	}
	.hash {
		overflow-wrap: anywhere;
		margin: 0;
	}
	.rows p {
		margin: 0.1rem 0;
	}
	.voice {
		margin-bottom: 1rem;
	}
	.voice p {
		margin-bottom: 0.1rem;
	}
	.small {
		font-size: 0.9rem;
	}
	.log li {
		padding-block: 0.1rem;
		font-size: 0.95rem;
	}
	.notice {
		margin-bottom: 1rem;
	}
</style>
