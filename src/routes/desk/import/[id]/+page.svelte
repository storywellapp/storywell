<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import type { PageProps } from './$types';
	import { onMount } from 'svelte';
	import { takeCarried } from '#lib/client/carried.ts';
	import { dropped } from '#lib/client/dropped.ts';
	import { gatherPictures, pieceOf, type Piece } from '#lib/shared/bring/gather.ts';
	import { usePasskey } from '#lib/client/passkey.ts';
	import { sendFiles } from '#lib/client/import-files.ts';
	import { send } from '#lib/client/send.ts';
	import { formatBytes, formatDay } from '#lib/shared/dates.ts';
	import { inOrder, matchFiles, type FileMatch } from '#lib/shared/match-files.ts';

	let { data }: PageProps = $props();

	interface Target {
		id: string;
		accession: string;
		local_id: string;
		title: string;
		status: string;
		names: string[];
		have: { name: string; size: number }[];
	}
	type Entry = FileMatch & { file: Piece; use: boolean; typed: string; state2: 'waiting' | 'done' | 'here' | 'failed'; problem: string };

	let items = $state.raw<Target[]>([]);
	let entries = $state<Entry[]>([]);
	let strays = $state(0);
	let looking = $state(false);
	let sending = $state(false);
	let problem = $state('');
	let unopened = $state<string[]>([]);
	let empty = $state<string[]>([]);
	let sure = $state(false);
	let undoing = $state(false);
	let undone = $state<number | null>(null);

	const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;
	const byId = $derived(new Map(items.map((item) => [item.id, item])));
	const byNumber = $derived(new Map(items.flatMap((item) => [[item.accession.toLowerCase(), item] as const, ...(item.local_id ? [[item.local_id.toLowerCase(), item] as const] : [])])));
	const matched = $derived(entries.filter((entry) => entry.state === 'matched'));
	const doubtful = $derived(entries.filter((entry) => entry.state === 'doubtful'));
	const unmatched = $derived(entries.filter((entry) => entry.state === 'unmatched'));
	const going = $derived(entries.filter((entry) => entry.use && entry.itemId && entry.state2 !== 'here'));
	const done = $derived(going.filter((entry) => entry.state2 === 'done').length);
	const failed = $derived(entries.filter((entry) => entry.state2 === 'failed'));
	const pending = $derived(going.filter((entry) => entry.state2 !== 'done'));
	const already = $derived(entries.filter((entry) => entry.state2 === 'here').length);
	const without = $derived(entries.length ? items.filter((item) => item.have.length === 0 && !going.some((entry) => entry.itemId === item.id)) : []);
	const kept = $derived(data.outlook.moved + data.outlook.edited + data.outlook.used);
	const nameOf = (id: string | null) => {
		const item = id ? byId.get(id) : undefined;
		return item ? `${item.local_id || item.accession}, ${item.title}` : '';
	};

	async function look(chosen: Piece[], settled?: Map<Piece, string>) {
		looking = true;
		problem = '';
		try {
			const response = await fetch(`/desk/api/import?id=${data.batch.id}`);
			if (!response.ok) throw new Error('The items could not be loaded. Please try again.');
			items = ((await response.json()) as { items: Target[] }).items;
			const found = await gatherPictures(chosen);
			const real = found.pictures;
			strays = found.strays + found.sidecars.length;
			empty = found.empty.map((piece) => piece.path);
			const matches = matchFiles(real.map((file) => file.path), items).map((match, index): FileMatch => {
				const itemId = settled?.get(real[index]);
				return itemId ? { ...match, state: 'matched', itemId, why: '', listed: items.find((item) => item.id === itemId)?.names.indexOf(match.name) ?? -1 } : match;
			});
			const here = new Map(items.map((item) => [item.id, item]));
			entries = matches.map((match, index) => {
				const file = real[index];
				const item = match.itemId ? here.get(match.itemId) : undefined;
				const entry: Entry = { ...match, file, use: match.state === 'matched', typed: '', state2: 'waiting', problem: '' };
				if (item && item.status !== 'draft') return { ...entry, state: 'doubtful', use: false, itemId: null, why: `${item.local_id || item.accession} is no longer a draft. Add this from its own page.` };
				if (item?.have.some((had) => had.name === file.name && had.size === file.size)) entry.state2 = 'here';
				return entry;
			});
		} catch (error) {
			problem = (error as Error).message;
		}
		looking = false;
	}

	const choose = (event: Event & { currentTarget: HTMLInputElement }) => {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		if (files.length) void look(files.map((file) => pieceOf(file)));
	};

	// Pictures that were chosen with the list have come along. A folder of pictures is already settled, so it goes at once.
	onMount(async () => {
		const carried = takeCarried(data.batch.id);
		if (!carried) return;
		await look(carried.pieces, carried.settled);
		if (carried.settled && !problem) await sendAll();
	});

	function type(entry: Entry, words: string) {
		entry.typed = words;
		const item = byNumber.get(words.trim().toLowerCase());
		entry.itemId = item && item.status === 'draft' ? item.id : null;
		entry.use = Boolean(entry.itemId);
	}

	async function sendAll() {
		sending = true;
		problem = '';
		const groups = Map.groupBy(pending, (entry) => entry.itemId!);
		const queue = [...groups];
		// Two at a time keeps a slow connection busy without crowding it.
		const worker = async () => {
			for (let next = queue.shift(); next; next = queue.shift()) {
				const [itemId, group] = next;
				const ordered = inOrder(group);
				for (const entry of ordered) entry.problem = '';
				await sendFiles(data.batch.id, itemId, ordered.map((entry) => entry.file), (file, trouble, note) => {
					const entry = ordered.find((one) => one.file === file)!;
					entry.state2 = trouble ? 'failed' : 'done';
					entry.problem = trouble ?? '';
					if (note) unopened.push(entry.name);
				});
			}
		};
		await Promise.all([worker(), worker()]);
		sending = false;
		await invalidateAll();
	}

	async function undo() {
		undoing = true;
		problem = '';
		let removed = 0;
		try {
			await usePasskey('confirm');
			for (;;) {
				const answer = await send<{ removed: number; left: number }>('/desk/api/import', { step: 'undo', importId: data.batch.id });
				removed += answer.removed;
				undone = removed;
				if (answer.left === 0 || answer.removed === 0) break;
			}
			entries = [];
		} catch (error) {
			problem = (error as Error).message;
		}
		undoing = false;
		sure = false;
		await invalidateAll();
	}
