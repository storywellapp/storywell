<script lang="ts">
	import type { PageProps } from './$types';
	import { LANGUAGE_IN_ENGLISH } from '#lib/i18n/languages.ts';
	import { enhance } from '#lib/client/forms.ts';
	import DraftTranscript from '#lib/components/DraftTranscript.svelte';
	import TranscriptEditor from '#lib/components/TranscriptEditor.svelte';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { hashBlob, uploadBlob } from '#lib/client/intake.ts';
	import { confirmFirst } from '#lib/client/confirm.ts';
	import { formatBytes, formatDay, formatMoment } from '#lib/shared/dates.ts';
	import { formatTime } from '#lib/shared/transcript.ts';

	let { data, form }: PageProps = $props();

	const iv = $derived(data.interview);
	const keep = () => ({ update }: { update: (options: { reset: boolean }) => Promise<void> }) => update({ reset: false });

	let editors = $state<Record<string, ReturnType<typeof TranscriptEditor> | undefined>>({});
	let copyState = $state<Record<string, string>>({});
	let copyForm = $state<Record<string, HTMLFormElement | undefined>>({});
	let copyFields = $state<Record<string, { sha256: string; name: string }>>({});
	let problem = $state('');

	function duration(src: string): Promise<number> {
		return new Promise((resolve) => {
			const probe = document.createElement('audio');
			probe.preload = 'metadata';
			probe.onloadedmetadata = () => resolve(Number.isFinite(probe.duration) ? probe.duration : NaN);
			probe.onerror = () => resolve(NaN);
			probe.src = src;
		});
	}

	async function sendCopy(file: (typeof data.media)[number], event: Event) {
		const chosen = (event.currentTarget as HTMLInputElement).files?.[0];
		if (!chosen) return;
		const local = URL.createObjectURL(chosen);
		try {
			copyState[file.id] = 'Comparing lengths';
			const [mine, original] = await Promise.all([duration(local), duration(`/file/${file.id}/${encodeURIComponent(file.name)}`)]);
			if (Number.isFinite(mine) && Number.isFinite(original) && Math.abs(mine - original) > 2) {
				const ok = confirm(
					`The copy is ${formatTime(mine * 1000)} long and the original is ${formatTime(original * 1000)}. The transcript times will not line up. Use it anyway?`
				);
				if (!ok) {
					copyState[file.id] = '';
					return;
				}
			}
			copyState[file.id] = 'Checking';
			const sha256 = await hashBlob(chosen);
			copyState[file.id] = 'Sending';
			await uploadBlob('/desk/api/blob', chosen, sha256, chosen.type || 'application/octet-stream', (_stage, fraction = 0) => {
				copyState[file.id] = `Sending ${Math.round(fraction * 100)}%`;
			});
			copyFields[file.id] = { sha256, name: chosen.name };
			copyState[file.id] = 'Saving';
			await Promise.resolve();
			copyForm[file.id]?.requestSubmit();
		} catch {
			copyState[file.id] = 'The copy could not be sent. Try again.';
		} finally {
			URL.revokeObjectURL(local);
		}
	}

	// A new draft or a new file is a different transcript, so the editor starts afresh with it.
	const opened = (file: (typeof data.media)[number]) => `${file.id} ${file.text_checked_at} ${file.text_source} ${file.cues[0]?.id} ${data.item.status}`;

	const listenLabel = { public: 'Anyone may listen once it is published', stewards: 'Only the stewards may listen' };
</script>

<svelte:head><title>Interview · {data.item.title} · Desk</title></svelte:head>

<div class="spread top">
	<div>
		<p class="number"><a href="/desk/items/{data.item.id}">{data.item.accession}</a> · Interview</p>
		<h1>{iv.narrator}</h1>
	</div>
	<div class="row">
		<HelpLink topic="recording-an-interview" />
		<a class="btn quiet" href="/desk/items/{data.item.id}">The item record</a>
	</div>
</div>

