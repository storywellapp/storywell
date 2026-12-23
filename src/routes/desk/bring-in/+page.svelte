<script lang="ts">
	import type { PageProps } from './$types';
	import { invalidateAll } from '$app/navigation';
	import ChooseCopy from '#lib/components/copies/ChooseCopy.svelte';
	import Going from '#lib/components/copies/Going.svelte';
	import { usePasskey } from '#lib/client/passkey.ts';
	import { uploadBlob } from '#lib/client/intake.ts';
	import { bringIn, readFound, type BringProgress, type Brought, type Found, type Road } from '#lib/client/restore.ts';
	import { send } from '#lib/client/send.ts';
	import { findCopy, type Shelf } from '#lib/client/shelf.ts';
	import { formatBytes, formatDay } from '#lib/shared/dates.ts';

	let { data }: PageProps = $props();
	let shelf: Shelf | null = null;
	let found = $state.raw<Found | null>(null);
	let reading = $state(false);
	let progress = $state<BringProgress | null>(null);
	let brought = $state.raw<Brought | null>(null);
	let problem = $state('');

	/** The one that was cut short, when the same copy is chosen again. */
	const begun = $derived(found ? (data.unfinished.find((one) => one.collection_id === found?.copy.collection.id) ?? null) : null);
	const resume = $derived(begun && begun.made_at === String(found?.copy.exported_at ?? '') ? begun : null);

	const road: Road = {
		get: async (path) => (await fetch(path)).json(),
		post: (path, body) => send(path, body),
		upload: (path, blob, sha256, mime, onPart) => uploadBlob(path, blob, sha256, mime, (_stage, part) => onPart(part ?? 0))
	};

	async function look(files: File[]) {
		problem = '';
		found = null;
		reading = true;
		try {
			shelf = await findCopy(files);
			if (!shelf) throw new Error('There is no copy in that folder. Choose the one that has START-HERE.html in it, or the ZIP files it was saved as.');
			found = await readFound(shelf);
		} catch (error) {
			problem = (error as Error).message;
		} finally {
			reading = false;
		}
	}

	async function start() {
		if (!shelf || !found) return;
		problem = '';
		try {
			if (!resume) await usePasskey('confirm');
			brought = await bringIn(road, shelf, found, resume?.id ?? null, (now) => (progress = { ...now }));
			found = null;
		} catch (error) {
			problem = `${(error as Error).message} What has arrived is kept. Choose the same copy again to go on.`;
			found = null;
		} finally {
			progress = null;
			await invalidateAll();
		}
	}

	async function cancel(id: string) {
		await fetch(`/desk/api/restore/${id}`, { method: 'DELETE' });
		await invalidateAll();
	}

	const words = $derived.by(() => {
		if (!progress) return '';
		if (progress.stage === 'files') return `File ${Math.min(progress.done + 1, progress.total)} of ${progress.total}, ${formatBytes(progress.bytes)} of ${formatBytes(progress.totalBytes)}`;
		if (progress.stage === 'catalog') return `The catalog, ${progress.done} of ${progress.total} entries`;
		return `Getting the search ready, ${progress.done} of ${progress.total} items`;
	});
</script>

<svelte:head><title>Bring in a copy · Desk</title></svelte:head>

<h1>Bring in a copy</h1>
<p class="lede">Turn a copy of a collection back into a working archive, here. Everything comes with it: files, descriptions, transcripts, exhibits, stories, tours, access rules and history.</p>

