<script lang="ts">
	import { enhance } from '#lib/client/forms.ts';
	import { invalidateAll } from '$app/navigation';
	import { hashBlob, makeWebCopy, post, uploadBlob } from '#lib/client/intake.ts';
	import { usePasskey } from '#lib/client/passkey.ts';
	import { smallOf } from '#lib/client/private.ts';
	import { HEAVY_GLB, isGlbName, LARGEST_GLB } from '#lib/room/glb.ts';
	import { formatBytes } from '#lib/shared/dates.ts';
	import { browsersShow, whatItSays } from '#lib/shared/photo.ts';
	import CoverFaces from './CoverFaces.svelte';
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
		public_copy: number;
		small_only: number;
		wordPages: number;
		machinePages: number;
	}

	/** One file of an item, as the people who look after it see it. */
	let {
		file,
		itemId,
		accession,
		number,
		count,
		first,
		steward,
		published,
		thumb = null
	}: {
		file: Kept;
		itemId: string;
		accession: string;
		number: number;
		count: number;
		first: number;
		steward: boolean;
		/** Published, in a collection where changes go back to a second steward. */
		published: boolean;
		/** The small picture that stands for the item in lists. */
		thumb?: string | null;
	} = $props();

	const picture = $derived(file.mime.startsWith('image/') && file.mime !== 'image/svg+xml');
	const readable = $derived(picture || file.mime === 'application/pdf');
	const pages = $derived(file.pages ?? 1);
	const held = $derived((!file.original_open && Boolean(file.location)) || (picture && file.small_only === 1));
	const address = $derived(`/file/${file.id}/${encodeURIComponent(file.name)}`);
	const large = $derived(Math.max(file.width ?? 0, file.height ?? 0) > 2000);
	const wants = $derived(picture && !file.public_copy && file.web_width === null && (file.width === null || large || held || !browsersShow(file.mime)));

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

	let covering = $state<Blob | null>(null);
	async function startCovering() {
		busy = true;
		problem = done = '';
		try {
			const response = await fetch(address);
			if (!response.ok) throw new Error('The original could not be opened. Please try again.');
			covering = await response.blob();
		} catch (error) {
			problem = (error as Error).message;
		}
		busy = false;
	}
	const reviewed = (moved: boolean | undefined) => (moved ? ' The item has gone back for review, and it is hidden until a second steward approves it.' : '');
	async function saveCovers(covered: { blob: Blob }) {
		const small = await smallOf(covered.blob);
		if (!small) throw new Error('The picture could not be drawn. Please try again.');
		const [sha256, thumbSha256] = [await hashBlob(covered.blob), await hashBlob(small)];
		await uploadBlob('/desk/api/blob', covered.blob, sha256, covered.blob.type);
		await uploadBlob('/desk/api/blob', small, thumbSha256, small.type);
		const { movedToReview } = (await post(`/desk/api/files/${file.id}/covered`, { sha256, thumbSha256 })) as { movedToReview?: boolean };
		covering = null;
		done = `Visitors now get the picture with covers. Only stewards can open the original.${reviewed(movedToReview)}`;
		await invalidateAll();
	}
	async function takeCoversOff() {
		if (!confirm('Take the covers off? Visitors get the picture itself again.')) return;
		busy = true;
		problem = done = '';
		const response = await fetch(`/desk/api/files/${file.id}/covered`, { method: 'DELETE' });
		if (response.ok) done = `The covers are off.${reviewed(((await response.json()) as { movedToReview?: boolean }).movedToReview)} The small picture for lists still has them, until you choose another.`;
		else problem = 'That did not work. Please try again.';
		await invalidateAll();
		busy = false;
	}

	async function deleteOriginal() {
		busy = true;
		problem = done = '';
		try {
			await usePasskey('confirm');
			const response = await fetch(`/desk/api/files/${file.id}/covered`, { method: 'PUT' });
			if (response.ok) done = 'The original is deleted. The covered picture is the only one here now.';
			else problem = ((await response.json().catch(() => ({}))) as { message?: string }).message ?? 'That did not work. Please try again.';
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
		<a href={address}>{file.name}</a>
	</p>
	<p class="label">
		{formatBytes(file.size)}{#if file.width}&#32;· {file.width} × {file.height} pixels{/if}{#if file.pages}&#32;· {file.pages} {file.pages === 1 ? 'page' : 'pages'}{/if}{#if file.web_size}&#32;· web copy {formatBytes(file.web_size)}{/if}
	</p>
	<p class="label hash">SHA-256 {file.sha256}</p>
	{#if count > 1}
		<div class="row tools">
			<form method="POST" action="?/move" {@attach enhance()}>
				<input type="hidden" name="file" value={file.id} />
				<button class="btn quiet" name="step" value="-1" disabled={number === 1} aria-label="Move earlier: {file.name}">Move earlier</button>
				<button class="btn quiet" name="step" value="1" disabled={number === count} aria-label="Move later: {file.name}">Move later</button>
			</form>
		</div>
	{/if}

	{#if isGlbName(file.name)}
		<p class="muted">
			This is a 3D scan. <a href="/i/{accession}">See it on its page</a>, where you can choose which side is the front.
			{#if file.size > LARGEST_GLB}It is over 25 MB, so visitors can download it but cannot turn it around.{:else if file.size > HEAVY_GLB}It is over 10 MB, so it opens slowly on a phone.{/if}
		</p>
	{/if}
	{#if file.location}
		<div class="notice place">
			<p>
				<strong>{whatItSays(file.mime, file.location)}</strong>
				{#if file.original_open}A steward has said the original may be public, so anyone who can open this item can download it and find that place.
				{:else if file.public_copy}Only stewards can open the original. Visitors get the public copy.
				{:else if file.web_width}Only stewards can open the original. Visitors get the web copy, which does not carry the place.
				{:else if picture}Only stewards can open the original. Visitors will see nothing until there is a web copy.
				{:else}Only stewards can open it, and visitors get nothing. If it may be public, let visitors have it below. If not, save it again without the place, and add that as a new item.{/if}
			</p>
			{#if steward}
				<form method="POST" action="?/original" {@attach enhance()}>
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
				{#if published}The item goes back for review, and it is hidden until a second steward approves the copy.{/if}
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
	{#if picture && file.web_width}
		<details>
			<summary>Compare what visitors get with the original</summary>
			<div class="compare">
				<figure><img src="{address}?size=web" alt="The web copy" loading="lazy" /><figcaption class="label">The web copy, for visitors</figcaption></figure>
				<figure>
					{#if browsersShow(file.mime)}<img src={address} alt="The original" loading="lazy" />{:else}<p class="muted">Browsers cannot show this kind of picture. <a href="{address}?download">Download the original</a> to compare it.</p>{/if}
					<figcaption class="label">The original</figcaption>
				</figure>
				{#if thumb}<figure><img src="/file/{thumb}/small" alt="As it looks in lists" loading="lazy" /><figcaption class="label">The small picture, for lists</figcaption></figure>{/if}
			</div>
		</details>
	{/if}
	{#if picture && steward}
		{#if covering}
			<div class="tools"><CoverFaces file={covering} done={saveCovers} cancel={() => (covering = null)} /></div>
		{:else}
			<div class="row tools">
				<button type="button" class="btn quiet" disabled={busy} onclick={startCovering}>{file.public_copy ? 'Cover the faces again' : 'Cover faces'}</button>
				{#if file.public_copy}<button type="button" class="btn quiet" disabled={busy} onclick={takeCoversOff}>Take the covers off</button>{/if}
			</div>
			{#if file.public_copy}<p class="muted">Visitors get a copy with covers. <a href="{address}?copy=1">See what they get</a>. The original, with the faces, is still here for stewards.</p>
				<details>
					<summary>Delete the original too</summary>
					<p class="muted">An archive can be ordered to hand over what it has, so for some pictures it is better not to have it. Only the covered picture stays, and this cannot be undone. Copies of the archive that you keep elsewhere still hold the original until you replace them.</p>
					<button type="button" class="btn danger" disabled={busy} onclick={deleteOriginal}>Delete the original</button>
				</details>
			{/if}
		{/if}
	{/if}
	{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
	{#if done}<p class="notice good" role="status">{done}</p>{/if}

	{#if readable}
		<p class="words">{wordsState}</p>
		<div class="row tools">
			<a class="btn quiet" href="/desk/items/{itemId}/words?page={first}">{file.wordPages ? 'Correct the words' : 'Type out the words'}</a>
			{#if file.machinePages && !file.text_checked_at && steward}
				<form method="POST" action="?/wordsChecked" {@attach enhance()}>
					<input type="hidden" name="file" value={file.id} />
					<button class="btn quiet">Mark the words as checked</button>
				</form>
			{/if}
		</div>
		{#if file.wordPages < pages || file.machinePages}
			<details>
				<summary>{file.machinePages && file.wordPages >= pages ? 'Read it again with software' : 'Read the printed words with software'}</summary>
				<p class="muted">This happens in your browser. The picture is not sent to anyone. It reads English print and typewriting. For handwriting, open Type out the words.{#if published} New words send a published item back for review, and it is hidden until a second steward approves it.{/if}</p>
				<ReadWords scans={[{ ...file, label: file.name }]} again={file.wordPages >= pages} ondone={invalidateAll} />
			</details>
		{/if}
	{:else}
		<details>
			<summary>Add a transcription</summary>
			<form method="POST" action="?/transcribe" {@attach enhance()} class="stack">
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
	.compare {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: 1rem;
		align-items: start;
	}
	.compare figure {
		margin: 0;
	}
	.compare img {
		width: 100%;
		height: auto;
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
