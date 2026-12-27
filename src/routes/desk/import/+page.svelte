<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import type { PageProps } from './$types';
	import { Refused, send } from '#lib/client/send.ts';
	import { afterNavigate } from '$app/navigation';
	import { mimeOf } from '#lib/client/intake.ts';
	import { carry } from '#lib/client/carried.ts';
	import { gather, type Gathered, type Piece } from '#lib/shared/bring/gather.ts';
	import { programFor, type ProgramKey } from '#lib/shared/bring/programs.ts';
	import { FORMAT_NAMES, readList, readPasted, type ListTable, type ReadList } from '#lib/shared/bring/read-list.ts';
	import type { Letters, Sheet } from '#lib/shared/csv.ts';
	import { formatDay } from '#lib/shared/dates.ts';
	import { columnPlaces, COLUMNS_AT_ONCE, mayFillIn, openColumns, placeColumn, type ColumnAnswer } from '#lib/shared/decisions.ts';
	import {
		asLastTime,
		buildPlan,
		choicesFrom,
		DEFAULT_CHOICES,
		guessColumns,
		keepTogether,
		inBatches,
		MOST_FIELDS,
		MOST_ROWS,
		newFieldLabel,
		TOGETHER,
		rowId,
		TARGETS,
		toSent,
		type Choices,
		type Column,
		type Existing,
		type LastTime,
		type PlanRow
	} from '#lib/shared/import.ts';
	import { standardField } from '#lib/shared/standard-fields.ts';
	import { KINDS, LICENSES, RIGHTS } from '#lib/shared/vocab.ts';
	import Chooser from './Chooser.svelte';
	import Pictures, { type About, type Ready } from './Pictures.svelte';
	import Preview from './Preview.svelte';
	import Program from './Program.svelte';

	let { data }: PageProps = $props();

	/** What is kept with an import, so that it can carry on, and so that the next one from the same program starts the same way. */
	interface Saved extends LastTime {
		program?: ProgramKey;
		table?: string;
		headed?: boolean;
		letters?: Letters;
		list?: string;
		pictures?: { groups: number[]; about: About };
	}
	const saved = $derived((data.resume?.plan ?? null) as Saved | null);
	const from = $derived<ProgramKey | null>(data.resume ? (saved?.program ?? 'other') : data.from);
	const program = $derived(programFor(from));
	const STEPS = $derived(['What you have', from === 'pictures' ? 'Choose the pictures' : 'Match the columns', 'Check', 'Bring in']);
	let step = $state(0);
	/** Choosing the pictures is the second step, though it shares a page with the first. */
	const at = $derived(from === 'pictures' && step === 0 ? 1 : step);
	/** What the import will be called: the name of the file, or of the folder. */
	let name = $state('');
	let sheet = $state.raw<Sheet | null>(null);
	let found = $state.raw<ReadList | null>(null);
	let table = $state(0);
	let lists = $state.raw<Piece[]>([]);
	let list = $state(0);
	let beside: Piece[] = [];
	/** Pictures that came with the list, or the folder that is the list. */
	let pictures = $state.raw<Piece[]>([]);
	let folder = $state.raw<Ready | null>(null);
	let headed = $state(true);
	let letters = $state<Letters>('utf-8');
	let read: ((options: { letters?: Letters; headed: boolean }) => Promise<ReadList>) | null = null;
	let same = $state(0);
	let useLast = $state(true);
	let onlyPictures = $state(false);
	let sheetHash = '';
	let columns = $state<Column[]>([]);
	let choices = $state<Choices>(structuredClone(DEFAULT_CHOICES));
	let known = $state.raw<Existing[]>([]);
	let problem = $state('');
	let reading = $state(false);
	let working = $state(false);
	let sent = $state(0);
	let waiting = $state('');
	let stopped = $state(false);
	let shownAt = $state(0);
	let importId = '';
	let heading = $state<HTMLElement>();

	const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;
	const rowsList = (rows: number[]) => `${rows.length === 1 ? 'row' : 'rows'} ${rows.slice(0, 8).join(', ')}${rows.length > 8 ? ` and ${rows.length - 8} more` : ''}`;

	const plan = $derived(sheet && step >= 2 ? buildPlan(sheet, columns, choices, known) : null);
	const preview = $derived(plan ? [...plan.add, ...plan.fill] : []);
	const shown = $derived<PlanRow | undefined>(preview[Math.min(shownAt, preview.length - 1)]);
	const leftOut = $derived(columns.filter((column) => column.target === 'skip'));
	const leftOutFilled = $derived(leftOut.filter((column) => column.filled > 0));
	/** What software suggested, by the position of the column. `was` is the column before it was filled in. */
	let offers = $state<Record<number, { key: string; label: string; was: Column | null }>>({});
	let sendValues = $state(false);
	let placing = $state(false);
	let placed = $state('');
	/** Goes up whenever the columns are read again, so that a late answer is not put on another list. */
	let turn = 0;
	const unplaced = $derived(data.placing && step === 1 ? openColumns(columns).filter((index) => !(index in offers)) : []);
	const newFields = $derived(columns.filter((column) => column.target === 'new'));
	const filledColumns = $derived(columns.filter((column) => column.filled > 0));
	/** The first rows as they will look with the choices as they stand. */
	let look = $state(0);
	const firstThree = $derived(sheet && step === 1 ? buildPlan({ ...sheet, rows: sheet.rows.slice(0, 3) }, columns, { ...choices, noTitle: 'stand-in', repeated: 'all' }, []).add : []);
	const noTitleColumn = $derived(!columns.some((column) => column.target === 'title'));
	const madeUp = $derived(newFields.filter((column) => !column.useStandard));
	const ownLabels = $derived(data.fields.filter((field) => !field.standard).map((field) => field.label.toLowerCase()));
	/** A field with the same name is used again, as when an import that stopped is carried on. */
	const tooMany = $derived(madeUp.length ? new Set([...ownLabels, ...madeUp.map((column) => newFieldLabel(column).toLowerCase())]).size - MOST_FIELDS : 0);
	const joined = $derived(
		TARGETS.map(([key, label]) => ({ label, headings: columns.filter((column) => column.target === key).map((column) => column.heading) })).filter((group) => group.headings.length > 1)
	);
	const together = $derived(columns.filter((column) => column.newLabel === TOGETHER && (column.target === 'new' || column.target.startsWith('field:'))));
	const publishedHere = $derived(known.filter((item) => item.status === 'published').length);

	async function show(next: number) {
		step = next;
		problem = '';
		await tick();
		heading?.focus();
		heading?.scrollIntoView({ block: 'start' });
	}

	function newImportId() {
		const alphabet = '0123456789abcdefghjkmnpqrstvwxyz';
		let time = Date.now();
		let head = '';
		for (let i = 0; i < 10; i++) {
			head = alphabet[time % 32] + head;
			time = Math.floor(time / 32);
		}
		return head + [...crypto.getRandomValues(new Uint8Array(12))].map((byte) => alphabet[byte % 32]).join('');
	}

	const trouble = (error: unknown, otherwise: string) => {
		const said = (error as Error)?.message ?? '';
		// What the browser says when a file goes missing is not written for people.
		problem = said && !/^(Failed|The operation|A requested|Cannot|undefined|Unexpected|Invalid)/.test(said) ? said : otherwise;
	};
	const hashOf = async (bytes: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

	async function choose(chosen: Piece[]) {
		problem = '';
		onlyPictures = false;
		reading = true;
		try {
			const sorted: Gathered = await gather(chosen);
			// One picture alone is not a list, though a file of an unknown kind might be.
			if (sorted.lists.every((one) => /^(image|audio|video)\//.test(mimeOf({ name: one.name, type: '' })))) sorted.pictures.push(...sorted.lists.splice(0));
			if (sorted.lists.length === 0) {
				onlyPictures = sorted.pictures.length > 0;
				throw new Error(onlyPictures ? 'These are pictures, and there is no list with them.' : 'No list was found in what you chose. Choose the file you saved from your program.');
			}
			lists = sorted.lists;
			beside = sorted.beside;
			pictures = sorted.pictures;
			// Carrying on needs the same list, which may not be the first one in a ZIP.
			const again = saved?.list ? lists.findIndex((one) => one.name === saved.list) : -1;
			await openList(Math.max(0, again));
		} catch (error) {
			sheet = null;
			trouble(error, 'This file could not be read. Export it again, and choose the new file.');
		}
		reading = false;
	}

	async function openList(which: number) {
		const piece = lists[which];
		const bytes = new Uint8Array(await (await piece.open()).arrayBuffer());
		const partners = beside.map((one) => ({ name: one.name, bytes: async () => new Uint8Array(await (await one.open()).arrayBuffer()) }));
		list = which;
		name = piece.name;
		await start(await hashOf(bytes), (options) => readList(piece.name, bytes, { ...options, beside: partners }));
	}

	async function paste(html: string, words: string) {
		problem = '';
		reading = true;
		try {
			lists = [];
			pictures = [];
			name = 'Pasted list';
			await start(await hashOf(new TextEncoder().encode(words)), async (options) => readPasted(html, words, options.headed));
		} catch (error) {
			sheet = null;
			trouble(error, 'What you pasted could not be read. Copy it again, and paste it here.');
		}
		reading = false;
	}

	async function start(hash: string, reader: typeof read & {}) {
		sheetHash = hash;
		if (data.resume && data.resume.sheet !== hash) {
			throw new Error(`This is not the same list as “${data.resume.name}”, or it has changed since. Choose the same one to carry on, or start a new import.`);
		}
		read = reader;
		headed = saved?.headed ?? true;
		letters = saved?.letters ?? 'utf-8';
		found = await reader({ headed, ...(saved?.letters && saved.letters !== 'utf-8' && { letters }) });
		letters = found.letters;
		importId = data.resume?.id ?? newImportId();
		// Workbooks often begin with a page of notes, so the sheet with the most in it is tried first.
		const size = (one: ListTable) => one.sheet.rows.length * one.sheet.headings.length;
		const best = found.tables.reduce((most, one, index, all) => (size(one) > size(all[most]) ? index : most), 0);
		const before = saved?.table ? found.tables.findIndex((one) => one.name === saved.table) : -1;
		use(before === -1 ? best : before);
		if (data.resume && saved) {
			columns = columns.map((column, index) => ({ ...column, ...saved.columns[index] }));
			choices = { ...structuredClone(DEFAULT_CHOICES), ...saved.choices };
			await check();
		} else await show(1);
	}

	function use(which: number) {
		const next = found!.tables[which].sheet;
		if (next.rows.length > MOST_ROWS) {
			throw new Error(`This list has ${next.rows.length.toLocaleString('en-US')} rows. Up to ${MOST_ROWS.toLocaleString('en-US')} can come in at once, so please split it into parts.`);
		}
		table = which;
		sheet = next;
		known = [];
		match();
	}

	function forgetOffers() {
		turn++;
		offers = {};
		placed = '';
		placing = false;
	}

	/** Asks software about the columns that have no place yet. Whatever it fills in is marked, and a person still checks every column. */
	async function suggestPlaces() {
		const mine = ++turn;
		const asked = unplaced;
		const labels = new Map(columnPlaces(data.fields).map((place) => [place.key, place.label]));
		let filled = 0;
		let offered = 0;
		placing = true;
		problem = placed = '';
		try {
			const { ask } = await import('#lib/client/helpers.ts');
			for (let at = 0; at < asked.length; at += COLUMNS_AT_ONCE) {
				const some = asked.slice(at, at + COLUMNS_AT_ONCE);
				const { places } = await ask<{ places: (ColumnAnswer | null)[] }>('/desk/api/helpers/columns', 'POST', {
					collectionId: data.active?.id,
					columns: some.map((index) => ({ heading: columns[index].heading, samples: sendValues ? columns[index].samples : [] }))
				});
				if (mine !== turn) return;
				some.forEach((index, i) => {
					const answer = places[i];
					const column = columns[index];
					// Someone may have chosen a place while the answer was on its way.
					if (!answer || column.target !== 'new' || column.useStandard) return;
					const fill = mayFillIn(columns, index, answer, data.fields);
					offers[index] = { key: answer.key, label: labels.get(answer.key) ?? '', was: fill ? $state.snapshot(column) : null };
					if (fill) {
						columns[index] = placeColumn(column, answer.key, data.fields);
						filled++;
					} else offered++;
				});
			}
			placed = [filled ? `${many(filled, 'column was', 'columns were')} filled in and marked “Suggested, please check”.` : '', offered ? `${many(offered, 'column has', 'columns have')} a suggestion you can use or leave.` : ''].filter(Boolean).join(' ') || 'There were no useful suggestions.';
		} catch (error) {
			if (mine === turn) problem = (error as Error).message;
		}
		if (mine === turn) placing = false;
	}

	/** Guesses where the columns go, or puts them where they went for the last list from the same program. */
	function match() {
		forgetOffers();
		columns = guessColumns(sheet!, data.fields);
		choices = structuredClone(DEFAULT_CHOICES);
		// What an archive keeps in folders is nearly always paper.
		if (found?.format === 'ead') choices.defaultKind = 'document';
		same = 0;
		const again = data.last && useLast && !data.resume ? asLastTime(columns, data.last.plan, data.fields) : null;
		if (again?.same) {
			({ columns, same } = again);
			choices = choicesFrom(data.last!.plan);
		}
		columns = keepTogether(columns, data.fields);
	}

	async function reread(change: { letters?: Letters; headed?: boolean }) {
		if (!read) return;
		problem = '';
		headed = change.headed ?? headed;
		letters = change.letters ?? letters;
		try {
			found = await read({ headed, ...(letters !== 'utf-8' && letters !== 'utf-16' && { letters }) });
			use(Math.min(table, found.tables.length - 1));
		} catch (error) {
			trouble(error, 'This file could not be read that way.');
		}
	}

	const attempt = async (work: () => unknown) => {
		problem = '';
		try {
			await work();
		} catch (error) {
			trouble(error, 'This could not be read. Choose another, or export it again.');
		}
	};

	/** A folder of pictures becomes a list with one row for each thing, and is checked like any other. */
	async function pictured(ready: Ready) {
		folder = ready;
		pictures = ready.pieces;
		sheet = ready.sheet;
		name = ready.name;
		sheetHash = ready.hash;
		importId = data.resume?.id ?? (importId || newImportId());
		columns = guessColumns(ready.sheet, data.fields.filter((field) => field.standard)).map((column) => ({ ...column, target: column.target === 'skip' ? 'skip' : (TARGETS.find(([, label]) => label === column.heading)?.[0] ?? column.target), why: '' }));
		const before = data.resume ? saved?.choices : undefined;
		choices = { ...structuredClone(DEFAULT_CHOICES), ...before, defaultKind: before?.defaultKind ?? ready.kind };
		await check();
	}

	const back = () => (folder ? show(0) : show(1));

	// The browser's own Back button moves between the screens too.
	afterNavigate(({ type, from: was, to }) => {
		if (type === 'enter' || was?.url.search === to?.url.search) return;
		step = 0;
		problem = '';
		onlyPictures = false;
		sheet = null;
		folder = null;
		pictures = [];
		useLast = true;
		importId = '';
	});

	/** Asks which numbers are already here, then works out what every row will become. */
	async function check() {
		if (!sheet || !data.active) return;
		// An answer that is still on its way must not change columns that have been checked.
		if (placing) forgetOffers();
		working = true;
		problem = '';
		try {
			const cells = (target: string) => columns.flatMap((column, index) => (column.target === target ? sheet!.rows.map((row) => (row.cells[index] ?? '').trim()).filter(Boolean) : []));
			const accessions = cells('accession');
			const answer = await send<{ existing: Existing[] }>('/desk/api/import', { step: 'check', importId, collectionId: data.active.id, numbers: cells('local_id'), accessions });
			known = answer.existing;
			// A sheet that came from here and is coming back is meant to fill things in.
			if (!data.resume && accessions.length > 0 && known.length > 0) choices.existing = 'fill';
			shownAt = 0;
			await show(2);
		} catch (error) {
			problem = (error as Error).message;
		}
		working = false;
	}

	async function bringIn() {
		if (!plan || !sheet || !data.active) return;
		working = true;
		stopped = false;
		problem = '';
		sent = 0;
		await show(3);
		const wait = (seconds: number) => (waiting = `The connection dropped. Trying again in ${many(seconds, 'second')}.`);
		try {
			const { fields } = await send<{ fields: Record<string, string> }>(
				'/desk/api/import',
				{
					step: 'start',
					importId,
					collectionId: data.active.id,
					name,
					total: plan.add.length + plan.fill.length,
					sheet: sheetHash,
					mapping: {
						columns: columns.map(({ heading, target, newLabel, newShown, standard, useStandard }) => ({ heading, target, newLabel, newShown, standard, useStandard })),
						choices: $state.snapshot(choices),
						program: from ?? 'other',
						...(folder ? { pictures: { groups: folder.groups, about: folder.about } } : { table: found?.tables[table]?.name ?? '', headed, letters, list: lists[list]?.name ?? '' })
					},
					newFields: newFields.map((column) => ({ label: newFieldLabel(column), shown: column.newShown, standard: column.useStandard ? column.standard : '' }))
				},
				wait
			);
			const ids: Record<number, string> = {};
			columns.forEach((column, index) => {
				if (column.target.startsWith('field:')) ids[index] = column.target.slice(6);
				if (column.target === 'new') ids[index] = fields[newFieldLabel(column)];
			});
			const headings = columns.map((column) => column.heading);
			for (const batch of inBatches(toSent(plan.add, importId, ids, headings))) {
				await send('/desk/api/import', { step: 'rows', importId, rows: batch }, wait);
				waiting = '';
				sent += batch.length;
			}
			let filled = 0;
			for (const batch of inBatches(toSent(plan.fill, importId, ids, headings))) {
				const answer = await send<{ filled: number }>('/desk/api/import', { step: 'fill', importId, rows: batch, published: choices.fillPublished }, wait);
				waiting = '';
				filled += answer.filled;
				sent += batch.length;
			}
			await send('/desk/api/import', { step: 'finish', importId, filled }, wait);
			if (folder) {
				const settled = new Map<Piece, string>();
				const byPath = new Map(folder.pieces.map((piece) => [piece.path, piece]));
				for (const row of [...plan.add, ...plan.fill]) for (const path of row.files) settled.set(byPath.get(path)!, row.existing?.id ?? rowId(importId, row.n));
				carry({ importId, pieces: folder.pieces.filter((piece) => settled.has(piece)), settled });
			} else if (pictures.length) carry({ importId, pieces: pictures });
			await goto(`/desk/import/${importId}`);
		} catch (error) {
			waiting = '';
			stopped = true;
			problem = error instanceof Refused ? error.message : 'The connection dropped and did not come back.';
		}
		working = false;
	}

	const warn = (event: BeforeUnloadEvent) => {
		if (working && step === 3) event.preventDefault();
	};
	const stoppedBefore = untrack(() => data.resume);
</script>

<svelte:head><title>Bring in a catalog · Desk</title></svelte:head>
<svelte:window onbeforeunload={warn} />

<div class="page-head">
	<h1>Bring in a catalog</h1>
	<a class="help" href="/desk/import/guide">The whole guide, with file kinds</a>
</div>
<p class="lede">Bring what you already have: a list, a folder of pictures, or both. Everything arrives as private drafts that only stewards can see, and you can undo it.</p>

<ol class="steps" aria-label="Steps">
	{#each STEPS as name, index}
		<li aria-current={at === index ? 'step' : undefined} class={{ done: index < at }}>{index + 1}. {name}</li>
	{/each}
</ol>

{#if problem}
	<div class="notice problem" role="alert">
		<p>{problem}</p>
		{#if onlyPictures}<p><a class="btn quiet" href="/desk/import?from=pictures">Go to “A folder of pictures and no list”</a></p>{/if}
	</div>
{/if}

{#if from === 'pictures' && program}
	<!-- Kept while the next steps are on the screen, so that going back loses nothing. -->
	<div hidden={step !== 0}>
		{#if stoppedBefore}<p class="notice">“{stoppedBefore.name}” stopped before the end. Choose the same folder again and it will carry on. Nothing is added twice.</p>{/if}
		{#key data.resume?.id}
			<Pictures {program} resume={data.resume && saved?.pictures ? { hash: data.resume.sheet, ...saved.pictures } : null} onready={pictured} />
		{/key}
	</div>
{/if}

{#if step === 0}
	{#if from !== 'pictures' && program}
		{#if stoppedBefore}<p class="notice">“{stoppedBefore.name}” stopped before the end. Choose the same file again and it will carry on. Rows that already arrived are not added twice.</p>{/if}
		<Program {program} {reading} onfiles={choose} onpaste={paste} />
	{:else if !program}
		<Chooser />
	{/if}

	{#if data.imports.length && !program}
		<h2 class="before">Brought in before</h2>
		<ul class="rows">
			{#each data.imports as batch (batch.id)}
				<li>
					<a class="title" href="/desk/import/{batch.id}">{batch.name}</a>
					<p class="label">
						{many(batch.items, 'item')} · {batch.who ?? 'someone'} · {formatDay(batch.created_at)}{#if batch.undone_at}&#32;· undone{:else if !batch.finished}&#32;· stopped before the end{/if}
					</p>
				</li>
			{/each}
		</ul>
	{/if}
{:else if step === 1 && sheet}
	<h2 tabindex="-1" bind:this={heading}>Where does each column go?</h2>
	<p class="wide">
		“{name}” is {found ? FORMAT_NAMES[found.format] : 'a list'}, with {many(sheet.rows.length, 'row')} and {many(sheet.headings.length, 'column')}.
		{#each [...(found?.notes ?? []), ...sheet.notes] as note}{' '}{note}{/each}
	</p>
	{#if pictures.length}<p class="wide">{many(pictures.length, 'other file')} came with it. After the rows are saved, you will see which item each belongs to.</p>{/if}

	{#if lists.length > 1 || (found?.tables.length ?? 0) > 1 || letters === 'windows-1252' || letters === 'macintosh' || (found && ['csv', 'xlsx', 'html', 'word', 'pasted'].includes(found.format))}
		<div class="reading">
			{#if lists.length > 1}
				<div class="field">
					<label for="which-list">Which file holds the list?</label>
					<select id="which-list" value={list} onchange={(event) => attempt(() => openList(Number(event.currentTarget.value)))}>{#each lists as one, index (one.path)}<option value={index}>{one.name}</option>{/each}</select>
				</div>
			{/if}
			{#if found && found.tables.length > 1}
				<div class="field">
					<label for="which-table">{found.format === 'xlsx' ? 'Which sheet do you want?' : 'Which table do you want?'}</label>
					<select id="which-table" value={table} onchange={(event) => attempt(() => use(Number(event.currentTarget.value)))}>{#each found.tables as one, index}<option value={index}>{one.name}, {many(one.sheet.rows.length, 'row')}</option>{/each}</select>
					<p class="hint">Bring in the others afterwards, one at a time.</p>
				</div>
			{/if}
			{#if letters === 'windows-1252' || letters === 'macintosh'}
				<div class="field">
					<label for="letters">Do accents and quotation marks look right below?</label>
					<select id="letters" value={letters} onchange={(event) => reread({ letters: event.currentTarget.value as Letters })}>
						<option value="windows-1252">Yes, or read as Windows letters</option>
						<option value="macintosh">No, read as older Mac letters</option>
					</select>
				</div>
			{/if}
			{#if found && ['csv', 'xlsx', 'html', 'word', 'pasted'].includes(found.format) && !found.tables[table]?.headless}
				<label class="check"><input type="checkbox" checked={headed} onchange={(event) => reread({ headed: event.currentTarget.checked })} /> <span>The first row holds the headings, such as Title and Date</span></label>
			{/if}
		</div>
	{/if}

	{#if data.last && same > 0}
		<p class="notice">{many(same, 'column goes', 'columns go')} where {same === 1 ? 'it' : 'they'} went for “{data.last.name}” on {formatDay(data.last.at)}. <button class="link-btn" onclick={() => { useLast = false; match(); }}>Start again with our guesses</button></p>
	{:else}
		<p class="wide">We have guessed from the headings. Look at each one, and change what is wrong.</p>
	{/if}
	<p class="count" role="status">
		<strong>{filledColumns.length - leftOutFilled.length} of {many(filledColumns.length, 'column')} {filledColumns.length - leftOutFilled.length === 1 ? 'has' : 'have'} a place.</strong>
		{#if newFields.length}{many(newFields.length, 'column goes', 'columns go')} to a new field.{/if}
		{#if leftOutFilled.length}{leftOutFilled.length === 1 ? 'One is' : `${leftOutFilled.length} are`} left out.{/if}
	</p>
	{#if data.placing && (unplaced.length || placing || placed)}
		<div class="suggest">
			{#if placed}<p role="status">{placed}</p>{/if}
			{#if placing}
				<p role="status">Looking at the columns. This can take a minute.</p>
			{:else if unplaced.length && !placed}
				<p><strong>Storywell does not recognize {many(unplaced.length, 'heading')}.</strong> {unplaced.length === 1 ? 'It goes' : 'They go'} to a new field unless you choose something else. Software can suggest a place for {unplaced.length === 1 ? 'it' : 'each'}. {data.placing.own ? 'The headings stay on your own computer.' : `The headings go to ${data.placing.name}.`}</p>
				<label class="check"><input type="checkbox" bind:checked={sendValues} /> <span>Also {data.placing.own ? 'use' : 'send'} up to three values from each of these columns. The suggestions get better, but values can hold names or prices.</span></label>
				<button class="btn quiet" onclick={suggestPlaces}>Suggest places</button>
			{/if}
		</div>
	{/if}
	<div class="match">
	<div>
	<ul class="rows columns">
		{#each columns as column, index}
			<li>
				<div class="from">
					<strong>{column.heading}</strong>
					<span class="label">{column.filled === 0 ? 'empty' : `${many(column.filled, 'row')} filled`}</span>
					{#if column.samples.length}
						<ul class="samples">{#each column.samples as sample}<li>{sample.length > 110 ? `${sample.slice(0, 110)}…` : sample}</li>{/each}</ul>
					{/if}
				</div>
				<div class="to">
					<label class="visually-hidden" for="target-{index}">Where “{column.heading}” goes</label>
					<select id="target-{index}" bind:value={column.target} onchange={() => { column.why = ''; delete offers[index]; }}>
						<option value="skip">Leave this column out</option>
						<optgroup label="Storywell’s own boxes">{#each TARGETS as [value, label]}<option {value}>{label}</option>{/each}</optgroup>
						{#if data.fields.length}
							<optgroup label="Fields this collection has">{#each data.fields as field (field.id)}<option value="field:{field.id}">{field.label}{field.shown ? '' : ' (stewards only)'}</option>{/each}</optgroup>
						{/if}
						<optgroup label="Something else"><option value="new">Make a new field</option></optgroup>
					</select>
					{#if column.target === 'new'}
						{const known = $derived(standardField(column.standard))}
						<div class="new">
							{#if known}
								<label class="check"><input type="checkbox" bind:checked={column.useStandard} /> <span>Switch on <strong>{known.label}</strong>, one of the standard fields, and put these words there</span></label>
							{/if}
							{#if !known || !column.useStandard}
								<label class="small" for="label-{index}">Name of the new field</label>
								<input id="label-{index}" type="text" maxlength="80" bind:value={column.newLabel} />
							{/if}
							{#if known && column.useStandard && !known.shown}
								<p class="hint">Only stewards will see it.</p>
							{:else}
								<label class="check"><input type="checkbox" bind:checked={column.newShown} /> <span>Visitors may see this once an item is published</span></label>
							{/if}
						</div>
					{/if}
					{#if column.why}<p class="hint">{column.why}</p>{/if}
					{#if offers[index]}
						{const offer = $derived(offers[index])}
						{#if offer.was}
							<p class="hint suggested"><strong>Suggested, please check.</strong> <button class="link-btn" onclick={() => { columns[index] = offer.was!; delete offers[index]; }}>Put it back<span class="visually-hidden">: {column.heading}</span></button></p>
						{:else}
							<p class="hint suggested">
								{offer.key === 'skip' ? 'This may be bookkeeping from another program.' : `This may belong in “${offer.label}”.`}
								<button class="link-btn" onclick={() => { columns[index] = placeColumn(column, offer.key, data.fields); delete offers[index]; }}>{offer.key === 'skip' ? 'Leave it out' : 'Put it there'}<span class="visually-hidden">: {column.heading}</span></button>
							</p>
						{/if}
					{/if}
				</div>
			</li>
		{/each}
	</ul>
	{#if noTitleColumn}<p class="notice">No column goes to Title. Every item needs a title, so choose one, or go on and each row will get a stand-in such as “Untitled, 1994.12.3”.</p>{/if}
	{#each joined as group}<p class="notice">{group.headings.join(' and ')} both go to “{group.label}”. Their words will be joined.</p>{/each}
	{#if tooMany > 0}<p class="notice" role="alert">A collection can have {MOST_FIELDS} fields of its own, and this would make {many(tooMany, 'more', 'more')} than that. Leave some columns out, or put the ones with the fewest words together in one field. <button class="link-btn" onclick={() => (columns = keepTogether(columns, data.fields))}>Put them together</button></p>{/if}
	{#if together.length}<p class="notice">{many(together.length, 'column goes', 'columns go')} into one field called “{TOGETHER}”, which only stewards see. Each one keeps its heading there. A collection can have {MOST_FIELDS} fields of its own, and this list has more.</p>{/if}
	<div class="left-out">
		{#if leftOutFilled.length}
			<p><strong>{many(leftOutFilled.length, 'column')} will be left out:</strong> {leftOutFilled.map((column) => column.heading).join(', ')}. Your file is not changed, and you can bring them in later.</p>
		{:else}
			<p>Every column with something in it is being brought in.</p>
		{/if}
	</div>
	</div>
	<aside aria-labelledby="first-three">
		<h3 id="first-three">{firstThree.length === 1 ? 'How the first one will look' : `How the first ${firstThree.length === 2 ? 'two' : 'three'} will look`}</h3>
		<p class="muted">This changes as you choose.</p>
		{#if firstThree.length > 1}
			<div class="row which" role="group" aria-label="Which one to show">
				{#each firstThree as row, index (row.n)}<button class="btn quiet" aria-pressed={look === index} onclick={() => (look = index)}>{['First', 'Second', 'Third'][index]}</button>{/each}
			</div>
		{/if}
		{#if firstThree.length}{const row = $derived(firstThree[Math.min(look, firstThree.length - 1)])}<Preview {row} {columns} fields={data.fields} small />{/if}
	</aside>
	</div>
	<div class="row">
		<button class="btn" onclick={check} disabled={working || tooMany > 0}>{working ? 'Checking' : `Check ${many(sheet.rows.length, 'row')}`}</button>
		<button class="btn quiet" onclick={() => show(0)}>Choose another file</button>
	</div>
{:else if step === 2 && plan}
	<h2 tabindex="-1" bind:this={heading}>
		{#if plan.add.length === 0 && plan.fill.length === 0}Nothing new to bring in{:else if plan.fill.length === 0}{many(plan.add.length, 'new item')}{:else if plan.add.length === 0}{many(plan.fill.length, 'item')} to fill in{:else}{many(plan.add.length, 'new item')}, {many(plan.fill.length, 'item')} to fill in{/if}
	</h2>
	<p>{plan.add.length + plan.fill.length === 0 && plan.existing.length ? 'Everything in this list is already in the collection. If you want to fill boxes that are still empty, choose that here.' : 'Nothing has been saved yet. Here is what we noticed.'}</p>

	<ul class="rows checks">
		{#if known.length}
			<li>
				<h3>{many(plan.existing.length, 'row matches', 'rows match')} something already in this collection</h3>
				<p class="muted">For example {plan.existing.slice(0, 3).map((item) => `${item.local_id || item.accession}, ${item.title}`).join('; ')}.</p>
				<label class="check"><input type="radio" value="skip" bind:group={choices.existing} /> <span>Leave those rows out</span></label>
				<label class="check"><input type="radio" value="fill" bind:group={choices.existing} /> <span>Fill the empty boxes of those items. Words that are already there stay as they are.</span></label>
				{#if choices.existing === 'fill' && publishedHere}
					<div class="nested">
						<label class="check"><input type="checkbox" bind:checked={choices.fillPublished} /> <span>Also fill in {many(publishedHere, 'item')} that {publishedHere === 1 ? 'is' : 'are'} published</span></label>
						<p class="hint">New words on a published item need a second steward, so {publishedHere === 1 ? 'it' : 'they'} will leave public view until someone approves. If you leave this off, only fields that stewards alone can see are filled in there.</p>
					</div>
				{/if}
			</li>
		{/if}
		{#if plan.noTitle.length}
			<li>
				<h3>{many(plan.noTitle.length, 'row has', 'rows have')} no title</h3>
				<p class="muted">{folder ? 'They have a number for a name and no words inside them.' : `Look at ${rowsList(plan.noTitle)} in your list.`}</p>
				<label class="check"><input type="radio" value="stand-in" bind:group={choices.noTitle} /> <span>Give them a stand-in, such as “Untitled, 1994.12.3”</span></label>
				<label class="check"><input type="radio" value="leave-out" bind:group={choices.noTitle} /> <span>Leave those rows out</span></label>
			</li>
		{/if}
		{#if plan.repeated.length}
			<li>
				<h3>{many(plan.repeated.length, 'number is', 'numbers are')} used on more than one row</h3>
				<p class="muted">{plan.repeated.slice(0, 5).map((group) => `${group.number} on ${rowsList(group.rows)}`).join('; ')}{plan.repeated.length > 5 ? `; and ${plan.repeated.length - 5} more` : ''}.</p>
				<label class="check"><input type="radio" value="all" bind:group={choices.repeated} /> <span>Bring in every row as its own item</span></label>
				<label class="check"><input type="radio" value="first" bind:group={choices.repeated} /> <span>Bring in the first row for each number, and add the file names from the others to it</span></label>
			</li>
		{/if}
		{#if plan.badDates.length}
			<li>
				<h3>{many(plan.badDates.reduce((sum, date) => sum + date.rows, 0), 'date')} could not be placed in time</h3>
				<p class="muted">{plan.badDates.slice(0, 8).map((date) => `“${date.text}”${date.rows > 1 ? ` (${date.rows})` : ''}`).join(', ')}{plan.badDates.length > 8 ? `, and ${plan.badDates.length - 8} more` : ''}.</p>
				<p>The words are kept exactly as written. These items come last when things are sorted by date, until someone adds a year with four digits.</p>
			</li>
		{/if}
		{#if plan.rights.length}
			<li>
				<h3>{many(plan.rights.length, 'rights phrase is', 'rights phrases are')} not one of the standard statements</h3>
				<p>Museums and libraries share a short list of statements about copyright, from RightsStatements.org. If you are sure which one your words mean, choose it here. If you are not, leave it. Your own words are kept in the rights note either way.</p>
				<ul class="plain words">
					{#each plan.rights.slice(0, 40) as phrase, index (phrase.text)}
						<li>
							<label for="rights-{index}">{phrase.text.length > 160 ? `${phrase.text.slice(0, 160)}…` : phrase.text} <span class="label">{many(phrase.rows, 'row')}</span></label>
							<select id="rights-{index}" value={choices.rights[phrase.text] ?? ''} onchange={(event) => (choices.rights = { ...choices.rights, [phrase.text]: event.currentTarget.value })}>
								<option value="">Copyright not evaluated</option>
								{#each [...RIGHTS.filter(([code]) => code !== 'CNE'), ...LICENSES] as [code, label]}<option value={code}>{label}</option>{/each}
							</select>
						</li>
					{/each}
				</ul>
				{#if plan.rights.length > 40}<p class="muted">And {plan.rights.length - 40} more, which will be saved as “Copyright not evaluated” with their words in the rights note.</p>{/if}
			</li>
		{/if}
		{#if plan.kinds.length}
			<li>
				<h3>{many(plan.kinds.length, 'word', 'words')} for kinds of things to look at</h3>
				<p>Storywell has a short list of kinds. This is the nearest one for each of your words.</p>
				<ul class="plain words">
					{#each plan.kinds.slice(0, 40) as word, index (word.text)}
						<li>
							<label for="kind-{index}">{word.text} <span class="label">{many(word.rows, 'row')}</span></label>
							<select id="kind-{index}" value={choices.kinds[word.text] ?? word.kind ?? choices.defaultKind} onchange={(event) => (choices.kinds = { ...choices.kinds, [word.text]: event.currentTarget.value })}>
								{#each KINDS as [value, label]}<option {value}>{label}</option>{/each}
							</select>
						</li>
					{/each}
				</ul>
				{#if plan.kinds.length > 40}<p class="muted">And {plan.kinds.length - 40} more, which will use our guess.</p>{/if}
				<label class="check"><input type="checkbox" bind:checked={choices.keepKindWords} /> <span>Keep your own words as subjects too, so nothing is lost</span></label>
			</li>
		{/if}
		{#if plan.long.length}
			<li>
				<h3>{many(plan.long.length, 'cell is', 'cells are')} longer than the box</h3>
				<p class="muted">{plan.long.slice(0, 5).map((cell) => `${cell.heading} on row ${cell.n}`).join('; ')}{plan.long.length > 5 ? `; and ${plan.long.length - 5} more` : ''}.</p>
				{#if plan.long.some((cell) => cell.moved)}<p>The box gets the beginning, and the whole text goes at the end of the description.</p>{/if}
				{#if plan.long.some((cell) => !cell.moved)}
					<p><strong>These will be cut short:</strong> {plan.long.filter((cell) => !cell.moved).slice(0, 10).map((cell) => `${cell.heading} on row ${cell.n}, after ${cell.limit.toLocaleString('en-US')} ${cell.heading === 'Subjects' ? 'subjects' : 'letters'}`).join('; ')}. To keep a long column whole, go back and send it to Description.</p>
				{/if}
			</li>
		{/if}
		{#if plan.oralHistories}
			<li>
				<h3>{many(plan.oralHistories, 'row is an oral history', 'rows are oral histories')}</h3>
				<p>These come in as records only. An interview needs its narrator’s consent and review, so add the recording from its own page, and publish each one by itself.</p>
			</li>
		{/if}
		{#if plan.leftOut.length}
			<li>
				<h3>{many(plan.leftOut.length, 'row')} will be left out</h3>
				<details>
					<summary>See which ones</summary>
					<ul>{#each plan.leftOut.slice(0, 200) as row}<li>Row {row.n}{row.name ? `, ${row.name}` : ''}. {row.why}</li>{/each}</ul>
					{#if plan.leftOut.length > 200}<p class="muted">And {(plan.leftOut.length - 200).toLocaleString('en-US')} more.</p>{/if}
				</details>
			</li>
		{/if}
		<li>
			{#if !folder}<h3>Columns</h3>{/if}
			{#if !folder}<p>
				{#if newFields.length}{many(newFields.length, 'new field')}: {newFields.map((column) => `${newFieldLabel(column)}${column.newShown ? ' (visitors may see it)' : ''}`).join(', ')}.{/if}
				{#if newFields.some((column) => !column.newShown)}Fields without a note are for stewards only.{/if}
				{leftOutFilled.length ? `Left out: ${leftOutFilled.map((column) => column.heading).join(', ')}.` : 'No column with anything in it is left out.'}
			</p>{/if}
			{#if plan.add.length && (plan.kinds.length || !columns.some((column) => column.target === 'kind') || plan.add.some((row) => row.values.kind === choices.defaultKind))}
				<div class="field default-kind">
					<label for="default-kind">{folder ? 'Save the pictures as' : 'When a row does not say what kind of thing it is, save it as'}</label>
					<select id="default-kind" bind:value={choices.defaultKind}>{#each KINDS as [value, label]}<option {value}>{label}</option>{/each}</select>
				</div>
			{/if}
		</li>
	</ul>

	{#if shown}
		<section class="preview" aria-labelledby="preview-title">
			<div class="spread">
				<h3 id="preview-title">How {folder ? 'number' : 'row'} {shown.n} will look</h3>
				<div class="row">
					<button class="btn quiet" onclick={() => (shownAt = Math.max(0, shownAt - 1))} disabled={shownAt === 0}>Earlier</button>
					<button class="btn quiet" onclick={() => (shownAt = Math.min(preview.length - 1, shownAt + 1))} disabled={shownAt >= preview.length - 1}>Next</button>
					<button class="btn quiet" onclick={() => (shownAt = Math.floor(Math.random() * preview.length))}>{folder ? 'Any item' : 'Any row'}</button>
				</div>
			</div>
			<div class="shown" aria-live="polite"><Preview row={shown} {columns} fields={data.fields} /></div>
		</section>
	{/if}

	<div class="row">
		<button class="btn" onclick={bringIn} disabled={preview.length === 0}>
			{plan.add.length === 0 && plan.fill.length > 0 ? `Fill in ${many(plan.fill.length, 'item')}` : `Bring in ${many(preview.length, folder ? 'item' : 'row')} as private drafts`}
		</button>
		<button class="btn quiet" onclick={back}>{folder ? 'Back to the pictures' : 'Back to the columns'}</button>
	</div>
	<p class="muted after">
		{#if plan.add.length}You can undo this as long as nobody has worked on the new drafts.{/if}
		{#if plan.fill.length}Boxes that are filled in on items already here stay filled in, so check those with care.{/if}
	</p>
{:else if step === 3 && plan}
	<h2 tabindex="-1" bind:this={heading}>{stopped ? 'This stopped before the end' : 'Bringing them in'}</h2>
	<p aria-live="polite">{sent.toLocaleString('en-US')} of {many(preview.length, 'row')} saved. {waiting}</p>
	<progress value={sent} max={preview.length}>{sent} of {preview.length}</progress>
	{#if stopped}
		<p>Rows that arrived are safe. Carrying on will not add anything twice.</p>
		<button class="btn" onclick={bringIn}>Carry on</button>
	{:else}
		<p class="muted">Please keep this page open. If it closes, you can come back and carry on with the same {folder ? 'folder' : 'file'}.</p>
	{/if}
{/if}

<style>
	.suggest {
		max-width: 44rem;
		margin-bottom: 1.5rem;
		padding: 0.9rem 0 1rem;
		border-block: 1px solid var(--rule);
	}
	.suggest p {
		margin: 0 0 0.6rem;
	}
	.suggested {
		color: var(--ink);
	}
	.help {
		font-size: 0.95rem;
	}
	.lede {
		margin-bottom: 1.25rem;
	}
	.steps {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.5rem;
		margin: 0 0 1.75rem;
		padding: 0 0 0.75rem;
		list-style: none;
		border-bottom: 1px solid var(--rule);
		color: var(--ink-3);
		font-size: 0.95rem;
	}
	.steps [aria-current] {
		color: var(--ink);
		font-weight: 500;
	}
	h2 {
		margin-bottom: 0.75rem;
	}
	h2:focus {
		outline: none;
	}
	.problem {
		margin-bottom: 1.25rem;
	}
	.before {
		margin-top: 3rem;
	}
	.title {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.2rem;
		overflow-wrap: anywhere;
	}
	.rows .label {
		margin: 0.15rem 0 0;
	}
	.wide {
		max-width: 48rem;
	}
	.reading {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: 0 2rem;
		margin-bottom: 0.5rem;
	}
	.reading .field {
		flex: 0 1 22rem;
	}
	.reading .check {
		flex-basis: 100%;
	}
	.count {
		margin-top: 1.25rem;
	}
	.match {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 21rem;
		align-items: start;
		gap: 2rem 3rem;
		margin-bottom: 1.5rem;
	}
	.match aside {
		position: sticky;
		top: 1rem;
		max-height: calc(100vh - 2rem);
		overflow-y: auto;
	}
	.match aside h3 {
		margin: 0;
	}
	.match aside .muted {
		margin: 0.2rem 0 0.75rem;
		font-size: 0.9rem;
	}
	.which {
		gap: 0.4rem;
		margin-bottom: 0.6rem;
	}
	.which .btn {
		min-height: 2.75rem;
		padding-inline: 0.9rem;
	}
	.which [aria-pressed='true'] {
		border-color: var(--ink);
		box-shadow: inset 0 0 0 1px var(--ink);
	}
	.columns > li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 20rem);
		gap: 0.75rem 2rem;
		padding-block: 1.1rem;
	}
	.from strong {
		overflow-wrap: anywhere;
		margin-right: 0.5rem;
	}
	.samples {
		margin: 0.35rem 0 0;
		padding: 0;
		list-style: none;
		color: var(--ink-2);
		font-size: 0.95rem;
	}
	.samples li {
		overflow-wrap: anywhere;
	}
	.samples li + li {
		margin-top: 0.15rem;
	}
	.new {
		margin-top: 0.6rem;
	}
	.small,
	.hint {
		font-size: 0.875rem;
	}
	.hint {
		margin: 0.4rem 0 0;
		color: var(--ink-3);
	}
	.check {
		min-height: 2.75rem;
		align-items: center;
	}
	.check input {
		margin: 0;
	}
	.notice {
		margin-block: 1rem;
	}
	.left-out {
		margin-block: 1.25rem;
	}
	.checks {
		margin-bottom: 2rem;
	}
	.checks > li {
		padding-block: 1.25rem;
	}
	.checks h3 {
		margin-bottom: 0.4rem;
	}
	.checks p {
		margin-bottom: 0.5rem;
		overflow-wrap: anywhere;
	}
	.nested {
		padding-left: 1.8rem;
	}
	.words li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 20rem);
		align-items: center;
		gap: 0.25rem 1.5rem;
		padding-block: 0.3rem;
	}
	.words label {
		overflow-wrap: anywhere;
	}
	summary {
		min-height: 2.75rem;
		line-height: 2.75rem;
		cursor: pointer;
	}
	details ul {
		max-height: 18rem;
		overflow-y: auto;
		padding-left: 1.1rem;
	}
	.default-kind {
		max-width: 28rem;
		margin-top: 0.75rem;
	}
	.preview {
		margin-bottom: 2rem;
	}
	.shown {
		margin-top: 1rem;
	}
	.after {
		margin-top: 1rem;
		font-size: 0.95rem;
	}
	progress {
		display: block;
		width: 100%;
		height: 0.4rem;
		margin-bottom: 1.25rem;
		accent-color: var(--accent);
	}
	@media (max-width: 68rem) {
		.match {
			grid-template-columns: minmax(0, 1fr);
		}
		.match aside {
			position: static;
			max-height: none;
		}
	}
	@media (max-width: 44rem) {
		.columns > li,
		.words li {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