{#if problem}<p class="notice" role="alert">{problem}</p>{/if}

{#if brought}
	<div class="notice good" role="status">
		<p><strong>It is here.</strong> {brought.items} items and {brought.files} files. You are its steward.</p>
		{#if brought.lost.length}
			<p>{brought.lost.length} {brought.lost.length === 1 ? 'file was' : 'files were'} missing or damaged in the copy, and {brought.lost.length === 1 ? 'is' : 'are'} not here: {brought.lost.slice(0, 12).join(', ')}{brought.lost.length > 12 ? ' and others' : ''}. Look for {brought.lost.length === 1 ? 'it' : 'them'} in another copy.</p>
		{/if}
	</div>
	<h2>What to do now</h2>
	<ol class="steps">
		<li><a href="/desk/people">Invite the other stewards</a> and contributors again. People, passkeys and circle members stay behind with the old archive.</li>
		<li>Open <a href="/desk/items">Items</a> and look at a few, some of them private ones.</li>
		<li>Make a new <a href="/desk/safekeeping">safe key and nightly copy</a>. Both belong to one archive.</li>
		<li>If the web address has changed, exhibits that are shown on other websites need the new code from their pages.</li>
	</ol>
{:else if progress}
	<Going {words} value={progress.stage === 'files' ? progress.bytes : progress.done} max={progress.stage === 'files' ? progress.totalBytes : progress.total} />
{:else if found}
	<section class="ledger">
		<div class="margin"><h2 class="label">This copy</h2></div>
		<div class="body">
			<p class="big">{found.title}</p>
			<p>{found.items} {found.items === 1 ? 'item' : 'items'} and {found.files} {found.files === 1 ? 'file' : 'files'}, {formatBytes(found.bytes)}. Made on {found.made}{found.from ? ` from ${found.from}` : ''}.</p>
			{#if found.missing.length}
				<p class="notice">{found.missing.length} {found.missing.length === 1 ? 'file is' : 'files are'} missing from it: {found.missing.slice(0, 8).join(', ')}{found.missing.length > 8 ? ' and others' : ''}. {found.copy.version >= 3 ? 'If it was saved as several ZIP files, choose all of them.' : ''} You can go on without {found.missing.length === 1 ? 'it' : 'them'}.</p>
			{/if}
			{#if resume}<p class="muted">Part of it arrived on {formatDay(resume.started_at)}. It goes on from there.</p>{/if}
			{#if begun && !resume}
				<p class="notice">Part of another copy of this collection, made on {begun.made_at.slice(0, 10)}, arrived on {formatDay(begun.started_at)}. Two copies cannot be mixed. Choose that one to go on with it, or take out what has arrived and start with this one.</p>
				<div class="row">
					<button type="button" class="btn" onclick={() => cancel(begun.id)}>Take out what has arrived</button>
					<button type="button" class="btn quiet" onclick={() => (found = null)}>Choose another</button>
				</div>
			{:else}
			<p class="muted">Visitors see no items until all of it has arrived. Then what was public is public again, and what was private is private.</p>
			<div class="row">
				<button type="button" class="btn" onclick={start}>{resume ? 'Go on' : 'Bring it in'}</button>
				<button type="button" class="btn quiet" onclick={() => (found = null)}>Choose another</button>
			</div>
			{/if}
		</div>
	</section>
{:else}
	<section class="ledger">
		<div class="margin"><h2 class="label">Choose it</h2></div>
		<div class="body">
			<p>Pick the folder with START-HERE.html in it, from a drive or your computer. If it was saved as ZIP files, pick all of them together.</p>
			<ChooseCopy onchoose={look} disabled={reading} />
			{#if reading}<p class="label" role="status">Opening it</p>{/if}
		</div>
	</section>
	{#each data.unfinished as one (one.id)}
		<section class="ledger">
			<div class="margin"><h2 class="label">Not finished</h2></div>
			<div class="body">
				<p>“{one.title}” began to arrive on {formatDay(one.started_at)}. Choose the same copy above to go on.</p>
				<button type="button" class="link-btn" onclick={() => cancel(one.id)}>Take out what has arrived</button>
			</div>
		</section>
	{/each}
{/if}

<style>
	h2.label {
		margin: 0;
	}
	.lede {
		margin-bottom: 1.5rem;
	}
	.big {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.6rem;
		margin-bottom: 0.4rem;
	}
	.steps {
		list-style: decimal;
		padding-left: 1.3em;
		max-width: 44rem;
	}
	.steps li + li {
		margin-top: 0.5rem;
	}
	.notice {
		margin-block: 1rem;
	}
</style>
