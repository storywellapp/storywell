<script lang="ts">
	import HelpLink from '#lib/components/HelpLink.svelte';
	import type { PageProps } from './$types';
	import { goto } from '$app/navigation';
	import { guessKind, prepareFile, titleFromFileName, uploadBlob, type Prepared } from '#lib/client/intake.ts';
	import { formatBytes } from '#lib/shared/dates.ts';
	import KindSelect from '#lib/components/KindSelect.svelte';

	let { data }: PageProps = $props();

	interface Entry {
		key: number;
		file: File;
		title: string;
		kind: string;
		date_text: string;
		stage: string;
		fraction: number;
		prepared: Prepared | null;
		problem: string;
		saved: string | null;
		duplicateOf: string | null;
	}

	let entries = $state<Entry[]>([]);
	let dragging = $state(false);
	let saving = $state(false);
	let nextKey = 0;
	// Said once for the whole batch, because one box or one body of work usually shares them.
	let shared = $state({ creator: '', series: '', rights_holder: '' });

	const ready = $derived(entries.filter((entry) => entry.prepared && !entry.saved));
	const allSaved = $derived(entries.length > 0 && entries.every((entry) => entry.saved));

	async function add(files: FileList | File[]) {
		for (const file of files) {
			const entry: Entry = {
				key: nextKey++,
				file,
				title: titleFromFileName(file.name),
				kind: guessKind(file.type),
				date_text: '',
				stage: 'Waiting',
				fraction: 0,
				prepared: null,
				problem: '',
				saved: null,
				duplicateOf: null
			};
			entries.push(entry);
		}
		for (const entry of entries.filter((e) => !e.prepared && !e.problem && e.stage === 'Waiting')) {
			await prepare(entry);
		}
	}

	async function prepare(entry: Entry) {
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

	async function saveAll() {
		saving = true;
		for (const entry of ready) {
			const prepared = entry.prepared!;
			try {
				entry.stage = 'Sending';
				await uploadBlob('/desk/api/blob', entry.file, prepared.sha256, prepared.mime, (stage, fraction = 0) => {
					entry.stage = stage;
					entry.fraction = fraction;
				});
				if (prepared.thumb && prepared.thumbSha256) {
					await uploadBlob('/desk/api/blob', prepared.thumb, prepared.thumbSha256, 'image/webp');
				}
				const response = await fetch('/desk/api/items', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						collectionId: data.active?.id,
						title: entry.title,
						kind: entry.kind,
						date_text: entry.date_text,
						...shared,
						file: {
							sha256: prepared.sha256,
							name: prepared.name,
							pages: prepared.pages,
							textState: prepared.textState,
							passages: prepared.passages,
							thumbSha256: prepared.thumbSha256
						}
					})
				});
				if (!response.ok) throw new Error();
				const result = (await response.json()) as { id: string; accession: string; duplicateOf: string | null };
				entry.saved = result.id;
				entry.duplicateOf = result.duplicateOf;
				entry.stage = `Saved as ${result.accession}`;
			} catch (error) {
				entry.problem = (error as Error).message || 'This file could not be saved.';
			}
		}
		saving = false;
	}

	function drop(event: DragEvent) {
		event.preventDefault();
		dragging = false;
		if (event.dataTransfer?.files.length) add(event.dataTransfer.files);
	}
</script>

<svelte:head><title>Add · Desk</title></svelte:head>

<div class="page-head"><h1>Add to the archive</h1><HelpLink topic="adding-something" /></div>
<p class="lede">Everything you add starts as a private draft.</p>

