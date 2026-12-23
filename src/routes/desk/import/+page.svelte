<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import type { PageProps } from './$types';
	import { Refused, send } from '#lib/client/send.ts';
	import { readCsv, type Letters, type Sheet } from '#lib/shared/csv.ts';
	import { formatDay } from '#lib/shared/dates.ts';
	import {
		buildPlan,
		DEFAULT_CHOICES,
		guessColumns,
		inBatches,
		MOST_FIELDS,
		MOST_ROWS,
		newFieldLabel,
		TARGETS,
		targetLabel,
		toSent,
		type Choices,
		type Column,
		type Existing,
		type PlanRow
	} from '#lib/shared/import.ts';
	import { standardField } from '#lib/shared/standard-fields.ts';
	import { KINDS, kindLabel, LICENSES, RIGHTS, rightsLabel } from '#lib/shared/vocab.ts';

	let { data }: PageProps = $props();

	const STEPS = ['Choose the file', 'Match the columns', 'Check', 'Bring in'];
	let step = $state(0);
	let file = $state.raw<File | null>(null);
	let sheet = $state.raw<Sheet | null>(null);
	let letters = $state<Letters>('utf-8');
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
	const newFields = $derived(columns.filter((column) => column.target === 'new'));
	const noTitleColumn = $derived(!columns.some((column) => column.target === 'title'));
	const madeUp = $derived(newFields.filter((column) => !column.useStandard));
	const tooMany = $derived(madeUp.length ? data.fields.filter((field) => !field.standard).length + new Set(madeUp.map((column) => newFieldLabel(column).toLowerCase())).size - MOST_FIELDS : 0);
	const joined = $derived(
		TARGETS.map(([key, label]) => ({ label, headings: columns.filter((column) => column.target === key).map((column) => column.heading) })).filter((group) => group.headings.length > 1)
	);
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

	async function choose(chosen: File | undefined | null, forced?: Letters) {
		if (!chosen) return;
		file = chosen;
		problem = '';
		reading = true;
		try {
			const bytes = new Uint8Array(await chosen.arrayBuffer());
			const digest = await crypto.subtle.digest('SHA-256', bytes);
			sheetHash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
			let read: Sheet;
			if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
				const { readXlsx } = await import('#lib/shared/xlsx.ts');
				read = await readXlsx(bytes);
				letters = 'utf-8';
			} else if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
				throw new Error('This is an older Excel file (.xls). Open it in Excel, choose Save As, pick “CSV UTF-8”, and choose the new file here.');
			} else {
				const csv = readCsv(bytes, forced);
				read = csv;
				letters = csv.letters;
			}
			if (read.headings.length === 0 || read.rows.length === 0) {
				throw new Error('No rows were found in this file. The first row should hold the headings, with one item on each row below it.');
			}
			if (read.rows.length > MOST_ROWS) {
				throw new Error(`This sheet has ${read.rows.length.toLocaleString('en-US')} rows. Up to ${MOST_ROWS.toLocaleString('en-US')} can come in at once, so please split it into parts.`);
			}
			if (data.resume && data.resume.sheet !== sheetHash) {
				throw new Error(`This is not the same file as “${data.resume.name}”, or it has changed since. Choose the same file to carry on, or start a new import.`);
			}
			sheet = read;
			columns = guessColumns(read, data.fields);
			choices = structuredClone(DEFAULT_CHOICES);
			importId = data.resume?.id ?? newImportId();
			known = [];
			if (data.resume) {
				const saved = data.resume.plan as { columns: Partial<Column>[]; choices: Choices };
				columns = columns.map((column, index) => ({ ...column, ...saved.columns[index] }));
				choices = saved.choices;
				await check();
			} else await show(1);
		} catch (error) {
			sheet = null;
			problem = (error as Error).message || 'This file could not be read.';
		}
		reading = false;
	}

	/** Asks which numbers are already here, then works out what every row will become. */
	async function check() {
		if (!sheet || !data.active) return;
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
		if (!plan || !sheet || !data.active || !file) return;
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
					name: file.name,
					total: plan.add.length + plan.fill.length,
					sheet: sheetHash,
					mapping: {
						columns: columns.map(({ heading, target, newLabel, newShown, standard, useStandard }) => ({ heading, target, newLabel, newShown, standard, useStandard })),
						choices: $state.snapshot(choices)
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
	const start = untrack(() => data.resume);
</script>

<svelte:head><title>Bring in a spreadsheet · Desk</title></svelte:head>
<svelte:window onbeforeunload={warn} />

<div class="page-head">
	<h1>Bring in a spreadsheet</h1>
	<a class="help" href="/desk/import/guide">How to prepare your sheet and scans</a>
</div>
<p class="lede">Each row becomes an item. Everything arrives as a private draft that only stewards can see.</p>

<ol class="steps" aria-label="Steps">
	{#each STEPS as name, index}
		<li aria-current={step === index ? 'step' : undefined} class:done={index < step}>{index + 1}. {name}</li>
	{/each}
</ol>

{#if problem}<p class="notice problem" role="alert">{problem}</p>{/if}

{#if step === 0}
	{#if start}
		<p class="notice">“{start.name}” stopped before the end. Choose the same file again and it will carry on. Rows that already arrived are not added twice.</p>
	{/if}
	<label class="drop" ondragover={(event) => event.preventDefault()} ondrop={(event) => (event.preventDefault(), choose(event.dataTransfer?.files[0]))}>
		<input class="visually-hidden" type="file" accept=".csv,.tsv,.tab,.txt,.xlsx,.xls,text/csv,text/tab-separated-values" disabled={reading} onchange={(event) => choose(event.currentTarget.files?.[0])} />
		<span class="big">{reading ? 'Reading' : 'Choose a CSV or Excel file'}</span>
		<span class="muted">PastPerfect, CatalogIt, Airtable, Excel and Google Sheets can all save one. It is read here in your browser, and nothing is saved until you have checked it.</span>
	</label>

	{#if data.imports.length}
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
	<p>
		{file?.name} has {many(sheet.rows.length, 'row')} and {many(sheet.headings.length, 'column')}. These are our guesses from the headings. Please check each one.
		{#each sheet.notes as note}{' '}{note}{/each}
	</p>
	{#if letters === 'windows-1252' || letters === 'macintosh'}
		<div class="field letters">
			<label for="letters">Do accents and quotation marks look right below?</label>
			<select id="letters" value={letters} onchange={(event) => choose(file, event.currentTarget.value as Letters)}>
				<option value="windows-1252">Read as Windows letters</option>
				<option value="macintosh">Read as older Mac letters</option>
			</select>
		</div>
	{/if}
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
					<select id="target-{index}" bind:value={column.target} onchange={() => (column.why = '')}>
						<option value="skip">Leave this column out</option>
						<optgroup label="Storywell’s own boxes">{#each TARGETS as [value, label]}<option {value}>{label}</option>{/each}</optgroup>
						{#if data.fields.length}
							<optgroup label="Fields this collection has">{#each data.fields as field (field.id)}<option value="field:{field.id}">{field.label}{field.shown ? '' : ' (stewards only)'}</option>{/each}</optgroup>
						{/if}
						<optgroup label="Something else"><option value="new">Make a new field</option></optgroup>
					</select>
					{#if column.target === 'new'}
						{@const known = standardField(column.standard)}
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
				</div>
			</li>
		{/each}
	</ul>
	{#if noTitleColumn}<p class="notice">No column goes to Title. Every item needs a title, so choose one, or go on and each row will get a stand-in such as “Untitled, 1994.12.3”.</p>{/if}
	{#each joined as group}<p class="notice">{group.headings.join(' and ')} both go to “{group.label}”. Their words will be joined.</p>{/each}
	{#if tooMany > 0}<p class="notice" role="alert">A collection can have {MOST_FIELDS} fields of its own, and this would make {many(tooMany, 'more', 'more')} than that. Leave some columns out, or send them to Description.</p>{/if}
	<div class="left-out">
		{#if leftOutFilled.length}
			<p><strong>{many(leftOutFilled.length, 'column')} will be left out:</strong> {leftOutFilled.map((column) => column.heading).join(', ')}. Your file is not changed, and you can bring them in later.</p>
		{:else}
			<p>Every column with something in it is being brought in.</p>
		{/if}
	</div>
	<div class="row">
		<button class="btn" onclick={check} disabled={working || tooMany > 0}>{working ? 'Checking' : 'Check the rows'}</button>
		<button class="btn quiet" onclick={() => show(0)}>Choose another file</button>
	</div>
{:else if step === 2 && plan}
	<h2 tabindex="-1" bind:this={heading}>
		{#if plan.add.length === 0 && plan.fill.length === 0}Nothing to bring in{:else if plan.fill.length === 0}{many(plan.add.length, 'new item')}{:else if plan.add.length === 0}{many(plan.fill.length, 'item')} to fill in{:else}{many(plan.add.length, 'new item')}, {many(plan.fill.length, 'item')} to fill in{/if}
	</h2>
	<p>Nothing has been saved yet. Here is what we noticed.</p>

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
				<p class="muted">In the sheet, {rowsList(plan.noTitle)}.</p>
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
				<h3>{many(plan.rights.length, 'rights phrase is', 'rights phrases are')} not a standard statement</h3>
				<p>Storywell uses the statements from RightsStatements.org. Choose one for each phrase if you are sure. Your own words are kept in the rights note either way.</p>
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
				<h3>{many(plan.kinds.length, 'word', 'words')} for kinds of things that Storywell does not use</h3>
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
			<h3>Columns</h3>
			<p>
				{#if newFields.length}{many(newFields.length, 'new field')}: {newFields.map((column) => `${newFieldLabel(column)}${column.newShown ? ' (visitors may see it)' : ''}`).join(', ')}.{/if}
				{#if newFields.some((column) => !column.newShown)}Fields without a note are for stewards only.{/if}
				{leftOutFilled.length ? `Left out: ${leftOutFilled.map((column) => column.heading).join(', ')}.` : 'No column with anything in it is left out.'}
			</p>
			{#if plan.add.length && (plan.kinds.length || !columns.some((column) => column.target === 'kind') || plan.add.some((row) => row.values.kind === choices.defaultKind))}
				<div class="field default-kind">
					<label for="default-kind">When a row does not say what kind of thing it is, save it as</label>
					<select id="default-kind" bind:value={choices.defaultKind}>{#each KINDS as [value, label]}<option {value}>{label}</option>{/each}</select>
				</div>
			{/if}
		</li>
	</ul>

	{#if shown}
		<section class="preview" aria-labelledby="preview-title">
			<div class="spread">
				<h3 id="preview-title">How row {shown.n} will look</h3>
				<div class="row">
					<button class="btn quiet" onclick={() => (shownAt = Math.max(0, shownAt - 1))} disabled={shownAt === 0}>Earlier</button>
					<button class="btn quiet" onclick={() => (shownAt = Math.min(preview.length - 1, shownAt + 1))} disabled={shownAt >= preview.length - 1}>Next</button>
					<button class="btn quiet" onclick={() => (shownAt = Math.floor(Math.random() * preview.length))}>Any row</button>
				</div>
			</div>
			<article aria-live="polite">
				<p class="number">{shown.existing ? `Fills in ${shown.existing.accession}` : 'New number'}{shown.values.local_id ? ` · ${shown.values.local_id}` : ''}</p>
				<p class="shown-title">{shown.values.title ?? shown.existing?.title}</p>
				{#if shown.values.summary}<p class="muted">{shown.values.summary}</p>{/if}
				<dl>
					{#each TARGETS.filter(([key]) => !['title', 'local_id', 'summary', 'accession', 'subjects', 'file'].includes(key)) as [key, label]}
						{@const value = shown.values[key as keyof typeof shown.values]}
						{#if value}<div><dt>{label}</dt><dd>{key === 'kind' ? kindLabel(value) : key === 'rights' ? rightsLabel(value) : value}</dd></div>{/if}
					{/each}
					{#if shown.subjects.length}<div><dt>Subjects</dt><dd>{shown.subjects.join('; ')}</dd></div>{/if}
					{#each Object.entries(shown.fields) as [index, value]}
						{@const column = columns[Number(index)]}
						{@const own = data.fields.find((field) => `field:${field.id}` === column.target)}
						<div>
							<dt>{own?.label ?? newFieldLabel(column)}</dt>
							<dd>{value} <span class="label">{(own ? own.shown : column.newShown) ? 'visitors may see this' : 'stewards only'}</span></dd>
						</div>
					{/each}
					{#if shown.files.length}<div><dt>{targetLabel('file')}</dt><dd>{shown.files.join('; ')}</dd></div>{/if}
				</dl>
			</article>
		</section>
	{/if}

	<div class="row">
		<button class="btn" onclick={bringIn} disabled={preview.length === 0}>
			{plan.add.length === 0 && plan.fill.length > 0 ? `Fill in ${many(plan.fill.length, 'item')}` : `Bring in ${many(preview.length, 'row')} as private drafts`}
		</button>
		<button class="btn quiet" onclick={() => show(1)}>Back to the columns</button>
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
		<p class="muted">Please keep this page open. If it closes, you can come back and carry on with the same file.</p>
	{/if}
{/if}

<style>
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
	.drop {
		display: grid;
		gap: 0.4rem;
		justify-items: center;
		text-align: center;
		margin-top: 1rem;
		padding: clamp(2.25rem, 7vw, 4rem) 1.25rem;
		border: 1px dashed var(--rule-2);
		background: var(--raised);
		cursor: pointer;
	}
	.drop:hover {
		border-color: var(--accent-text);
	}
	.drop:focus-within {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
	}
	.drop .muted {
		max-width: 54ch;
	}
	.big {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: clamp(1.4rem, 3vw, 1.85rem);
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
	.letters {
		max-width: 28rem;
	}
	.columns > li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 24rem);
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
	.preview article {
		margin-top: 1rem;
		padding: clamp(1rem, 3vw, 1.75rem);
		background: var(--raised);
		border: 1px solid var(--rule);
	}
	.shown-title {
		margin: 0.25rem 0 0.75rem;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: clamp(1.5rem, 3vw, 2rem);
		line-height: 1.15;
		overflow-wrap: anywhere;
	}
	dl {
		margin: 0;
	}
	dl > div {
		display: grid;
		grid-template-columns: 11rem minmax(0, 1fr);
		gap: 0 1.25rem;
		padding-block: 0.45rem;
		border-top: 1px solid var(--rule);
	}
	dt {
		color: var(--ink-3);
		font-size: 0.9rem;
	}
	dd {
		margin: 0;
		max-height: 12rem;
		overflow-y: auto;
		white-space: pre-line;
		overflow-wrap: anywhere;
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
	@media (max-width: 44rem) {
		.columns > li,
		.words li,
		dl > div {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