</script>

<svelte:head><title>{data.batch.name} · Desk</title></svelte:head>
<svelte:window onbeforeunload={(event) => sending && event.preventDefault()} />

<p class="label"><a href="/desk/import">Bring in a catalog</a></p>
<h1>{data.batch.name}</h1>
<p class="lede">
	{#if data.batch.undone_at}This import was undone.{:else}{many(data.batch.items, 'item')} came in as private drafts.{/if}
</p>
<p class="muted">
	{data.who}, {formatDay(data.batch.created_at)}.
	{#if data.filled}It also filled empty boxes on {many(data.filled, 'item')} that {data.filled === 1 ? 'was' : 'were'} already here.{/if}
	{#if data.leftOut.length}Columns left out: {data.leftOut.join(', ')}.{/if}
</p>

{#if !data.finished && !data.batch.undone_at}
	<p class="notice">This import stopped before the end: {data.batch.items.toLocaleString('en-US')} of {many(data.total, 'row')} arrived. <a href="/desk/import?resume={data.batch.id}">Carry on with the same file</a>. Nothing is added twice.</p>
{/if}
{#if problem}<p class="notice" role="alert">{problem}</p>{/if}

{#if !data.batch.undone_at}
	<section class="ledger">
		<div class="margin label">The items</div>
		<div class="body">
			<p>
				{many(data.statuses.draft ?? 0, 'draft')}{#if data.statuses.review}, {data.statuses.review.toLocaleString('en-US')} in review{/if}{#if data.statuses.published}, {data.statuses.published.toLocaleString('en-US')} published{/if}{#if data.statuses.withdrawn}, {data.statuses.withdrawn.toLocaleString('en-US')} withdrawn{/if}.
			</p>
			<p>From the list of items you can choose many at once, say who can see them, and send them for review together. A second steward approves them the same way.</p>
			<a class="btn" href="/desk/items?import={data.batch.id}">See them in Items</a>
		</div>
	</section>

	<section class="ledger">
		<div class="margin label">Pictures and files</div>
		<div class="body">
			<p>
				{#if data.files.files}{many(data.files.files, 'file')} on {many(data.files.items, 'item')} so far.{/if}
				{#if data.pictures && !data.files.files && !entries.length}Choose the same folder of pictures again to add them.{:else}Choose the folder of pictures, or a ZIP file of it. Each one is matched to an item by its file name: the object number, with anything after it, such as <span class="number">1994.12.3_front.tif</span>{#if data.named}, or the names in your list{/if}. You will see the matches before anything is sent.{/if}
			</p>
			<div class="row" role="group" aria-label="Choose pictures" ondragover={(event) => event.preventDefault()} ondrop={async (event) => { event.preventDefault(); if (!looking && !sending) await look(await dropped(event.dataTransfer)); }}>
				<label class="btn file">Choose a folder<input class="visually-hidden" type="file" webkitdirectory multiple disabled={looking || sending} onchange={choose} /></label>
				<label class="btn quiet file">Choose files or a ZIP<input class="visually-hidden" type="file" multiple disabled={looking || sending} onchange={choose} /></label>
			</div>

			{#if entries.length}
				<div class="matches">
					<h2>{many(entries.length, 'file')}</h2>
					{#if strays}<p class="muted">{many(strays, 'system file was', 'system files were')} ignored.</p>{/if}
					{#if empty.length}<p class="muted">{empty.length === 1 ? 'One file was' : `${empty.length} files were`} left out because there is nothing in {empty.length === 1 ? 'it' : 'them'}: {empty.slice(0, 10).join(', ')}{#if empty.length > 10}, and {empty.length - 10} more{/if}.</p>{/if}
					{#if already}<p class="muted">{many(already, 'file is', 'files are')} already on {already === 1 ? 'its item' : 'their items'} and will not be sent again.</p>{/if}

					<details>
						<summary>{matched.length.toLocaleString('en-US')} matched</summary>
						<ul class="rows small">
							{#each matched.slice(0, 300) as entry (entry.name)}
								<li><span class="name">{entry.name}</span> <span class="muted">{nameOf(entry.itemId)}</span></li>
							{/each}
						</ul>
						{#if matched.length > 300}<p class="muted">And {(matched.length - 300).toLocaleString('en-US')} more.</p>{/if}
					</details>

					{#if doubtful.length}
						<details open>
							<summary>{doubtful.length.toLocaleString('en-US')} to check</summary>
							<p class="row"><button class="btn quiet" disabled={sending} onclick={() => doubtful.forEach((entry) => (entry.use = Boolean(entry.itemId)))}>Use all of these guesses</button></p>
							<ul class="rows small">
								{#each doubtful.slice(0, 300) as entry (entry.name)}
									<li>
										{#if entry.itemId}
											<label class="check"><input type="checkbox" bind:checked={entry.use} disabled={sending} /> <span><span class="name">{entry.name}</span> goes with {nameOf(entry.itemId)}<br /><span class="muted">{entry.why}</span></span></label>
										{:else}
											<span class="name">{entry.name}</span><br /><span class="muted">{entry.why}</span>
										{/if}
									</li>
								{/each}
							</ul>
							{#if doubtful.length > 300}<p class="muted">And {(doubtful.length - 300).toLocaleString('en-US')} more. “Use all of these guesses” includes them.</p>{/if}
						</details>
					{/if}

					{#if unmatched.length}
						<details open={unmatched.length < 30}>
							<summary>{unmatched.length.toLocaleString('en-US')} not matched</summary>
							<p>These stay on your computer unless you type the number of the item each belongs to.</p>
							<ul class="rows small">
								{#each unmatched.slice(0, 200) as entry, index (entry.name)}
									<li class="typed">
										<label for="number-{index}" class="name">{entry.name}</label>
										<div>
											<input id="number-{index}" type="text" placeholder="Object number" value={entry.typed} disabled={sending} oninput={(event) => type(entry, event.currentTarget.value)} />
											{#if entry.typed}<span class="hint" aria-live="polite">{entry.itemId ? nameOf(entry.itemId) : 'No draft in this import has that number.'}</span>{/if}
										</div>
									</li>
								{/each}
							</ul>
							{#if unmatched.length > 200}<p class="muted">And {(unmatched.length - 200).toLocaleString('en-US')} more.</p>{/if}
						</details>
					{/if}

					{#if without.length}
						<details>
							<summary>{many(without.length, 'item has', 'items have')} no file</summary>
							<ul class="rows small">{#each without.slice(0, 300) as item (item.id)}<li><a href="/desk/items/{item.id}">{item.title}</a> <span class="number">{item.local_id || item.accession}</span></li>{/each}</ul>
							{#if without.length > 300}<p class="muted">And {(without.length - 300).toLocaleString('en-US')} more.</p>{/if}
						</details>
					{/if}

					{#if failed.length}
						<div class="notice" role="alert">
							<p>{many(failed.length, 'file')} could not be sent. The others are safe.</p>
							<ul>{#each failed.slice(0, 50) as entry (entry.name)}<li><span class="name">{entry.name}</span>. {entry.problem}</li>{/each}</ul>
						</div>
					{/if}

					{#if unopened.length}
						<div class="notice" role="status">
							<p>{unopened.length === 1 ? 'One file' : `${unopened.length.toLocaleString('en-US')} files`} did not open here, and may be damaged or cut short, or have a password. {unopened.length === 1 ? 'It is kept exactly as it is' : 'They are kept exactly as they are'}, but look for a better copy.</p>
							<ul>{#each unopened.slice(0, 50) as name}<li><span class="name">{name}</span></li>{/each}</ul>
						</div>
					{/if}

					{#if sending || done > 0}
						<p aria-live="polite">{done.toLocaleString('en-US')} of {many(going.length, 'file')} saved.</p>
						<progress value={done} max={going.length}></progress>
					{/if}
					{#if pending.length > 0}
						<button class="btn" disabled={sending} onclick={sendAll}>
							{sending ? 'Sending' : failed.length ? `Try ${many(pending.length, 'file')} again` : `Add ${many(pending.length, 'file')}, ${formatBytes(pending.reduce((sum, entry) => sum + entry.file.size, 0))}`}
						</button>
						{#if sending}<p class="muted">Please keep this page open. If it closes, choose the same folder again and only the missing files are sent.</p>{/if}
					{/if}
				</div>
			{/if}
		</div>
	</section>
{/if}

<section class="ledger">
	<div class="margin label">Undo</div>
	<div class="body">
		{#if undone !== null}<p class="notice good" role="status">{many(undone, 'draft')} {undone === 1 ? 'was' : 'were'} removed.</p>{/if}
		{#if data.outlook.canUndo > 0}
			<p>
				Undoing removes {data.outlook.canUndo === 1 ? 'the one draft' : `the ${data.outlook.canUndo.toLocaleString('en-US')} drafts`} from this import that nobody has worked on, with their files. It cannot be brought back, except by bringing in the same {data.pictures ? 'pictures' : 'list'} again. Their Storywell numbers are not used again.
			</p>
		{:else if data.batch.undone_at}
			<p>There is nothing left to undo.</p>
		{:else}
			<p>None of these items can be undone together.</p>
		{/if}
		{#if kept > 0}
			<p>{many(kept, 'item')} will stay:</p>
			<ul>
				{#if data.outlook.moved}<li>{data.outlook.moved.toLocaleString('en-US')} because {data.outlook.moved === 1 ? 'it is' : 'they are'} no longer a draft. Withdraw {data.outlook.moved === 1 ? 'it' : 'them'} from the item page instead.</li>{/if}
				{#if data.outlook.edited}<li>{data.outlook.edited.toLocaleString('en-US')} because someone has worked on {data.outlook.edited === 1 ? 'it' : 'them'} since.</li>{/if}
				{#if data.outlook.used}<li>{data.outlook.used.toLocaleString('en-US')} because {data.outlook.used === 1 ? 'it is' : 'they are'} used in a story, an exhibit, a tour, a finding, a place or a name, or a printed marker opens {data.outlook.used === 1 ? 'it' : 'them'}.</li>{/if}
			</ul>
		{/if}
		{#if data.filled}<p>The boxes this import filled in on items that were already here stay filled in.</p>{/if}
		{#if data.outlook.canUndo > 0}
			{#if sure}
				<div class="row">
					<button class="btn danger" onclick={undo} disabled={undoing}>{undoing ? `Removing, ${(undone ?? 0).toLocaleString('en-US')} so far` : `Yes, remove ${many(data.outlook.canUndo, 'draft')}`}</button>
					<button class="btn quiet" onclick={() => (sure = false)} disabled={undoing}>Keep them</button>
				</div>
			{:else}
				<button class="btn quiet" onclick={() => (sure = true)} disabled={sending}>Undo this import</button>
			{/if}
		{/if}
	</div>
</section>

<style>
	h1 {
		overflow-wrap: anywhere;
	}
	.lede {
		margin-bottom: 0.5rem;
	}
	.notice {
		margin-block: 1rem;
	}
	.ledger {
		margin-top: 1.5rem;
	}
	.file {
		position: relative;
	}
	.file:focus-within {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
	}
	.matches {
		margin-top: 2rem;
	}
	.matches h2 {
		margin-bottom: 0.5rem;
	}
	summary {
		min-height: 2.75rem;
		line-height: 2.75rem;
		font-weight: 500;
		cursor: pointer;
	}
	.small {
		max-height: 26rem;
		overflow-y: auto;
		margin-bottom: 1rem;
		font-size: 0.95rem;
	}
	.small > li {
		padding: 0.5rem 0;
	}
	.name {
		font-family: var(--mono);
		font-size: 0.85rem;
		overflow-wrap: anywhere;
	}
	.typed {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 18rem);
		gap: 0.25rem 1rem;
		align-items: center;
	}
	.hint {
		font-size: 0.875rem;
		color: var(--ink-3);
	}
	progress {
		display: block;
		width: 100%;
		height: 0.4rem;
		margin-bottom: 1rem;
		accent-color: var(--accent);
	}
	@media (max-width: 44rem) {
		.typed {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