{#if data.isNew && !form}<p class="notice good" role="status">Saved as a private draft. Next, add a transcript and send {iv.narrator} a review link.</p>{/if}
{#if form?.problem || problem}<p class="notice" role="alert">{form?.problem || problem}</p>{/if}
{#if (form as { copyRemoved?: boolean } | null)?.copyRemoved}<p class="notice">The public copy was removed, because it may hold the lines just made private. Visitors cannot hear the recording until there is a new one.</p>{/if}
{#if form?.movedToReview}<p class="notice">This has gone back for review, and it is hidden until a second steward approves it.</p>{:else if form?.lines}<p class="notice good" role="status">Saved {form.lines} lines.</p>{:else if form?.saved}<p class="notice good" role="status">Saved.</p>{/if}

<section class="ledger">
	<div class="margin label">Narrator’s review</div>
	<div class="body">
		<p><span class="pill" data-status={iv.status}>{iv.statusLabel}</span>{#if iv.reviewed_at}<span class="label when">{formatMoment(iv.reviewed_at)}</span>{#if iv.shown_in !== 'en'} <span class="label">on the {LANGUAGE_IN_ENGLISH[iv.shown_in] ?? iv.shown_in} page</span>{/if}{/if}</p>

		{#if iv.status === 'approved'}
			<ul class="terms">
				<li>{listenLabel[data.terms.listen ?? 'public']}.</li>
				<li>{data.terms.search === false ? 'The words of the transcript must not be searchable.' : 'The transcript may be searched.'}</li>
				{#if data.terms.sealed_until}<li>Closed until {new Date(data.terms.sealed_until).getUTCFullYear()}.</li>{/if}
				{#if data.terms.private_ranges?.length}<li>{data.terms.private_ranges.length} {data.terms.private_ranges.length === 1 ? 'part' : 'parts'} kept private, marked below.</li>{/if}
			</ul>
			<p class="muted small">These are limits. You can keep the interview narrower, never wider.</p>
		{:else if iv.status === 'changes'}
			<blockquote class="asked">{iv.note}</blockquote>
			{#if iv.contact}<p class="muted">They can be reached at {iv.contact}. This is deleted 30 days after their decision.</p>{/if}
		{:else if iv.status === 'waived'}
			<p class="muted">{iv.note}</p>
		{:else if iv.status === 'withdrawn'}
			<p>{iv.narrator} withdrew this interview. It is hidden from everyone except stewards, and it cannot be published.</p>
		{/if}

		{#if data.steward && iv.status !== 'withdrawn'}
			{#if form?.link}
				<div class="made">
					<p>Send this to {iv.narrator} by text or email. It is shown once. With it they can listen, read the transcript, and approve, ask for changes or withdraw. It keeps working, so they can change their mind later.</p>
					<CopyLink value={form.link} />
				</div>
			{:else}
				<div class="row actions">
					<form method="POST" action="?/reviewLink" {@attach enhance(iv.linkMade ? confirmFirst((message) => (problem = message)) : undefined)}>
						<button class="btn {iv.status === 'approved' || iv.status === 'waived' ? 'quiet' : ''}">{iv.linkMade ? 'Make a new review link' : 'Make a review link'}</button>
					</form>
				</div>
				{#if iv.linkMade}<p class="muted small">A new link stops the old one working, so it asks for your passkey.{#if iv.status === 'approved'}&#32;Choices made through a new link can only keep the interview narrower than the narrator has already allowed.{/if}</p>{/if}
			{/if}
			{#if iv.status !== 'approved' && iv.status !== 'waived'}
				<details>
					<summary>They reviewed it another way</summary>
					<form method="POST" action="?/waive" {@attach enhance()} class="stack">
						<div class="field"><label for="waive-note">How they reviewed it</label><input id="waive-note" name="note" type="text" placeholder="Listened with me on 12 March and approved it as is." required /></div>
						<button class="btn quiet">Record their review</button>
					</form>
				</details>
			{/if}
		{/if}
	</div>
</section>

<section class="ledger">
	<div class="margin label">Consent</div>
	<div class="body">
		<p>{iv.consent}{#if iv.consent_at}{' · '}<span class="muted">{formatDay(iv.consent_at)}</span>{/if}</p>
		{#if iv.consent_note}<p class="muted">{iv.consent_note}</p>{/if}
		{#if iv.hasConsentForm && data.steward}<p><a href="/desk/items/{data.item.id}/interview/consent">Open the signed form</a></p>{/if}
	</div>
</section>

{#each data.media as file (file.id)}
	<section class="ledger" id="transcript">
		<div class="margin label">Recording and transcript</div>
		<div class="body wide">
			<p class="label">{file.name} · {formatBytes(file.size)} · the original, heard only in the Desk</p>
			{#key opened(file)}
				<TranscriptEditor
					bind:this={editors[file.id]}
					{file}
					narrator={iv.narrator}
					interviewer={iv.interviewer}
					steward={data.steward}
					published={data.item.status === 'published' && data.secondReview}
					privateRanges={data.terms.private_ranges ?? []}
				/>
			{/key}
			{#if iv.status !== 'withdrawn'}
				<DraftTranscript
					fileId={file.id}
					url="/file/{file.id}/{encodeURIComponent(file.name)}"
					narrator={iv.narrator}
					state={data.drafting}
					steward={data.steward}
					drafted_ms={file.text_source === 'machine' && !file.text_checked_at ? file.text_drafted_ms : null}
					duration_ms={file.duration_ms}
					empty={!file.cues.some((cue) => cue.body)}
					onlines={(lines) => editors[file.id]?.append(lines)}
				/>
			{/if}

			<details open={!file.cues.length && data.drafting !== 'ready'}>
				<summary>{file.cues.length ? 'Replace it with a transcript made elsewhere' : 'Bring in a transcript made elsewhere'}</summary>
				<form method="POST" action="?/transcript" enctype="multipart/form-data" {@attach enhance(keep)} class="stack">
					<input type="hidden" name="file" value={file.id} />
					<div class="field">
						<label for="t-file-{file.id}">A transcript file <span class="muted">(WebVTT, SRT or text)</span></label>
						<input id="t-file-{file.id}" name="transcript" type="file" accept=".vtt,.srt,.txt,text/vtt,text/plain" />
					</div>
					<div class="field">
						<label for="t-text-{file.id}">Or paste it here</label>
						<textarea id="t-text-{file.id}" name="text" rows="6" spellcheck="true" placeholder="[0:00] Interviewer: Tell me about Canal Row.&#10;[0:08] Ruth Allen: We lived at number 14."></textarea>
						<span class="hint">One line per stretch of speech, each starting with a time.{#if file.cues.length} This takes the place of every line above. Parts that are private stay private.{/if}</span>
					</div>
					<label class="check"><input type="checkbox" name="software" /> <span>Software wrote this and nobody has checked it. Visitors will not see it until a steward has.</span></label>
					<button class="btn quiet">Save the transcript</button>
				</form>
			</details>
		</div>
	</section>

	{#if data.steward}
		<section class="ledger">
			<div class="margin label">Public copy</div>
			<div class="body">
				{#if file.copy}
					<p>{file.copy.name} · {formatBytes(file.copy.size)} · added {formatDay(file.copy.created_at)}</p>
					<p class="muted small">Visitors hear this copy. Stewards hear the original. <a href="/file/{file.id}/{encodeURIComponent(file.name)}?copy=1">Listen to the public copy</a></p>
				{:else if file.cues.some((cue) => cue.restricted)}
					<p class="notice">Some lines are private, so visitors cannot hear this recording until there is a copy with those parts silenced.</p>
				{:else}
					<p class="muted">Not needed unless some lines are private.</p>
				{/if}
				<p class="muted small">Make it in an audio editor such as Audacity: replace each private part with silence, so the copy is the same length and the times still line up.</p>
				<form method="POST" action="?/copy" {@attach enhance(keep)} bind:this={copyForm[file.id]}>
					<input type="hidden" name="file" value={file.id} />
					<input type="hidden" name="sha256" value={copyFields[file.id]?.sha256 ?? ''} />
					<input type="hidden" name="name" value={copyFields[file.id]?.name ?? ''} />
					<label class="btn quiet upload">
						<input class="visually-hidden" type="file" accept="audio/*,video/*" onchange={(event) => sendCopy(file, event)} />
						{file.copy ? 'Replace the public copy' : 'Upload a public copy'}
					</label>
					{#if copyState[file.id]}<span class="muted small state" aria-live="polite">{copyState[file.id]}</span>{/if}
				</form>
				{#if file.copy}
					<form method="POST" action="?/removeCopy" {@attach enhance()} class="remove"><input type="hidden" name="file" value={file.id} /><button class="link-btn">Remove the public copy</button></form>
				{/if}
			</div>
		</section>
	{/if}
{:else}
	<section class="ledger"><div class="margin label">Recording</div><div class="body"><p class="muted">This interview has no recording attached.</p></div></section>
{/each}

<section class="ledger">
	<div class="margin label">Details</div>
	<div class="body">
		<form method="POST" action="?/details" {@attach enhance(keep)} class="details">
			<div class="field"><label for="d-narrator">Narrator</label><input id="d-narrator" type="text" name="narrator" value={iv.narrator} required /></div>
			<div class="field"><label for="d-interviewer">Interviewer</label><input id="d-interviewer" type="text" name="interviewer" value={iv.interviewer} /></div>
			<div class="field"><label for="d-on">Date</label><input id="d-on" type="text" name="recorded_on" value={iv.recorded_on} /></div>
			<div class="field"><label for="d-where">Where</label><input id="d-where" type="text" name="recorded_where" value={iv.recorded_where} /></div>
			<button class="btn quiet">Save details</button>
		</form>
	</div>
</section>

<style>
	.top {
		margin-bottom: 1.25rem;
		align-items: flex-start;
		flex-wrap: wrap;
		gap: 1rem;
	}
	.top .number a {
		color: inherit;
	}
	.pill {
		display: inline-block;
		padding: 0.15rem 0.6rem;
		border-radius: 999px;
		font-size: 0.85rem;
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
	.when {
		margin-left: 0.75rem;
	}
	.terms {
		margin: 0.75rem 0 0.25rem;
		padding-left: 1.1rem;
	}
	.asked {
		margin: 0.75rem 0;
		padding: 0.25rem 0 0.25rem 1rem;
		border-left: 2px solid var(--warn);
		font-family: var(--read);
		font-size: 1.1rem;
	}
	.actions {
		margin: 1rem 0 0.25rem;
	}
	.made {
		margin-top: 1rem;
		max-width: 40rem;
	}
	details {
		margin-top: 1rem;
	}
	.upload {
		cursor: pointer;
	}
	.state {
		margin-left: 0.75rem;
	}
	.remove {
		margin-top: 0.75rem;
	}
	.details {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: 0 1rem;
		align-items: end;
		max-width: 44rem;
	}
	.details button {
		justify-self: start;
		margin-bottom: 1rem;
	}
</style>
