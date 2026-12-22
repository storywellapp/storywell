<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { makeWebCopy } from '#lib/client/intake.ts';
	import { formatBytes } from '#lib/shared/dates.ts';
	import { browsersShow } from '#lib/shared/photo.ts';
	import ReadWords from './ReadWords.svelte';

	interface Kept {
		id: string;
		name: string;
		mime: string;
		size: number;
		sha256: string;
		pages: number | null;
		text_state: string;
		text_source: string;
		text_checked_at: number | null;
		width: number | null;
		height: number | null;
		location: number | null;
		original_open: number;
		web_width: number | null;
		web_height: number | null;
		web_size: number | null;
		wordPages: number;
		machinePages: number;
	}

	/** One file of an item, as the people who look after it see it. */
	let {
		file,
		itemId,
		number,
		count,
		first,
		steward,
		published
	}: { file: Kept; itemId: string; number: number; count: number; first: number; steward: boolean; published: boolean } = $props();

	const picture = $derived(file.mime.startsWith('image/') && file.mime !== 'image/svg+xml');
	const readable = $derived(picture || file.mime === 'application/pdf');
	const pages = $derived(file.pages ?? 1);
	const held = $derived(picture && !file.original_open && (file.location === 1 || file.location === 2));
	const large = $derived(Math.max(file.width ?? 0, file.height ?? 0) > 2000);
	const wants = $derived(picture && file.web_width === null && (file.width === null || large || held || !browsersShow(file.mime)));

	let busy = $state(false);
	let problem = $state('');
	let done = $state('');

	async function copy(chosen?: File) {
		busy = true;
		problem = done = '';
		try {
			const { made, movedToReview } = await makeWebCopy(file, chosen);
			if (made) done = movedToReview ? 'The copy is saved. The item has gone back for review, and it is hidden until a second steward approves it.' : 'The copy is saved.';
			else problem = chosen ? 'That file could not be opened as a picture. Please choose a JPEG.' : 'This browser cannot open this picture. Save it as a JPEG with other software, and add that copy here.';
			await invalidateAll();
		} catch (error) {
			problem = (error as Error).message;
		}
		busy = false;
	}

	const wordsState = $derived.by(() => {
		if (file.wordPages === 0) return file.text_source === 'machine' ? 'No printed words were found.' : readable ? 'No words yet, so search cannot find what it says.' : '';
		const some = pages > 1 ? `${file.wordPages} of ${pages} pages have words.` : 'It has words.';
		if (file.machinePages === 0) return some;
		return `${some} ${file.text_checked_at ? 'They were read by software, and a steward has checked them.' : 'They were read by software and may contain mistakes.'}`;
	});
</script>

