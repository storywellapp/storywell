<script lang="ts" module>
	export interface Recorded {
		accession: string;
		title: string;
	}
</script>

<script lang="ts">
	/**
	 * Records a voice for a stop. It is saved as an ordinary interview, a private
	 * draft like any other, so who agreed to what is written down in the same place.
	 */
	import Recorder from '#lib/components/Recorder.svelte';
	import { hashBlob, uploadBlob } from '#lib/client/intake.ts';
	import { forget } from '#lib/client/recorder.ts';

	let { collection, me }: { collection: string; me: string } = $props();
	let dialog: HTMLDialogElement;
	let open = $state(false);
	let speaker = $state('');
	let place = $state('');
	let agreed = $state(false);
	let kept = $state<{ blob: Blob; mime: string; session: string } | null>(null);
	let saving = $state('');
	let problem = $state('');
	let answer: ((made: Recorded | null) => void) | null = null;

	export function record(where: string): Promise<Recorded | null> {
		[speaker, place, agreed, kept, problem, open] = [me, where, false, null, '', true];
		dialog.showModal();
		return new Promise((resolve) => (answer = resolve));
	}
	function finish(made: Recorded | null) {
		answer?.(made);
		answer = null;
		open = false;
		dialog.close();
	}

	async function save() {
		if (!kept) return;
		problem = '';
		try {
			saving = 'Sending the recording…';
			const sha256 = await hashBlob(kept.blob);
			await uploadBlob('/desk/api/blob', kept.blob, sha256, kept.mime, (_stage, part = 0) => (saving = `Sending the recording, ${Math.round(part * 100)}%`));
			const day = new Date().toISOString().slice(0, 10);
			const safe = speaker.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'voice';
			const response = await fetch('/desk/api/interviews', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					collectionId: collection,
					narrator: speaker.trim(),
					interviewer: me,
					recorded_on: day,
					recorded_where: place,
					consent_method: 'recorded',
					consent_note: 'Recorded for a stop on a tour.',
					summary: `Recorded for a tour, at ${place}.`,
					file: { sha256, name: `${safe}-${day}.${kept.mime === 'audio/mp4' ? 'm4a' : kept.mime.includes('mp4') ? 'mp4' : 'webm'}` }
				})
			});
			const made = (await response.json().catch(() => ({}))) as { accession?: string; message?: string };
			if (!response.ok || !made.accession) throw new Error(made.message ?? 'The recording could not be saved.');
			await forget(kept.session);
			finish({ accession: made.accession, title: `Interview with ${speaker.trim()}` });
		} catch (trouble) {
			problem = `${(trouble as Error).message} The recording is still on this device.`;
		} finally {
			saving = '';
		}
	}
</script>

<dialog bind:this={dialog} aria-labelledby="record-title" onclose={() => finish(null)}>
	<h2 id="record-title">Record a voice for this stop</h2>
	<div class="field"><label for="rh-who">Who is speaking</label><input id="rh-who" type="text" bind:value={speaker} /></div>
	<label class="check"><input type="checkbox" bind:checked={agreed} /> <span>They know this is for a public tour, and they will say at the start of the recording that they agree. If it is you, say so too.</span></label>
	{#if open && speaker.trim() && agreed}
		{#if kept}
			<p class="notice good">The recording is ready to save.</p>
		{:else}
			<Recorder label={speaker.trim()} onrecorded={(blob, mime, session) => (kept = { blob, mime, session })} />
		{/if}
	{/if}
	{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
	<p class="hint">It is saved with the interviews, as a private draft. Visitors hear it once the interview is published there. A minute or less is best at a stop.</p>
	<div class="row">
		<button type="button" class="btn" disabled={!kept || saving !== ''} onclick={save}>{saving || 'Save the recording'}</button>
		<button type="button" class="btn quiet" onclick={() => finish(null)}>Cancel</button>
	</div>
</dialog>

<style>
	dialog {
		width: min(100vw - 1.5rem, 40rem);
		padding: 1.25rem;
		border: 1px solid var(--rule);
		border-radius: var(--r-2);
		background: var(--ground);
		color: var(--ink);
	}
	h2 {
		margin: 0 0 0.75rem;
		font-size: 1.5rem;
	}
	.check {
		margin-bottom: 1rem;
	}
</style>
