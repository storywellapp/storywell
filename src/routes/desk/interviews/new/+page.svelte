<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { PageProps } from './$types';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import Recorder from '#lib/components/Recorder.svelte';
	import { hashBlob, uploadBlob } from '#lib/client/intake.ts';
	import { forget, recover, unfinished, type Unfinished } from '#lib/client/recorder.ts';
	import { formatBytes, formatMoment } from '#lib/shared/dates.ts';

	let { data }: PageProps = $props();

	const STEPS = ['Before you record', 'Consent', 'The recording', 'Save'];
	const TALK = [
		['why', 'Why you are recording, and for which archive.'],
		['who', 'Who will be able to hear it, and that nothing is shared until they have reviewed it.'],
		['stop', 'That they can stop, take a break, or skip any question.'],
		['back', 'That they can take back part or all of it later, even after it is published.']
	] as const;

	const CONSENT = { recorded: 'On the recording', signed: 'Signed form', link: 'Through the review link', '': '' };

	let step = $state(0);
	let narrator = $state('');
	let interviewer = $state(page.data.viewer?.name ?? '');
	let recordedOn = $state(new Date().toISOString().slice(0, 10));
	let recordedWhere = $state('');
	let told = $state<Record<string, boolean>>({});
	let consent = $state<'recorded' | 'signed' | 'link' | ''>('');
	let consentNote = $state('');
	let machine = $state<'yes' | 'no' | ''>('');
	let consentFile = $state<File | null>(null);
	let mode = $state<'record' | 'upload'>('record');
	let recording = $state<{ blob: Blob; mime: string; name: string; session: string | null } | null>(null);
	let summary = $state('');
	let saving = $state(false);
	let progress = $state('');
	let fraction = $state(0);
	let problem = $state('');
	let leftovers = $state<Unfinished[]>([]);

	const collection = $derived(page.data.active?.title ?? 'this collection');
	const canGo = $derived(
		[
			narrator.trim() !== '' && TALK.every(([key]) => told[key]),
			consent !== '',
			recording !== null,
			true
		][step]
	);

	onMount(async () => {
		leftovers = await unfinished();
	});

	async function useLeftover(item: Unfinished) {
		const found = await recover(item.id);
		if (!found) return;
		recording = { blob: found.blob, mime: found.mime, name: `${found.label}.${found.mime.includes('mp4') ? 'm4a' : 'webm'}`, session: item.id };
		if (!narrator) narrator = found.label === 'Interview' ? '' : found.label;
		leftovers = leftovers.filter((other) => other.id !== item.id);
		mode = 'record';
	}

	async function dropLeftover(item: Unfinished) {
		if (!confirm('Delete this unsaved recording from this device? This cannot be undone.')) return;
		await forget(item.id);
		leftovers = leftovers.filter((other) => other.id !== item.id);
	}

	function recorded(blob: Blob, mime: string, session: string) {
		const extension = mime === 'audio/mp4' ? 'm4a' : mime === 'video/mp4' ? 'mp4' : 'webm';
		const safe = narrator.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'interview';
		recording = { blob, mime, name: `${safe}-${recordedOn}.${extension}`, session };
		step = 3;
	}

	function chosen(event: Event) {
		const file = (event.currentTarget as HTMLInputElement).files?.[0];
		if (!file) return;
		if (!/^(audio|video)\//.test(file.type)) {
			problem = 'Choose a sound or video file.';
			return;
		}
		problem = '';
		recording = { blob: file, mime: file.type, name: file.name, session: null };
	}

	/** How long it is, for the list of interviews. Not every format says. */
	function lengthOf(blob: Blob): Promise<number | null> {
		return new Promise((resolve) => {
			const probe = document.createElement('audio');
			const url = URL.createObjectURL(blob);
			const end = (value: number | null) => (clearTimeout(timer), URL.revokeObjectURL(url), resolve(value));
			const timer = setTimeout(() => end(null), 4000);
			probe.preload = 'metadata';
			probe.onloadedmetadata = () => end(Number.isFinite(probe.duration) ? Math.round(probe.duration * 1000) : null);
			probe.onerror = () => end(null);
			probe.src = url;
		});
	}

	async function save() {
		if (!recording || !page.data.active) return;
		saving = true;
		problem = '';
		try {
			progress = 'Checking the recording';
			const sha256 = await hashBlob(recording.blob, (_stage, value = 0) => (fraction = value));
			progress = 'Sending the recording';
			await uploadBlob('/desk/api/blob', recording.blob, sha256, recording.mime, (_stage, value = 0) => (fraction = value));
			let consentSha: string | null = null;
			if (consent === 'signed' && consentFile) {
				progress = 'Sending the consent form';
				consentSha = await hashBlob(consentFile);
				await uploadBlob('/desk/api/blob', consentFile, consentSha, consentFile.type || 'application/octet-stream');
			}
			progress = 'Saving';
			const response = await fetch('/desk/api/interviews', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					collectionId: page.data.active.id,
					narrator,
					interviewer,
					recorded_on: recordedOn,
					recorded_where: recordedWhere,
					consent_method: consent,
					consent_note: consentNote,
					consent_sha256: consentSha,
					summary,
					machine_transcript: data.asksMachine ? machine : '',
					duration_ms: await lengthOf(recording.blob),
					file: { sha256, name: recording.name }
				})
			});
			if (!response.ok) throw new Error(((await response.json().catch(() => null)) as { message?: string } | null)?.message ?? 'The interview could not be saved.');
			const { id } = (await response.json()) as { id: string };
			if (recording.session) await forget(recording.session);
			await goto(`/desk/items/${id}/interview?new=1`);
		} catch (error) {
			problem = (error as Error).message || 'The interview could not be saved. Your recording is still on this device.';
			saving = false;
		}
	}