<li>
	<p>
		{#if count > 1}<span class="label">Page {first}{pages > 1 ? ` to ${first + pages - 1}` : ''}</span><br />{/if}
		<a href="/file/{file.id}/{encodeURIComponent(file.name)}">{file.name}</a>
	</p>
	<p class="label">
		{formatBytes(file.size)}{#if file.width}&#32;· {file.width} × {file.height} pixels{/if}{#if file.pages}&#32;· {file.pages} {file.pages === 1 ? 'page' : 'pages'}{/if}{#if file.web_size}&#32;· web copy {formatBytes(file.web_size)}{/if}
	</p>
	<p class="label hash">SHA-256 {file.sha256}</p>
	{#if count > 1}
		<div class="row tools">
			<form method="POST" action="?/move" use:enhance>
				<input type="hidden" name="file" value={file.id} />
				<button class="btn quiet" name="step" value="-1" disabled={number === 1} aria-label="Move {file.name} earlier">Move earlier</button>
				<button class="btn quiet" name="step" value="1" disabled={number === count} aria-label="Move {file.name} later">Move later</button>
			</form>
		</div>
	{/if}

	{#if picture && file.location}
		<div class="notice place">
			<p>
				{#if file.location === 1}<strong>This picture carries the place where it was taken.</strong>{:else}<strong>Storywell could not tell whether this picture carries the place where it was taken.</strong>{/if}
				{#if file.original_open}A steward has said the original may be public, so anyone who can open this item can download it and see where it was taken.
				{:else if file.web_width}Only stewards can open the original. Visitors get the web copy, which does not say where it was taken.
				{:else}Only stewards can open the original. Visitors will see nothing until there is a web copy.{/if}
			</p>
			{#if steward}
				<form method="POST" action="?/original" use:enhance>
					<input type="hidden" name="file" value={file.id} />
					{#if file.original_open}
						<button class="btn quiet" name="open" value="0">Keep the original for stewards only</button>
					{:else}
						<details>
							<summary>Let visitors have the original</summary>
							<p class="muted">Do this only if the place is not a secret, and nobody’s home, grave or safety is touched by it.{#if published} The item goes back for review first.{/if}</p>
							<button class="btn quiet" name="open" value="1">The original may be public</button>
						</details>
					{/if}
				</form>
			{/if}
		</div>
	{/if}

	{#if wants}
		<div class="tools">
			<p class="muted">
				{#if !browsersShow(file.mime)}Browsers cannot show this kind of picture, so visitors need a web copy.
				{:else if held}Visitors need a web copy before they can see this.
				{:else}A web-size copy makes this quicker to open. The original stays as it is.{/if}
			</p>
			<div class="row">
				<button type="button" class="btn quiet" disabled={busy} onclick={() => copy()}>{busy ? 'Making the copy' : 'Make a web copy'}</button>
			</div>
		</div>
	{/if}
	{#if picture && !browsersShow(file.mime)}
		<label class="btn quiet choose">
			{file.web_width ? 'Use a different JPEG copy' : 'Add a JPEG copy'}
			<input class="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onchange={(event) => event.currentTarget.files?.[0] && copy(event.currentTarget.files[0])} />
		</label>
	{/if}
	{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
	{#if done}<p class="notice good" role="status">{done}</p>{/if}

	{#if readable}
		<p class="words">{wordsState}</p>
		<div class="row tools">
			<a class="btn quiet" href="/desk/items/{itemId}/words?page={first}">{file.wordPages ? 'Correct the words' : 'Type out the words'}</a>
			{#if file.machinePages && !file.text_checked_at && steward}
				<form method="POST" action="?/wordsChecked" use:enhance>
					<input type="hidden" name="file" value={file.id} />
					<button class="btn quiet">Mark the words as checked</button>
				</form>
			{/if}
		</div>
		{#if file.wordPages < pages || file.machinePages}
			<details>
				<summary>{file.machinePages && file.wordPages >= pages ? 'Read it again with software' : 'Read the printed words with software'}</summary>
				<p class="muted">This happens in your browser. The picture is not sent to anyone. It reads English print and typewriting, and it does not read handwriting.{#if published} New words send a published item back for review, and it is hidden until a second steward approves it.{/if}</p>
				<ReadWords scans={[{ ...file, label: file.name }]} again={file.wordPages >= pages} ondone={invalidateAll} />
			</details>
		{/if}
	{:else}
		<details>
			<summary>Add a transcription</summary>
			<form method="POST" action="?/transcribe" use:enhance class="stack">
				<input type="hidden" name="file" value={file.id} />
				<div class="field"><label for="page-{file.id}">Page</label><input id="page-{file.id}" name="page" type="number" min="1" value="1" /></div>
				<div class="field"><label for="text-{file.id}">Text</label><textarea id="text-{file.id}" name="body" rows="6"></textarea><span class="hint">Makes this page searchable, and readable with a screen reader. For recordings, paste the whole transcript as page 1.</span></div>
				<button class="btn quiet">Save the text</button>
			</form>
		</details>
	{/if}
</li>

<style>
	li {
		border-bottom: 1px solid var(--rule);
		padding: 0.85rem 0 1.1rem;
	}
	li:first-child {
		padding-top: 0;
	}
	li:last-child {
		border-bottom: 0;
	}
	p {
		margin: 0.1rem 0;
	}
	.hash {
		overflow-wrap: anywhere;
		max-width: none;
	}
	.tools {
		margin-top: 0.6rem;
	}
	.tools .row {
		margin-top: 0.4rem;
	}
	.place {
		margin: 0.8rem 0;
		max-width: 44rem;
	}
	.place form {
		margin-top: 0.5rem;
	}
	.place .btn {
		margin-top: 0.4rem;
	}
	.choose {
		margin-top: 0.6rem;
	}
	.choose:focus-within {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
	}
	.words {
		margin-top: 0.9rem;
	}
	summary {
		cursor: pointer;
		padding-block: 0.6rem;
	}
	details form {
		max-width: 36rem;
	}
	details .muted {
		margin-bottom: 0.7rem;
	}
	.notice {
		margin-top: 0.6rem;
	}
</style>
