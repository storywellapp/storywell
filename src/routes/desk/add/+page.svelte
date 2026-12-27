<script lang="ts">
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { tick, untrack } from 'svelte';
	import type { PageProps } from './$types';
	import { goto } from '$app/navigation';
	import { HEAVY_GLB } from '#lib/room/glb.ts';
	import { guessKind, prepareFile, sendPrepared, titleFromFileName, type Prepared, EMPTY, UNOPENED } from '#lib/client/intake.ts';
	import { isStray } from '#lib/shared/match-files.ts';
	import { whatItSays } from '#lib/shared/photo.ts';
	import { formatBytes } from '#lib/shared/dates.ts';
	import { byFileName } from '#lib/shared/pages.ts';
	import { RIGHTS } from '#lib/shared/vocab.ts';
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
	// Someone's own work is in copyright. For anything else, nobody has looked yet.
	let shared = $state({ creator: '', series: '', rights_holder: '', rights: untrack(() => (data.active?.kind === 'artist' ? 'InC' : 'CNE')) });
	// These two also show in each row, where any one of them can be changed.
	let sharedKind = $state('');
	let sharedDate = $state('');

	// Scans that are pages of one thing are saved together, as one item.
	let together = $state(false);
	let order = $state<number[]>([]);
	let whole = $state({ title: '', kind: 'document', date_text: '', saved: null as string | null, stage: '', problem: '' });

	const isScan = (entry: Entry) => (entry.prepared?.mime ?? entry.file.type).startsWith('image/');
	const scans = $derived(entries.filter((entry) => isScan(entry) && !entry.saved && !entry.problem));
	const pages = $derived(together ? order.map((key) => entries.find((entry) => entry.key === key)!).filter(Boolean) : []);
	const single = $derived(entries.filter((entry) => !together || !order.includes(entry.key)));
	/** A file that could not be read has a problem and nothing prepared. There is nothing more to do with it. */
	const unsaved = $derived(single.filter((entry) => !entry.saved && (entry.prepared || !entry.problem)));
	const pagesUnsaved = $derived(pages.length > 0 && !whole.saved);
	const drafts = $derived(unsaved.length + (pagesUnsaved ? 1 : 0));
	const allSaved = $derived(entries.length > 0 && drafts === 0);
	const anySaved = $derived(whole.saved !== null || single.some((entry) => entry.saved));

	/** Small files that a Mac or Windows puts beside the real ones. */
	let strays = $state(0);

	async function add(chosen: FileList | File[]) {
		const files = [...chosen].filter((file) => !isStray(file.name));
		strays = chosen.length - files.length;
		if (files.length === 0) return;
		for (const file of files) {
			const entry: Entry = {
				key: nextKey++,
				file,
				title: titleFromFileName(file.name),
				kind: sharedKind || guessKind(file.type, file.name),
				date_text: sharedDate,
				stage: 'Waiting',
				fraction: 0,
				prepared: null,
				problem: '',
				saved: null,
				duplicateOf: null
			};
			entries.push(entry);
		}
		joinPages(entries.slice(-files.length));
		void showForm();
		for (const entry of entries.filter((e) => !e.prepared && !e.problem && e.stage === 'Waiting')) {
			await prepare(entry);
		}
	}

	/** On a phone the form opens below the screen, and it would look as if nothing had happened. */
	async function showForm() {
		await tick();
		if (form && form.getBoundingClientRect().top > innerHeight - 160) form.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
	}

	function kindForAll(kind: string) {
		sharedKind = kind;
		if (kind) for (const entry of unsaved) entry.kind = kind;
	}

	/** Goes into every row that has no date of its own. */
	function dateForAll(date: string) {
		for (const entry of unsaved) if (entry.date_text === sharedDate) entry.date_text = date;
		sharedDate = date;
	}

	/** In file-name order to begin with, because scanners number their files. */
	function groupPages(on: boolean) {
		together = on;
		if (!on) return;
		order = [...scans].sort((a, b) => byFileName(a.file.name, b.file.name)).map((entry) => entry.key);
		whole.title = titleFromFileName(scans.find((entry) => entry.key === order[0])?.file.name ?? '').replace(/[\s(]*(page|p|scan)?[\s.]*\d+\)?$/i, '') || 'Untitled';
		whole.saved = null;
		whole.problem = '';
	}

	let pageList = $state<HTMLOListElement>();
	let form = $state<HTMLDivElement>();
	let saveButton = $state<HTMLButtonElement>();
	let draftsButton = $state<HTMLButtonElement>();

	async function movePage(index: number, step: number) {
		const to = index + step;
		if (to < 0 || to >= order.length) return;
		[order[index], order[to]] = [order[to], order[index]];
		await tick();
		// Stay with the page that moved, so the keyboard can move it again. At an end, one of the two is off.
		const [up, down] = pageList?.children[to]?.querySelectorAll('button') ?? [];
		(step < 0 ? [up, down] : [down, up]).find((button) => button && !button.disabled)?.focus();
	}

	/** Adds scans that arrive after the pages were put together to the end. */
	function joinPages(added: Entry[]) {
		if (!together || whole.saved) return;
		order.push(...added.filter(isScan).sort((a, b) => byFileName(a.file.name, b.file.name)).map((entry) => entry.key));
	}

	async function prepare(entry: Entry) {
		try {
			entry.prepared = await prepareFile(entry.file, (stage, fraction = 0) => {
				entry.stage = stage;
				entry.fraction = fraction;
			});
			if (entry.prepared.title && entry.title === titleFromFileName(entry.file.name)) entry.title = entry.prepared.title;
			entry.stage = 'Ready';
		} catch {
			entry.problem = entry.file.size === 0 ? EMPTY : 'This file could not be read.';
			order = order.filter((key) => key !== entry.key);
		}
	}

	async function send(entry: Entry) {
		entry.stage = 'Sending';
		const file = await sendPrepared('/desk/api/blob', entry.file, entry.prepared!, (stage, fraction = 0) => {
			entry.stage = stage;
			entry.fraction = fraction;
		});
		entry.stage = 'Sent';
		return file;
	}

	async function create(body: object) {
		const response = await fetch('/desk/api/items', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ collectionId: data.active?.id, ...body })
		});
		if (!response.ok) throw new Error(((await response.json().catch(() => null)) as { message?: string } | null)?.message ?? 'This could not be saved. Please try again.');
		return (await response.json()) as { id: string; accession: string; duplicateOf: string | null };
	}

	/** Something that another library or person keeps, which this archive only points to. */
	let theirs = $state({ title: '', kind: 'document', date_text: '', source: '', source_url: '' });
	let theirsProblem = $state('');
	async function saveTheirs(event: SubmitEvent) {
		event.preventDefault();
		theirsProblem = '';
		saving = true;
		try {
			const made = await create(theirs);
			await goto(`/desk/items/${made.id}`);
		} catch (error) {
			theirsProblem = (error as Error).message;
		} finally {
			saving = false;
		}
	}

	async function savePages() {
		whole.problem = '';
		try {
			const files = [];
			for (const [index, entry] of pages.entries()) {
				whole.stage = `Sending page ${index + 1} of ${pages.length}`;
				files.push(await send(entry));
			}
			const result = await create({ title: whole.title, kind: whole.kind, date_text: whole.date_text, ...shared, files });
			whole.saved = result.id;
			whole.stage = `Saved as ${result.accession}`;
		} catch (error) {
			whole.problem = (error as Error).message;
		}
	}

	/** Someone may press Save while pictures are still being made ready. Each is saved as soon as it is. */
	async function untilReady(entry: Entry) {
		while (!entry.prepared && !entry.problem) await new Promise((resolve) => setTimeout(resolve, 100));
		return entry.prepared !== null;
	}

	async function saveAll() {
		saving = true;
		const waiting = [...unsaved];
		if (pagesUnsaved) {
			await Promise.all(pages.map(untilReady));
			if (pages.length) await savePages();
		}
		for (const entry of waiting) {
			if (!(await untilReady(entry))) continue;
			entry.problem = '';
			try {
				const file = await send(entry);
				const result = await create({ title: entry.title, kind: entry.kind, date_text: entry.date_text, ...shared, file });
				entry.saved = result.id;
				entry.duplicateOf = result.duplicateOf;
				entry.stage = `Saved as ${result.accession}`;
			} catch (error) {
				entry.problem = (error as Error).message || 'This file could not be saved.';
			}
		}
		saving = false;
		await tick();
		// The button that was pressed is off or gone, so the keyboard would be back at the top of the page.
		if ([document.body, saveButton].includes(document.activeElement as HTMLButtonElement)) (draftsButton ?? saveButton)?.focus({ preventScroll: true });
	}

	const thumbs = new Map<number, string>();
	function thumbUrl(entry: Entry) {
		if (!thumbs.has(entry.key)) thumbs.set(entry.key, URL.createObjectURL(entry.prepared!.thumb!));
		return thumbs.get(entry.key)!;
	}

	function startAgain() {
		for (const url of thumbs.values()) URL.revokeObjectURL(url);
		thumbs.clear();
		entries = [];
		order = [];
		together = false;
		sharedKind = '';
		sharedDate = '';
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

<p class="many">Do you have a list already? <a href="/desk/import">Bring in a catalog</a> from Excel, PastPerfect, CatalogIt, Omeka and others, or a whole folder of pictures.</p>

<label
	class={['drop', { over: dragging }]}
	ondragover={(event) => {
		event.preventDefault();
		dragging = true;
	}}
	ondragleave={() => (dragging = false)}
	ondrop={drop}
>
	<input class="visually-hidden" type="file" multiple onchange={(event) => event.currentTarget.files && add(event.currentTarget.files)} />
	<span class="big"><span class="mouse">Drop files here, or choose them</span><span class="finger">Choose photos or files</span></span>
	<span class="muted">Papers, photographs, recordings, scans. Text in PDFs is read here in your browser.</span>
</label>

{#if !entries.length}
	<details class="theirs">
		<summary>Does somebody else keep it?</summary>
		<p class="muted">A letter in a university library, a report on another website, a photograph a cousin will not part with. Write a record that says what it is and who has it, and send readers there. No file is needed.</p>
		<form onsubmit={saveTheirs}>
			<div class="field"><label for="theirs-title">What it is</label><input id="theirs-title" type="text" bind:value={theirs.title} required maxlength="300" placeholder="Report on the brickworks" /></div>
			<div class="pair">
				<div class="field"><label for="theirs-kind">Kind</label><KindSelect id="theirs-kind" bind:value={theirs.kind} collectionKind={data.active?.kind} /></div>
				<div class="field"><label for="theirs-date">Date <span class="muted">(optional)</span></label><input id="theirs-date" type="text" bind:value={theirs.date_text} maxlength="120" placeholder="about 1908" /></div>
			</div>
			<div class="field"><label for="theirs-source">Who keeps it</label><input id="theirs-source" type="text" bind:value={theirs.source} required maxlength="500" placeholder="Georgia Archives, in Morrow" /></div>
			<div class="field"><label for="theirs-link">Where to see it online <span class="muted">(optional)</span></label><input id="theirs-link" type="url" bind:value={theirs.source_url} maxlength="800" placeholder="https://" /></div>
			{#if theirsProblem}<p class="notice" role="alert">{theirsProblem}</p>{/if}
			<button class="btn" disabled={saving}>Save the record</button>
		</form>
	</details>
{/if}

{#snippet about(entry: Entry)}
	{#if entry.prepared?.location}
		<p class="notice about">
			{whatItSays(entry.prepared.mime, entry.prepared.location)}
			The original is kept exactly as it is, for stewards only. {entry.prepared.web ? 'Visitors get a copy without the place.' : 'Visitors get nothing for now. You can change that afterwards, on its page.'}
		</p>
	{/if}
	{#if entry.prepared?.scan?.problem}
		<p class="notice about">{entry.prepared.scan.problem} The file you gave is kept safe either way.</p>
	{:else if entry.prepared?.scan && entry.prepared.size > HEAVY_GLB}
		<p class="notice about">This scan is {formatBytes(entry.prepared.size)}. It will open slowly on a phone. Under 10 MB is better, so if your scanning app offers a smaller size, try that.</p>
	{/if}
	{#if entry.prepared?.unopened}<p class="notice about">{UNOPENED}</p>{/if}
	{#if entry.prepared && entry.prepared.inside > 1}
		<p class="notice about">This file holds {entry.prepared.inside} pages, and visitors will see only the first. To show them all, save each page as its own picture and add those here together, as pages of one thing.</p>
	{/if}
	{#if entry.prepared && !entry.prepared.showable && isScan(entry)}
		<p class="notice about">This browser cannot open this kind of picture, so visitors will not see it yet. The original will be kept safe. Afterwards, add a JPEG copy on its page.</p>
	{/if}
{/snippet}

<div bind:this={form}></div>
{#if strays}<p class="muted" role="status">{strays === 1 ? 'One system file was' : `${strays} system files were`} left out.</p>{/if}

{#if (scans.length > 1 && !allSaved) || together}
	<fieldset class="grouping" disabled={saving || whole.saved !== null}>
		<legend>You added {scans.length || pages.length} pictures. What are they?</legend>
		<label class="check">
			<input type="radio" name="grouping" checked={!together} onchange={() => groupPages(false)} />
			<span><strong>Separate things.</strong> <span class="muted">Each picture becomes its own item. This suits photographs and works of art.</span></span>
		</label>
		<label class="check">
			<input type="radio" name="grouping" checked={together} onchange={() => groupPages(true)} />
			<span><strong>Pages of one thing.</strong> <span class="muted">They become one item, such as a letter, an album page by page, or a ledger.</span></span>
		</label>
	</fieldset>
{/if}

{#if pages.length}
	<section class="whole" aria-label="Pages of one thing">
		{#if whole.saved}
			<p><a href="/desk/items/{whole.saved}">{whole.title}</a> <span class="label">{whole.stage}, with {pages.length} {pages.length === 1 ? 'page' : 'pages'}</span></p>
		{:else}
			<div class="fields">
				<div class="field title"><label for="whole-title">Title</label><input id="whole-title" type="text" bind:value={whole.title} /></div>
				<div class="field">
					<label for="whole-kind">Kind</label>
					<KindSelect id="whole-kind" bind:value={whole.kind} collectionKind={data.active?.kind} />
				</div>
				<div class="field"><label for="whole-date">Date</label><input id="whole-date" type="text" bind:value={whole.date_text} placeholder="about 1890" /></div>
			</div>
			{#if whole.problem}<p class="notice" role="alert">{whole.problem}</p>{/if}
			<p class="muted">The pages are in the order of their file names. Move any that are out of place.</p>
			<ol class="rows pages" bind:this={pageList}>
				{#each pages as entry, index (entry.key)}
					<li>
						<span class="small-picture">{#if entry.prepared?.thumb}<img src={thumbUrl(entry)} alt="" />{/if}</span>
						<span class="which">
							<span>Page {index + 1}</span>
							<span class="label name">{entry.file.name} · {entry.stage}</span>
							{@render about(entry)}
						</span>
						<span class="row">
							<button type="button" class="btn quiet" disabled={index === 0 || saving} aria-label="Move page {index + 1} up" onclick={() => movePage(index, -1)}>Up</button>
							<button type="button" class="btn quiet" disabled={index === pages.length - 1 || saving} aria-label="Move page {index + 1} down" onclick={() => movePage(index, 1)}>Down</button>
							<button type="button" class="btn quiet" disabled={saving} aria-label="Take page {index + 1} out" onclick={() => (order = order.filter((key) => key !== entry.key))}>Take out</button>
						</span>
					</li>
				{/each}
			</ol>
		{/if}
	</section>
{/if}

{#if entries.length}
	{#if !allSaved}
		<fieldset class="shared">
			<legend>{single.length > 1 || pages.length ? 'The same for all of these' : 'Where it comes from'} <span class="muted">(optional)</span></legend>
			<div class="field"><label for="shared-creator">By</label><input id="shared-creator" type="text" bind:value={shared.creator} maxlength="300" /></div>
			<div class="field"><label for="shared-series">Part of</label><input id="shared-series" type="text" bind:value={shared.series} maxlength="300" placeholder="Auburn Avenue, 1978-1984" /></div>
			<div class="field">
				<label for="shared-status">Copyright status</label>
				<select id="shared-status" bind:value={shared.rights}>{#each RIGHTS as [value, label]}<option {value}>{label}</option>{/each}</select>
			</div>
			<div class="field"><label for="shared-rights">Who to credit for the rights</label><input id="shared-rights" type="text" bind:value={shared.rights_holder} maxlength="300" /></div>
			{#if single.length > 1}
				<div class="field">
					<label for="shared-kind">Kind</label>
					<KindSelect id="shared-kind" bind:value={() => sharedKind, kindForAll} collectionKind={data.active?.kind} none="Choose for each" />
				</div>
				<div class="field"><label for="shared-date">Date</label><input id="shared-date" type="text" bind:value={() => sharedDate, dateForAll} placeholder="about 1890" /></div>
			{/if}
		</fieldset>
	{/if}
	<ul class="rows entries">
		{#each single as entry (entry.key)}
			<li class={{ pictured: isScan(entry) }}>
				{#if isScan(entry)}<span class="small-picture">{#if entry.prepared?.thumb}<img src={thumbUrl(entry)} alt="" />{/if}</span>{/if}
				<div>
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
								<span class="label warn">This looks like a scan. Once it is saved, your browser can read its printed words.</span>
							{:else if entry.prepared?.pages}
								<span class="label">{entry.prepared.pages} {entry.prepared.pages === 1 ? 'page' : 'pages'} read</span>
							{/if}
						</div>
						{@render about(entry)}
					{/if}
				</div>
			</li>
		{/each}
	</ul>

	<div class="row actions">
		{#if allSaved}
			{#if anySaved}<button class="btn" bind:this={draftsButton} onclick={() => goto('/desk?tab=drafts')}>See your drafts</button>{/if}
			<button class="btn quiet" onclick={startAgain}>Add more</button>
		{:else}
			<button class="btn" bind:this={saveButton} onclick={saveAll} disabled={saving || drafts === 0}>
				{saving ? 'Saving' : `Save ${drafts} ${drafts === 1 ? 'draft' : 'drafts'}`}
			</button>
		{/if}
	</div>
{/if}

<style>
	.finger {
		display: none;
	}
	/* A phone has nothing to drop. */
	@media (hover: none) {
		.mouse {
			display: none;
		}
		.finger {
			display: inline;
		}
	}
	.interview-card {
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: center;
		gap: 1rem;
		max-width: 40rem;
		margin: 1.25rem 0 1.5rem;
		padding: 0.9rem 1.1rem;
		border: 1px solid var(--rule);
		border-radius: var(--r);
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
	.theirs {
		max-width: 40rem;
		margin-top: 1.5rem;
	}
	.theirs form {
		margin-top: 1rem;
	}
	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
		gap: 0 0.75rem;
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
	.entries > .pictured {
		display: grid;
		grid-template-columns: 5rem minmax(0, 1fr);
		gap: 1rem;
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
	.grouping {
		margin: 2rem 0 0;
		padding: 0;
		border: 0;
	}
	.grouping legend {
		padding: 0;
		margin-bottom: 0.25rem;
		font-weight: 500;
	}
	.grouping .check {
		min-height: 2.75rem;
	}
	.whole {
		margin-top: 1.5rem;
	}
	.pages > li {
		display: grid;
		grid-template-columns: 4.5rem minmax(0, 1fr) auto;
		gap: 0.75rem 1rem;
		align-items: center;
	}
	.small-picture {
		height: 5rem;
	}
	.small-picture img {
		width: 100%;
		height: 100%;
		object-fit: contain;
		object-position: left center;
	}
	.which {
		display: grid;
	}
	.about {
		margin: 0.5rem 0;
	}
	@media (max-width: 44rem) {
		.pages > li,
		.entries > .pictured {
			grid-template-columns: 3.5rem minmax(0, 1fr);
		}
		.pages .row {
			grid-column: 1 / -1;
		}
		.fields {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