</script>

<svelte:head><title>Record an interview · Desk</title></svelte:head>

<div class="page-head"><h1>Record an interview</h1><HelpLink topic="recording-an-interview" /></div>
<p class="lede">An oral history belongs to the person who tells it. These steps follow the Oral History Association’s principles.</p>

{#if leftovers.length}
	<div class="notice leftovers" role="status">
		<p><strong>A recording on this device was not saved.</strong></p>
		{#each leftovers as item (item.id)}
			<div class="spread">
				<span>{item.label} · {formatMoment(item.startedAt)} · {formatBytes(item.size)}</span>
				<span class="row">
					<button class="btn quiet" type="button" onclick={() => useLeftover(item)}>Recover it</button>
					<button class="link-btn" type="button" onclick={() => dropLeftover(item)}>Delete it</button>
				</span>
			</div>
		{/each}
	</div>
{/if}

<ol class="stepper" aria-label="Steps">
	{#each STEPS as name, index (name)}
		<li class={{ done: index < step, here: index === step }} aria-current={index === step ? 'step' : undefined}>
			<span class="n number">{index + 1}</span><span class="name">{name}</span>
		</li>
	{/each}
</ol>

<div class="panel">
	{#if step === 0}
		<h2>Before you record</h2>
		<div class="pair">
			<div class="field"><label for="narrator">The narrator’s name</label><input id="narrator" type="text" bind:value={narrator} autocomplete="off" required /></div>
			<div class="field"><label for="interviewer">Who is interviewing</label><input id="interviewer" type="text" bind:value={interviewer} autocomplete="off" /></div>
			<div class="field"><label for="on">Date</label><input id="on" type="date" bind:value={recordedOn} /></div>
			<div class="field"><label for="where">Where <span class="muted">(optional)</span></label><input id="where" type="text" bind:value={recordedWhere} placeholder="Their kitchen, the church hall" /></div>
		</div>
		<fieldset>
			<legend class="field-label">Tell {narrator.trim() || 'the narrator'}:</legend>
			{#each TALK as [key, words] (key)}
				<label class="check"><input type="checkbox" bind:checked={told[key]} /> <span>{words}</span></label>
			{/each}
		</fieldset>
		<p class="muted small">Record somewhere quiet, with the microphone close to the narrator. Do a short test first.</p>
	{:else if step === 1}
		<h2>How did {narrator.trim() || 'they'} agree?</h2>
		<div class="choices">
			<label class={['choice', { on: consent === 'recorded' }]}>
				<input type="radio" bind:group={consent} value="recorded" />
				<span><strong>On the recording</strong><span class="muted">The safest way. Start by asking, “Do you agree to this interview being recorded and kept in the {collection} archive?”</span></span>
			</label>
			<label class={['choice', { on: consent === 'signed' }]}>
				<input type="radio" bind:group={consent} value="signed" />
				<span><strong>They signed a form</strong><span class="muted">Upload a photo or scan of it. Only stewards can see it.</span></span>
			</label>
			<label class={['choice', { on: consent === 'link' }]}>
				<input type="radio" bind:group={consent} value="link" />
				<span><strong>Through their review link</strong><span class="muted">They will agree when they review the interview. Nothing can be published until they do.</span></span>
			</label>
		</div>
		{#if consent === 'signed'}
			<div class="field"><label for="form">The signed form <span class="muted">(optional)</span></label><input id="form" type="file" accept="image/*,application/pdf" onchange={(event) => (consentFile = event.currentTarget.files?.[0] ?? null)} /></div>
		{/if}
		{#if data.asksMachine}
			<fieldset class="software">
				<legend class="field-label">A separate question to ask {narrator.trim() || 'the narrator'}</legend>
				<blockquote>“May a computer program write down a first draft of what you said? The sound goes to Cloudflare, the company whose computers hold this archive. Cloudflare says it does not keep the sound or train AI with it. A person then corrects every line.”</blockquote>
				<label class="check"><input type="radio" name="machine" value="yes" bind:group={machine} /> <span>They said yes</span></label>
				<label class="check"><input type="radio" name="machine" value="no" bind:group={machine} /> <span>They said no</span></label>
				<label class="check"><input type="radio" name="machine" value="" bind:group={machine} /> <span>I have not asked. This counts as no until they answer.</span></label>
				<p class="muted small">Agreeing to be recorded is not a yes to this. They can change their answer on their review page.</p>
			</fieldset>
		{/if}
		<div class="field"><label for="note">Anything to note about consent <span class="muted">(optional)</span></label><textarea id="note" rows="2" bind:value={consentNote}></textarea></div>
	{:else if step === 2}
		<h2>The recording</h2>
		<div class="tabs" role="tablist">
			<button type="button" role="tab" aria-selected={mode === 'record'} onclick={() => (mode = 'record')}>Record here</button>
			<button type="button" role="tab" aria-selected={mode === 'upload'} onclick={() => (mode = 'upload')}>Upload a recording</button>
		</div>
		{#if recording && recording.session}
			<p class="notice good">A recording is ready: {formatBytes(recording.blob.size)}. <button class="link-btn" type="button" onclick={() => (recording = null)}>Record a new one</button></p>
		{:else if mode === 'record'}
			<Recorder label={narrator.trim() || 'Interview'} onrecorded={recorded} />
		{:else}
			<div class="field">
				<label for="upload">A sound or video file</label>
				<input id="upload" type="file" accept="audio/*,video/*" onchange={chosen} />
				<span class="hint">From a recorder or a phone. Any length.</span>
			</div>
			{#if recording}<p class="muted">{recording.name} · {formatBytes(recording.blob.size)}</p>{/if}
		{/if}
	{:else}
		<h2>Save the interview</h2>
		<dl class="facts">
			<dt class="label">Narrator</dt><dd>{narrator}</dd>
			{#if data.asksMachine}<dt class="label">Software draft</dt><dd>{machine === 'yes' ? 'They said yes' : machine === 'no' ? 'They said no' : 'Not asked, so no'}</dd>{/if}
			{#if interviewer}<dt class="label">Interviewer</dt><dd>{interviewer}</dd>{/if}
			<dt class="label">Recorded</dt><dd>{recordedOn}{recordedWhere ? `, ${recordedWhere}` : ''}</dd>
			<dt class="label">Consent</dt><dd>{CONSENT[consent]}</dd>
			<dt class="label">Recording</dt><dd>{recording?.name} · {formatBytes(recording?.blob.size ?? 0)}</dd>
		</dl>
		<div class="field"><label for="summary">What it covers <span class="muted">(optional)</span></label><textarea id="summary" rows="3" bind:value={summary} placeholder="Growing up on Canal Row, the mill closing, the 1952 flood."></textarea></div>
		<p class="muted small">It will be a private draft. Next you can add a transcript and send {narrator.trim() || 'the narrator'} a link to review it.</p>
		{#if saving}
			<div class="progress" aria-live="polite"><span>{progress}</span><span class="bar"><span style:width="{fraction * 100}%"></span></span></div>
		{/if}
	{/if}

	{#if problem}<p class="notice" role="alert">{problem}</p>{/if}

	<div class="nav">
		{#if step > 0}<button class="btn quiet" type="button" onclick={() => (step -= 1)} disabled={saving}>Back</button>{:else}<span></span>{/if}
		{#if step < 3}
			<button class="btn" type="button" onclick={() => (step += 1)} disabled={!canGo}>Continue</button>
		{:else}
			<button class="btn" type="button" onclick={save} disabled={saving || !recording}>{saving ? 'Saving…' : 'Save as a draft'}</button>
		{/if}
	</div>
</div>

<style>
	.stepper {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 0.5rem;
		margin: 1.75rem 0 1.25rem;
		padding: 0;
		list-style: none;
	}
	.stepper li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.5rem;
		padding: 0.55rem 0.75rem 0.55rem 0;
		border-top: 2px solid var(--rule);
		color: var(--ink-3);
		font-size: 0.92rem;
	}
	.stepper li.done {
		border-top-color: var(--good);
		color: var(--ink-2);
	}
	.stepper li.here {
		border-top-color: var(--accent-text);
		color: var(--ink);
	}
	.n {
		font-size: 0.78rem;
	}
	.panel {
		max-width: 46rem;
		padding: clamp(1.25rem, 3vw, 2rem);
		background: var(--raised);
		border: 1px solid var(--rule);
		border-radius: var(--r);
	}
	.panel h2 {
		margin: 0 0 1.25rem;
		font-size: 1.6rem;
	}
	.pair {
		display: grid;
		align-items: start;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: 0 1rem;
	}
	fieldset {
		margin: 0.75rem 0 1rem;
		padding: 0;
		border: 0;
	}
	.software {
		margin: 0 0 1.25rem;
		padding-top: 1.25rem;
		border-top: 1px solid var(--rule);
	}
	.software blockquote {
		margin: 0.5rem 0 0.75rem;
		padding-left: 1rem;
		border-left: 2px solid var(--rule-2);
		font-family: var(--read);
		font-size: 1.08rem;
	}
	.choices {
		display: grid;
		gap: 0.6rem;
		margin-bottom: 1.25rem;
	}
	.choice {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.75rem;
		padding: 0.9rem 1rem;
		border: 1px solid var(--rule);
		border-radius: var(--r);
		cursor: pointer;
		transition: border-color 0.2s;
	}
	.choice:hover {
		border-color: var(--rule-2);
	}
	.choice.on {
		border-color: var(--accent-text);
		box-shadow: inset 0 0 0 1px var(--accent-text);
	}
	.choice span {
		display: grid;
		gap: 0.15rem;
	}
	.choice .muted {
		font-size: 0.92rem;
	}
	.tabs {
		display: flex;
		gap: 1.25rem;
		margin-bottom: 1.25rem;
		border-bottom: 1px solid var(--rule);
	}
	.tabs button {
		padding: 0.4rem 0 0.6rem;
		border: 0;
		border-bottom: 2px solid transparent;
		background: none;
		color: var(--ink-2);
		font: inherit;
		cursor: pointer;
		margin-bottom: -1px;
	}
	.tabs button[aria-selected='true'] {
		color: var(--ink);
		border-bottom-color: var(--accent-text);
	}
	.facts {
		display: grid;
		grid-template-columns: 8rem 1fr;
		gap: 0.4rem 1rem;
		margin: 0 0 1.25rem;
	}
	.facts dd {
		margin: 0;
	}
	.progress {
		display: grid;
		gap: 0.4rem;
		font-size: 0.92rem;
	}
	.progress .bar {
		height: 3px;
		background: var(--wash);
		border-radius: var(--r);
		overflow: hidden;
	}
	.progress .bar span {
		display: block;
		height: 100%;
		background: var(--accent-text);
		transition: width 0.2s;
	}
	.nav {
		display: flex;
		justify-content: space-between;
		margin-top: 1.75rem;
		padding-top: 1.25rem;
		border-top: 1px solid var(--rule);
	}
	.leftovers {
		max-width: 46rem;
		margin-top: 1.25rem;
	}
	.leftovers .spread {
		gap: 0.5rem 1rem;
		flex-wrap: wrap;
	}
</style>
