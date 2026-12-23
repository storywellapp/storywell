<script lang="ts">
	import type { PageProps } from './$types';
	import { goto } from '$app/navigation';
	import { describePrepared, prepareFile, titleFromFileName, uploadBlob, type Prepared } from '#lib/client/intake.ts';
	import { formatBytes } from '#lib/shared/dates.ts';

	let { data }: PageProps = $props();

	interface Entry {
		key: number;
		file: File;
		title: string;
		date_text: string;
		stage: string;
		fraction: number;
		prepared: Prepared | null;
		problem: string;
	}

	let entries = $state<Entry[]>([]);
	let name = $state('');
	let contact = $state('');
	let relation = $state('');
	let message = $state('');
	let agreed = $state(false);
	let terms = $state({ show_public: true, allow_download: true, allow_search: true, allow_ai: false });
	let busy = $state(false);
	let problem = $state('');
	let nextKey = 0;

	/** A small picture of each, so that nobody has to name “IMG 4101” from memory. */
	const pictures = new Map<number, string>();
	function picture(entry: Entry) {
		if (!pictures.has(entry.key)) pictures.set(entry.key, URL.createObjectURL(entry.prepared!.thumb!));
		return pictures.get(entry.key)!;
	}
	const ready = $derived(entries.length > 0 && entries.every((entry) => entry.prepared || entry.problem));
	const usable = $derived(entries.filter((entry) => entry.prepared));

	async function add(files: FileList) {
		const added = [...files].map((file) =>
			entries[
				entries.push({
					key: nextKey++,
					file,
					title: titleFromFileName(file.name),
					date_text: '',
					stage: 'Waiting',
					fraction: 0,
					prepared: null,
					problem: ''
				}) - 1
			]
		);
		for (const entry of added) {
			try {
				entry.prepared = await prepareFile(entry.file, (stage, fraction = 0) => {
					entry.stage = stage;
					entry.fraction = fraction;
				});
				entry.stage = 'Ready';
			} catch {
				entry.problem = 'This file could not be read.';
			}
		}
	}

	async function send(event: SubmitEvent) {
		event.preventDefault();
		if (!data.open) return;
		busy = true;
		problem = '';
		const endpoint = `/deposit/${data.token}/upload`;
		try {
			for (const entry of usable) {
				const prepared = entry.prepared!;
				await uploadBlob(endpoint, entry.file, prepared.sha256, prepared.mime, (stage, fraction = 0) => {
					entry.stage = stage;
					entry.fraction = fraction;
				});
				if (prepared.thumb && prepared.thumbSha256) {
					await uploadBlob(endpoint, prepared.thumb, prepared.thumbSha256, prepared.thumb.type);
				}
				entry.stage = 'Sent';
			}
			const response = await fetch(`/deposit/${data.token}/submit`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					name,
					contact,
					relation,
					message,
					agreed,
					agreementId: data.agreement?.id,
					terms,
					items: usable.map((entry) => ({
						title: entry.title,
						date_text: entry.date_text,
						// A steward makes the web copy, so that a slow link sends less.
						file: { ...describePrepared(entry.prepared!), web: null }
					}))
				})
			});
			const result = (await response.json()) as { receipt: string; message: string };
			if (!response.ok) throw new Error(result.message);
			await goto(result.receipt);
		} catch (error) {
			problem = (error as Error).message || 'That did not work. Please try again.';
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>Share your work · {data.site.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page narrow">
	{#if !data.open}
		<h1>This link has ended</h1>
		<p class="lede">Deposit links work for a limited time. Ask a steward for a new one.</p>
	{:else}
		<p class="label">{data.collectionTitle}</p>
		<h1>Share your work</h1>
		<p class="lede">You do not need an account. Stewards will read what you send, and nothing becomes public until they have.</p>
		{#if data.note}<p class="notice">{data.note}</p>{/if}

		<form onsubmit={send}>
			<fieldset>
				<legend><h2>Your files</h2></legend>
				<label class="drop">
					<input class="visually-hidden" type="file" multiple onchange={(event) => event.currentTarget.files && add(event.currentTarget.files)} />
					<span class="big">Choose files</span>
					<span class="muted">Text in a PDF is read here on your device, so the stewards can search it.</span>
				</label>
				{#each entries as entry (entry.key)}
					<div class="entry">
						{#if entry.problem}
							<p class="notice">{entry.file.name}: {entry.problem}</p>
						{:else}
							{#if entry.prepared?.thumb}<img class="preview" src={picture(entry)} alt="" />{/if}
							<div class="field"><label for="t{entry.key}">Title</label><input id="t{entry.key}" type="text" bind:value={entry.title} /></div>
							<div class="field"><label for="d{entry.key}">Date</label><input id="d{entry.key}" type="text" bind:value={entry.date_text} placeholder="2019" /></div>
							<p class="label">{entry.file.name} · {formatBytes(entry.file.size)} · {entry.stage}</p>
							{#if entry.prepared?.location}<p class="muted">This file may carry the place where it was made. The stewards keep it exactly as you send it, and {entry.prepared.web ? 'visitors get a copy without the place' : 'visitors cannot open it unless a steward decides they may'}.</p>{/if}
						{/if}
					</div>
				{/each}
			</fieldset>

			<fieldset>
				<legend><h2>About you</h2></legend>
				<div class="field"><label for="name">Your name</label><input id="name" type="text" bind:value={name} required autocomplete="name" /><span class="hint">Stays with your work so you are credited.</span></div>
				<div class="field"><label for="relation">Your connection to this work <span class="muted">(optional)</span></label><input id="relation" type="text" bind:value={relation} placeholder="Graduate student, descendant, family member" /></div>
				<div class="field"><label for="contact">How can stewards reach you? <span class="muted">(optional)</span></label><input id="contact" type="text" bind:value={contact} /><span class="hint">Deleted 30 days after a decision.</span></div>
				<div class="field"><label for="message">Anything they should know? <span class="muted">(optional)</span></label><textarea id="message" bind:value={message} rows="3"></textarea></div>
			</fieldset>

			<fieldset>
				<legend><h2>What may we do with it?</h2></legend>
				<p class="muted">A safe copy is always kept. The rest is up to you, and you can change your mind.</p>
				<label class="check"><input type="checkbox" bind:checked={terms.show_public} /> <span>Show it publicly</span></label>
				<label class="check"><input type="checkbox" bind:checked={terms.allow_download} /> <span>Let people download it</span></label>
				<label class="check"><input type="checkbox" bind:checked={terms.allow_search} /> <span>Let people search its text</span></label>
				<label class="check"><input type="checkbox" bind:checked={terms.allow_ai} /> <span>Allow AI tools to process it <span class="muted">(off unless you say yes)</span></span></label>
			</fieldset>

			<fieldset>
				<legend><h2>The agreement</h2></legend>
				<div class="agreement">{data.agreement?.body}</div>
				<label class="check"><input type="checkbox" bind:checked={agreed} required /> <span>I have read this and I agree.</span></label>
			</fieldset>

			{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
			<button class="btn" disabled={busy || !ready || usable.length === 0 || !agreed || !name.trim()}>
				{busy ? 'Sending' : 'Send to the stewards'}
			</button>
		</form>
	{/if}
</div>

<style>
	.narrow {
		max-width: 40rem;
		padding-block: 3rem;
	}
	h1 {
		margin-block: 0.4rem 1rem;
		font-size: clamp(2.4rem, 6vw, 3.5rem);
	}
	h2 {
		font-size: 1.5rem;
	}
	fieldset {
		border: 0;
		border-top: 1px solid var(--rule);
		padding: 1rem 0 1.5rem;
		margin: 0;
	}
	legend {
		padding: 0;
		float: left;
		width: 100%;
		margin-bottom: 0.75rem;
	}
	legend + * {
		clear: both;
	}
	.drop {
		display: grid;
		gap: 0.2rem;
		justify-items: center;
		text-align: center;
		padding: 2.25rem 1rem;
		border: 1px dashed var(--rule-2);
		background: var(--raised);
		cursor: pointer;
	}
	.drop:hover,
	.drop:focus-within {
		border-color: var(--accent-text);
	}
	.big {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.5rem;
	}
	.preview {
		display: block;
		max-width: 100%;
		max-height: 9rem;
		margin-bottom: 0.75rem;
	}
	.entry {
		margin-top: 1rem;
		padding-top: 1rem;
		border-top: 1px solid var(--rule);
	}
	.agreement {
		white-space: pre-line;
		max-height: 18rem;
		overflow-y: auto;
		padding: 0.85rem 1rem;
		background: var(--wash);
		font-size: 0.975rem;
		margin-bottom: 0.75rem;
	}
	form {
		margin-top: 2rem;
	}
</style>
