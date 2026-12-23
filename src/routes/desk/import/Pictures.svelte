<script lang="ts">
	import { onDestroy } from 'svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import { dropped } from '#lib/client/dropped.ts';
	import { guessKind, mimeOf } from '#lib/client/intake.ts';
	import { gatherPictures, pieceOf, type Piece } from '#lib/shared/bring/gather.ts';
	import { NO_WORDS, readPhotoWords, readSidecar, type PhotoWords } from '#lib/shared/bring/photo-words.ts';
	import { commonFolder, groupPictures, picturesSheet, sidecarOf, type Together } from '#lib/shared/bring/pictures.ts';
	import type { Program } from '#lib/shared/bring/programs.ts';
	import type { Sheet } from '#lib/shared/csv.ts';
	import { MOST_ROWS } from '#lib/shared/import.ts';
	import { renderMarkdown } from '#lib/shared/markdown.ts';
	import { browsersShow, readerFor } from '#lib/shared/photo.ts';
	import { KINDS, kindLabel } from '#lib/shared/vocab.ts';

	export interface Ready {
		sheet: Sheet;
		pieces: Piece[];
		name: string;
		hash: string;
		kind: string;
		/** The group of each picture, in order, so that the same folder can carry on later. */
		groups: number[];
		about: About;
	}
	export interface About {
		folders: boolean;
		dates: boolean;
		photographs: boolean;
		kind: string;
	}

	let { program, resume = null, onready }: { program: Program; resume?: { hash: string; groups: number[]; about: About } | null; onready: (ready: Ready) => void } = $props();

	const PAGE = 60;
	let pieces = $state.raw<Piece[]>([]);
	let words = $state.raw<PhotoWords[]>([]);
	let groups = $state.raw<number[][]>([]);
	let together = $state<Together | 'mine'>('guess');
	let about = $state<About>({ folders: true, dates: true, photographs: true, kind: 'artwork' });
	let read = $state(0);
	let reading = $state(false);
	let problem = $state('');
	let strays = $state(0);
	let empty = $state<string[]>([]);
	let showing = $state(PAGE);
	let hash = '';
	let pictures = $state.raw(new Map<number, string>());

	const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;
	const RAW = /\.(cr2|cr3|nef|arw|dng|orf|rw2|raf|pef|srw|psd|psb|tiff?|hei[cf]|jp2|bmp)$/i;
	const isPicture = (piece: Piece) => RAW.test(piece.name) || mimeOf({ name: piece.name, type: '' }).startsWith('image/');
	const byPath = $derived(new Map(pieces.map((piece) => [piece.path, piece])));
	const kindOf = (path: string) => {
		const piece = byPath.get(path);
		return !piece || isPicture(piece) ? '' : kindLabel(guessKind(mimeOf({ name: piece.name, type: '' }), piece.name));
	};
	const top = $derived(commonFolder(pieces.map((piece) => piece.path.split('/').slice(0, -1).join('/'))));
	const inFolders = $derived(new Set(pieces.map((piece) => piece.path.split('/').slice(0, -1).join('/'))).size > 1);
	const taken = $derived(words.filter((one) => one.taken && !one.date).length);
	const written = $derived(words.filter((one) => one.title || one.caption || one.keywords.length).length);
	const sheet = $derived(picturesSheet(pieces, groups, words, { folders: about.folders && inFolders, cameraDates: about.photographs && about.dates, kindOf }));
	const joined = $derived(groups.filter((group) => group.length > 1).length);
	const titleOf = (index: number) => sheet.rows[index]?.cells[1] || sheet.rows[index]?.cells[0] || 'Untitled';

	async function digest(list: Piece[]) {
		const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(list.map((piece) => `${piece.path}|${piece.size}`).join('\n')));
		return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
	}

	async function look(chosen: Piece[]) {
		if (chosen.length === 0) return;
		reading = true;
		problem = '';
		read = 0;
		forget();
		try {
			const found = await gatherPictures(chosen);
			if (found.pictures.length === 0) throw new Error('No pictures were found there. Choose the folder that holds them, or a ZIP file of it.');
			const order = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
			const list = [...found.pictures].sort((a, b) => order.compare(a.path, b.path));
			hash = await digest(list);
			if (resume && resume.hash !== hash) throw new Error('This is not the same folder as before, or something in it has changed. Choose the same folder to carry on, or start a new import.');
			const known: PhotoWords[] = list.map(() => ({ ...NO_WORDS, keywords: [] }));
			pieces = list;
			const queue = list.map((_, index) => index);
			const worker = async () => {
				for (let index = queue.shift(); index !== undefined; index = queue.shift()) {
					if (isPicture(list[index])) {
						const file = await list[index].open().catch(() => null);
						if (file) known[index] = await readPhotoWords(readerFor(file), file.size);
					}
					read++;
				}
			};
			await Promise.all([worker(), worker(), worker(), worker()]);
			const places = new Map<string, number>();
			list.forEach((piece, index) => {
				const path = piece.path.toLowerCase();
				places.set(path, index);
				places.set(`${path.replace(/\.[a-z0-9]+$/, '')}.*`, index);
			});
			for (const note of found.sidecars) {
				const index = sidecarOf(note.path, places);
				if (index === undefined || note.size > 4 * 1024 * 1024) continue;
				const more = readSidecar(note.name, await (await note.open()).text());
				const have = known[index];
				known[index] = { ...have, ...Object.fromEntries(Object.entries(more).filter(([key, value]) => value && value.length && !have[key as keyof PhotoWords]?.length)) };
			}
			words = known;
			strays = found.strays;
			empty = found.empty.map((piece) => piece.path);
			showing = PAGE;
			if (resume) {
				about = { ...resume.about };
				const saved: number[][] = [];
				resume.groups.forEach((group, index) => (saved[group] ??= []).push(index));
				groups = saved.filter(Boolean);
				proceed();
			} else {
				// A folder of photographs has cameras behind it. A folder of paintings usually has captions.
				regroup('guess');
			}
			await draw();
		} catch (error) {
			pieces = [];
			problem = (error as Error).message || 'This folder could not be read.';
		}
		reading = false;
	}

	function regroup(way: Together) {
		together = way;
		groups = groupPictures(pieces, way);
		void draw();
	}
	function apart(index: number) {
		together = 'mine';
		groups = groups.flatMap((group, at) => (at === index ? group.map((one) => [one]) : [group]));
		void draw();
	}
	function joinAbove(index: number) {
		together = 'mine';
		groups = groups.flatMap((group, at) => (at === index ? [] : at === index - 1 ? [[...group, ...groups[index]]] : [group]));
	}

	/** Small pictures for what is on the screen, where the browser can show that kind. */
	async function draw() {
		for (const index of groups.slice(0, showing).flat().slice(0, 400)) {
			const piece = pieces[index];
			if (!piece || pictures.has(index) || !browsersShow(mimeOf({ name: piece.name, type: '' }))) continue;
			const file = await piece.open().catch(() => null);
			if (file && pieces[index] === piece) pictures = new Map(pictures).set(index, URL.createObjectURL(new Blob([file], { type: mimeOf({ name: piece.name, type: '' }) })));
		}
	}
	function forget() {
		for (const address of pictures.values()) URL.revokeObjectURL(address);
		pictures = new Map();
	}
	onDestroy(forget);

	function proceed() {
		if (groups.length > MOST_ROWS) {
			problem = `This makes ${groups.length.toLocaleString('en-US')} items, and up to ${MOST_ROWS.toLocaleString('en-US')} can come in at once. Choose a smaller folder first.`;
			return;
		}
		const numbered: number[] = [];
		groups.forEach((group, index) => group.forEach((one) => (numbered[one] = index)));
		// Pages that a person put in order by hand keep that order by coming back in the order of the folder.
		onready({
			sheet: $state.snapshot(sheet) as Sheet,
			pieces,
			name: top.split('/').pop() || `${many(pieces.length, 'picture')}`,
			hash,
			kind: about.photographs ? 'photograph' : about.kind,
			groups: numbered,
			about: $state.snapshot(about)
		});
	}
	const choose = (event: Event & { currentTarget: HTMLInputElement }) => {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		void look(files.map((file) => pieceOf(file)));
	};