{#if data.features.interviews}
<a class="interview-card" href="/desk/interviews/new">
	<span class="mic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11z" /></svg></span>
	<span><strong>Record an interview</strong><span class="muted">Consent, the recording, and the narrator’s review, in four steps.</span></span>
	<span class="go" aria-hidden="true">→</span>
</a>
{/if}

<p class="many">Do you have a list already? <a href="/desk/import">Bring in a spreadsheet</a> with a row for each item, and the scans that go with it.</p>

<label
	class="drop"
	class:over={dragging}
	ondragover={(event) => {
		event.preventDefault();
		dragging = true;
	}}
	ondragleave={() => (dragging = false)}
	ondrop={drop}
>
	<input class="visually-hidden" type="file" multiple onchange={(event) => event.currentTarget.files && add(event.currentTarget.files)} />
	<span class="big">Drop files here, or choose them</span>
	<span class="muted">Papers, photographs, recordings, scans. Text in PDFs is read here in your browser.</span>
</label>

{#if entries.length}
	{#if !allSaved}
		<fieldset class="shared">
			<legend>The same for all of these <span class="muted">(optional)</span></legend>
			<div class="field"><label for="shared-creator">By</label><input id="shared-creator" type="text" bind:value={shared.creator} maxlength="300" /></div>
			<div class="field"><label for="shared-series">Part of</label><input id="shared-series" type="text" bind:value={shared.series} maxlength="300" placeholder="Auburn Avenue, 1978-1984" /></div>
			<div class="field"><label for="shared-rights">Who to credit for the rights</label><input id="shared-rights" type="text" bind:value={shared.rights_holder} maxlength="300" /></div>
		</fieldset>
	{/if}
	<ul class="rows entries">
		{#each entries as entry (entry.key)}
			<li>
				<div class="meta">
					<span class="number name">{entry.file.name}</span>
					<span class="label">{formatBytes(entry.file.size)}</span>
				</div>
				{#if entry.problem}
					<p class="notice" role="alert">{entry.problem}</p>
				{:else if entry.saved}
					<p>
						<a href="/desk/items/{entry.saved}">{entry.title}</a>
						<span class="label">{entry.stage}</span>
					</p>
					{#if entry.duplicateOf}
						<p class="notice">This exact file is already in the collection as <a href="/i/{entry.duplicateOf}">{entry.duplicateOf}</a>.</p>
					{/if}
				{:else}
					<div class="fields">
						<div class="field title">
							<label for="t{entry.key}">Title</label>
							<input id="t{entry.key}" type="text" bind:value={entry.title} />
						</div>
						<div class="field">
							<label for="k{entry.key}">Kind</label>
							<KindSelect id="k{entry.key}" bind:value={entry.kind} collectionKind={data.active?.kind} />
						</div>
						<div class="field">
							<label for="d{entry.key}">Date</label>
							<input id="d{entry.key}" type="text" bind:value={entry.date_text} placeholder="about 1890" />
						</div>
					</div>
					<div class="progress" aria-live="polite">
						<span class="label">{entry.stage}</span>
						{#if entry.stage !== 'Ready'}<progress value={entry.fraction} max="1"></progress>{/if}
						{#if entry.prepared?.textState === 'needs_ocr'}
							<span class="label warn">This looks like a scan, so its words will not be searchable yet.</span>
						{:else if entry.prepared?.pages}
							<span class="label">{entry.prepared.pages} {entry.prepared.pages === 1 ? 'page' : 'pages'} read</span>
						{/if}
					</div>
				{/if}
			</li>
		{/each}
	</ul>

	<div class="row actions">
		{#if allSaved}
			<button class="btn" onclick={() => goto('/desk?tab=drafts')}>See your drafts</button>
			<button class="btn quiet" onclick={() => (entries = [])}>Add more</button>
		{:else}
			<button class="btn" onclick={saveAll} disabled={saving || ready.length === 0}>
				{saving ? 'Saving' : `Save ${ready.length} as ${ready.length === 1 ? 'a draft' : 'drafts'}`}
			</button>
		{/if}
	</div>
{/if}

<style>
	.interview-card {
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: center;
		gap: 1rem;
		max-width: 40rem;
		margin: 1.25rem 0 1.5rem;
		padding: 0.9rem 1.1rem;
		border: 1px solid var(--rule);
		border-radius: 6px;
		background: var(--raised);
		color: inherit;
		text-decoration: none;
		transition: border-color 0.2s;
	}
	.interview-card:hover {
		border-color: var(--accent-text);
	}
	.interview-card > span:nth-child(2) {
		display: grid;
		gap: 0.1rem;
	}
	.interview-card .muted {
		font-size: 0.92rem;
	}
	.mic {
		display: grid;
		place-items: center;
		width: 2.4rem;
		height: 2.4rem;
		border-radius: 50%;
		background: color-mix(in srgb, var(--accent-text) 10%, transparent);
		color: var(--accent-text);
	}
	.mic svg {
		width: 1.2rem;
		fill: currentColor;
	}
	.go {
		color: var(--ink-3);
		transition: transform 0.2s var(--ease);
	}
	.interview-card:hover .go {
		transform: translateX(3px);
		color: var(--accent-text);
	}
	.lede {
		margin-bottom: 1.5rem;
	}
	.many {
		margin-bottom: 1.5rem;
	}
	.drop {
		display: grid;
		gap: 0.3rem;
		justify-items: center;
		text-align: center;
		padding: clamp(2.5rem, 8vw, 4.5rem) 1.25rem;
		border: 1px dashed var(--rule-2);
		background: var(--raised);
		cursor: pointer;
		transition:
			border-color 0.15s,
			background 0.15s;
	}
	.drop:hover,
	.drop.over {
		border-color: var(--accent-text);
		background: var(--wash);
	}
	.drop:focus-within {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
	}
	.big {
		font-family: var(--serif);
		font-size: clamp(1.4rem, 3vw, 1.85rem);
	}
	.shared {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
		gap: 0 0.75rem;
		margin: 2rem 0 0;
		padding: 0;
		border: 0;
	}
	.shared legend {
		margin-bottom: 0.6rem;
		padding: 0;
		font-weight: 500;
	}
	.entries {
		margin-top: 1rem;
	}
	.meta {
		display: flex;
		gap: 0.75rem;
		align-items: baseline;
		margin-bottom: 0.4rem;
	}
	.name {
		white-space: normal;
		overflow-wrap: anywhere;
	}
	.fields {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 12rem 10rem;
		gap: 0 0.75rem;
	}
	.field {
		margin-bottom: 0.5rem;
	}
	.progress {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem 0.75rem;
	}
	progress {
		width: 8rem;
		height: 0.3rem;
		accent-color: var(--accent);
	}
	.warn {
		color: var(--warn);
	}
	.actions {
		margin-top: 1.5rem;
	}
	@media (max-width: 44rem) {
		.fields {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