</script>

<p class="label"><a href="/desk/import">Choose something else</a></p>
<h2>{program.label}</h2>
<p class="wide">Each picture becomes a private draft. The title, caption, maker, date, copyright and keywords typed into the pictures fill in the boxes. Where a picture was taken is never copied into a record.</p>

{#if problem}<p class="notice" role="alert">{problem}</p>{/if}

{#if pieces.length === 0 || reading}
	<h3>Before you start</h3>
	<div class="prose steps"><Markdown blocks={renderMarkdown(program.pictures.map((step) => `- ${step}`).join('\n'))} /></div>
	<h3>Choose the pictures</h3>
	<div class="drop" role="group" aria-label="Choose the pictures" ondragover={(event) => event.preventDefault()} ondrop={async (event) => { event.preventDefault(); await look(await dropped(event.dataTransfer)); }}>
		{#if reading}
			<p class="big" aria-live="polite">{pieces.length ? `Reading ${read.toLocaleString('en-US')} of ${pieces.length.toLocaleString('en-US')}` : 'Looking inside'}</p>
		{:else}
			<div class="row">
				<label class="btn file">Choose a folder<input class="visually-hidden" type="file" webkitdirectory multiple onchange={choose} /></label>
				<label class="btn quiet file">Choose pictures or a ZIP file<input class="visually-hidden" type="file" multiple onchange={choose} /></label>
			</div>
			<p class="muted">You can also drop a folder here. It is read in your browser, and nothing is sent until you have checked it.</p>
		{/if}
	</div>
{:else}
	<p>
		{many(pieces.length, 'file')} in all.
		{#if written}{many(written, 'has', 'have')} words typed inside.{:else}None of them has words typed inside, so the titles come from the file names.{/if}
		{#if strays}{many(strays, 'system file was', 'system files were')} left out.{/if}
		{#if empty.length}{empty.length === 1 ? 'One file was' : `${empty.length} files were`} left out because there is nothing in {empty.length === 1 ? 'it' : 'them'}: {empty.slice(0, 10).join(', ')}{#if empty.length > 10}, and {empty.length - 10} more{/if}.{/if}
		<button class="link-btn" onclick={() => { pieces = []; groups = []; forget(); }}>Choose another folder</button>
	</p>

	<div class="questions">
		<fieldset>
			<legend>What are these pictures?</legend>
			<label class="check"><input type="radio" name="what" checked={about.photographs} onchange={() => (about.photographs = true)} /> <span>Photographs. Each photograph is the thing itself.</span></label>
			{#if about.photographs && taken}
				<div class="nested">
					<label class="check"><input type="checkbox" bind:checked={about.dates} /> <span>Use the day the camera wrote as the date of {many(taken, 'photograph')}</span></label>
					<p class="hint">Turn this off if a phone or a camera was used to copy old prints.</p>
				</div>
			{/if}
			<label class="check"><input type="radio" name="what" checked={!about.photographs} onchange={() => (about.photographs = false)} /> <span>Pictures of something else, such as paintings, objects or letters.</span></label>
			{#if !about.photographs}
				<div class="field nested">
					<label for="pictures-kind">What do they show?</label>
					<select id="pictures-kind" bind:value={about.kind}>{#each KINDS as [value, label]}<option {value}>{label}</option>{/each}</select>
					<p class="hint">The day the camera wrote is left out, because it is the day the picture was taken and not the day the thing was made.</p>
				</div>
			{/if}
		</fieldset>
		<fieldset>
			<legend>Which pictures belong together?</legend>
			<label class="check"><input type="radio" name="together" checked={together === 'guess'} onchange={() => regroup('guess')} /> <span>Fronts and backs, and numbered pages, by their names</span></label>
			<label class="check"><input type="radio" name="together" checked={together === 'apart'} onchange={() => regroup('apart')} /> <span>None. Every picture is a thing of its own</span></label>
			{#if inFolders}<label class="check"><input type="radio" name="together" checked={together === 'folders'} onchange={() => regroup('folders')} /> <span>Everything in one folder is one thing</span></label>{/if}
			{#if together === 'mine'}<p class="hint">You have changed some below.</p>{/if}
		</fieldset>
		{#if inFolders}
			<fieldset>
				<legend>Folders</legend>
				<label class="check"><input type="checkbox" bind:checked={about.folders} /> <span>Use the names of the folders as the series</span></label>
			</fieldset>
		{/if}
	</div>

	<h3 aria-live="polite">{many(groups.length, 'item')}{joined ? `, ${joined.toLocaleString('en-US')} with more than one picture` : ''}</h3>
	<ul class="rows groups">
		{#each groups.slice(0, showing) as group, index (group[0])}
			<li>
				<div class="thumbs">
					{#each group.slice(0, 6) as one (one)}
						{#if pictures.get(one)}<img src={pictures.get(one)} alt="" loading="lazy" decoding="async" />{:else}<span class="none">{pieces[one].name.split('.').pop()?.toUpperCase().slice(0, 5)}</span>{/if}
					{/each}
					{#if group.length > 6}<span class="none">+{group.length - 6}</span>{/if}
				</div>
				<div class="what">
					<strong>{titleOf(index)}</strong>
					<p class="muted">{[sheet.rows[index]?.cells[3], sheet.rows[index]?.cells[4], sheet.rows[index]?.cells[7]].filter(Boolean).join(' · ')}</p>
					<p class="names">{group.slice(0, 12).map((one) => pieces[one].name).join(', ')}{group.length > 12 ? `, and ${group.length - 12} more` : ''}</p>
				</div>
				<div class="row">
					{#if group.length > 1}<button class="link-btn" onclick={() => apart(index)}>Take these apart<span class="visually-hidden">, {titleOf(index)}</span></button>{/if}
					{#if index > 0}<button class="link-btn" onclick={() => joinAbove(index)}>Join to the one above<span class="visually-hidden">, {titleOf(index)}</span></button>{/if}
				</div>
			</li>
		{/each}
	</ul>
	{#if groups.length > showing}
		<p><button class="btn quiet" onclick={() => { showing += PAGE; void draw(); }}>Show {Math.min(PAGE, groups.length - showing)} more</button> <span class="muted">{(groups.length - showing).toLocaleString('en-US')} are not shown.</span></p>
	{/if}
	<button class="btn" onclick={proceed}>Check {many(groups.length, 'item')}</button>
{/if}

<style>
	h2 {
		margin-bottom: 0.75rem;
	}
	h3 {
		margin: 2rem 0 0.6rem;
	}
	.wide {
		max-width: 44rem;
	}
	.steps :global(li) {
		margin-bottom: 0.5rem;
	}
	.drop p {
		margin: 0;
	}
	.drop .row {
		justify-content: center;
	}
	.file {
		position: relative;
	}
	.file:focus-within {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
	}
	.questions {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
		gap: 1.25rem 2.5rem;
		margin-top: 1.5rem;
	}
	fieldset {
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}
	legend {
		padding: 0;
		font-weight: 500;
	}
	.check {
		min-height: 2.75rem;
		align-items: center;
	}
	.check input {
		margin: 0;
	}
	.nested {
		padding-left: 1.8rem;
	}
	.hint {
		margin: 0.25rem 0 0;
		color: var(--ink-3);
		font-size: 0.875rem;
	}
	.groups {
		margin-bottom: 1.5rem;
	}
	.groups > li {
		display: grid;
		grid-template-columns: 13.5rem minmax(0, 1fr) auto;
		align-items: center;
		gap: 0.75rem 1.5rem;
		padding-block: 0.9rem;
	}
	.thumbs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
	.thumbs img,
	.none {
		width: 4.2rem;
		height: 4.2rem;
		background: var(--wash);
		object-fit: cover;
	}
	.none {
		display: grid;
		place-items: center;
		color: var(--ink-3);
		font-size: 0.8rem;
	}
	.what strong {
		font-family: var(--title);
		font-size: 1.15rem;
		font-weight: 400;
		overflow-wrap: anywhere;
	}
	.what p {
		margin: 0.1rem 0 0;
		font-size: 0.925rem;
	}
	.names {
		color: var(--ink-3);
		overflow-wrap: anywhere;
	}
	@media (max-width: 52rem) {
		.groups > li {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
