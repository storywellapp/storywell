<script lang="ts">
	import type { PageProps } from './$types';
	import { tick, untrack } from 'svelte';
	import { beforeNavigate, goto, invalidateAll } from '$app/navigation';
	import ReadHandwriting from '#lib/components/ReadHandwriting.svelte';
	import ReadWords from '#lib/components/ReadWords.svelte';
	import { browsersShow } from '#lib/shared/photo.ts';

	let { data }: PageProps = $props();

	const key = $derived(`${data.file.id}:${data.current.page}`);
	const address = $derived(`/file/${data.file.id}/${encodeURIComponent(data.file.name)}`);
	const picture = $derived(data.file.mime.startsWith('image/') && (data.file.web || browsersShow(data.file.mime)));

	let body = $state(untrack(() => data.body));
	let saved = $state(untrack(() => data.body));
	let keeping = $state<'' | 'saving' | 'saved' | 'waiting'>('');
	let problem = $state('');
	let moved = $state(false);
	let agreed = $state(false);
	let zoom = $state(1);
	let timer: ReturnType<typeof setTimeout> | undefined;
	let holder = $state<HTMLDivElement>();
	let drawing = $state(false);
	let undrawn = $state(false);

	/** What is in the box is a draft by software, and it is kept apart until a person says they have checked it. */
	const drafting = $derived(data.source === 'draft');
	const locked = $derived(data.guarded && !agreed && !moved && !drafting);
	let box = $state<HTMLTextAreaElement>();
	const dirty = $derived(body.trim() !== saved.trim());

	// A new page, or words that software has just read.
	$effect(() => {
		void key;
		const incoming = data.body;
		untrack(() => {
			body = incoming;
			saved = incoming;
			keeping = '';
			problem = '';
		});
	});

	// Pages of a PDF, and pictures only this browser can decode, are drawn here.
	$effect(() => {
		const target = holder;
		const { file, current } = data;
		if (!target || picture) return;
		let left = false;
		drawing = true;
		undrawn = false;
		(async () => {
			const { openScan } = await import('#lib/client/ocr.ts');
			const scan = await openScan(file);
			const canvas = await scan.draw(current.page);
			scan.close();
			if (left) return;
			if (!canvas) throw new Error();
			canvas.setAttribute('role', 'img');
			canvas.setAttribute('aria-label', `Page ${current.number} of ${data.item.title}`);
			canvas.style.width = '100%';
			target.replaceChildren(canvas);
		})()
			.catch(() => (undrawn = !left))
			.finally(() => (drawing = left ? drawing : false));
		return () => {
			left = true;
			target.replaceChildren();
		};
	});

	async function save(always = false): Promise<boolean> {
		clearTimeout(timer);
		if ((!dirty && !always) || locked) return true;
		const sending = body;
		const file = data.file.id;
		const page = data.current.page;
		keeping = 'saving';
		problem = '';
		try {
			const response = await fetch(drafting ? `/desk/api/helpers/read/${file}` : `/desk/api/files/${file}/words`, {
				method: drafting ? 'PUT' : 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(drafting ? { page, body: sending, checked: always } : { source: 'typed', pages: [{ page, body: sending }] }),
				keepalive: sending.length < 20000
			});
			const result = (await response.json()) as { movedToReview?: boolean; message?: string };
			if (!response.ok) throw new Error(result.message);
			if (result.movedToReview) moved = true;
			if (file === data.file.id && page === data.current.page) {
				saved = sending;
				keeping = dirty ? 'waiting' : 'saved';
			}
			return true;
		} catch (error) {
			problem = (error as Error).message || 'The words were not saved. Check your connection and try again.';
			keeping = 'waiting';
			return false;
		}
	}

	function typed() {
		keeping = 'waiting';
		clearTimeout(timer);
		timer = setTimeout(() => save(), 2500);
	}

	async function turn(number: number | null) {
		if (number === null || !(await save())) return;
		await goto(`?page=${number}`, { replace: true, reset: false });
	}

	async function right() {
		if (!(await save(true))) return;
		await invalidateAll();
		await tick();
		if (data.next) await turn(data.next);
	}

	async function throwAway() {
		clearTimeout(timer);
		saved = body;
		await fetch(`/desk/api/helpers/read/${data.file.id}?page=${data.current.page}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' } });
		await invalidateAll();
	}

	/** The words where two readings differ, each once, in the order they come. */
	const doubtful = $derived([...new Set((data.draft?.marks ?? []).map(([start, end]) => data.draft!.body.slice(start, end)))]);
	let nth = 0;
	/** Selects the word in the box. Pressing again goes to the next place it stands. */
	function find(word: string) {
		if (!box) return;
		const same = box.value.slice(box.selectionStart, box.selectionEnd) === word;
		nth = same ? box.selectionEnd : 0;
		let at = -1;
		const edge = (letter: string | undefined) => !letter || !/[\p{L}\p{N}]/u.test(letter);
		for (const from of [nth, 0]) {
			at = box.value.indexOf(word, from);
			while (at !== -1 && !(edge(box.value[at - 1]) && edge(box.value[at + word.length]))) at = box.value.indexOf(word, at + 1);
			if (at !== -1) break;
		}
		box.focus();
		if (at !== -1) box.setSelectionRange(at, at + word.length);
	}

	beforeNavigate(({ to }) => {
		if (dirty && to?.route.id !== '/desk/items/[id]/words') save();
	});

	const zoomTo = (value: number) => (zoom = Math.min(5, Math.max(1, Math.round(value * 4) / 4)));
	const statusText = $derived({ '': '', saving: 'Saving', saved: 'Saved', waiting: 'Not saved yet' }[keeping]);
	const from = $derived(
		drafting ? 'Software wrote this draft from the picture. Nobody has checked it, and visitors cannot see it. What you change is kept with the draft.' :
		data.source === 'machine'
			? data.file.checked
				? 'These words were read by software, and a steward has checked them.'
				: 'These words were read by software and may contain mistakes. Compare them with the picture.'
			: data.source === 'typed'
				? 'A person typed or corrected these words.'
				: data.source
					? 'These words came with the file.'
					: 'Nobody has typed out this page yet.'
	);
</script>

<svelte:head><title>Words of {data.item.title} · Desk</title></svelte:head>

<div class="spread head">
	<div>
		<p class="number"><a href="/desk/items/{data.item.id}">{data.item.accession}</a></p>
		<h1>{data.item.title}</h1>
	</div>
	<div class="row">
		<button type="button" class="btn quiet" disabled={data.previous === null} onclick={() => turn(data.previous)}>Previous page</button>
		{#if data.count > 1}
			<select aria-label="Page" value={data.current.number} onchange={(event) => turn(Number(event.currentTarget.value))}>
				{#each data.list as page (page.number)}
					<option value={page.number}>Page {page.number}{page.source === null ? ', no words yet' : page.source === 'machine' ? ', read by software' : page.source === 'draft' ? ', a draft to check' : ''}</option>
				{/each}
			</select>
		{:else}<span class="muted">One page</span>{/if}
		<button type="button" class="btn quiet" disabled={data.next === null} onclick={() => turn(data.next)}>Next page</button>
	</div>
</div>

{#if moved}<p class="notice">This item has gone back for review, and it is hidden from visitors until a second steward approves it.</p>{/if}

<div class="sides">
	<section aria-label="The picture">
		<div class="row tools">
			<button type="button" class="btn quiet" disabled={zoom >= 5} onclick={() => zoomTo(zoom + 0.5)}>Larger</button>
			<button type="button" class="btn quiet" disabled={zoom <= 1} onclick={() => zoomTo(zoom - 0.5)}>Smaller</button>
			<button type="button" class="btn quiet" disabled={zoom === 1} onclick={() => zoomTo(1)}>Fit the width</button>
			<span class="label" aria-live="polite">{Math.round(zoom * 100)}%</span>
		</div>
		<!-- Arrow keys move around the picture, so it must take focus. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div class="frame" tabindex="0" role="region" aria-label="Page {data.current.number}. Use the arrow keys to move around it.">
			{#if picture}
				{#key key}
					<img
						src={zoom > 1.5 && browsersShow(data.file.mime) ? address : `${address}?size=web`}
						alt="Page {data.current.number} of {data.item.title}"
						style:width="{zoom * 100}%"
					/>
				{/key}
			{:else}
				{#if drawing}<p class="label state">Opening the page</p>{/if}
				{#if undrawn}<p class="state">This browser cannot open this picture. Add a JPEG copy of it on the item page.</p>{/if}
				<div bind:this={holder} style:width="{zoom * 100}%"></div>
			{/if}
		</div>
	</section>

	<section aria-label="The words">
		<div class="spread tools">
			<label for="words">Words on page {data.current.number}</label>
			<span class="label" aria-live="polite">{statusText}</span>
		</div>
		{#if locked}
			<div class="notice">
				<p>This item is published. When you save words here it goes back for review, and visitors cannot see it until a second steward approves it.</p>
				<button type="button" class="btn quiet" onclick={() => (agreed = true)}>I understand, let me type</button>
			</div>
		{/if}
		<textarea id="words" bind:this={box} bind:value={body} oninput={typed} onblur={() => save()} readonly={locked} spellcheck="false" aria-describedby="from"></textarea>
		<p id="from" class="muted from">{from}</p>
		{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
		{#if drafting}
			<div class="first">
				{#if doubtful.length}
					<h2 class="label">Look at these first</h2>
					<p class="muted">Two models read this page and did not agree on {doubtful.length === 1 ? 'this word' : `these ${doubtful.length}`}. Press one to find it. The other words can be wrong too.</p>
					<ul class="plain doubtful">{#each doubtful as word (word)}<li><button type="button" class="btn quiet" onclick={() => find(word)}>{word}</button></li>{/each}</ul>
				{:else if data.draft?.marks}
					<p class="muted">Two models read this page and agreed on every word. They can both be wrong, so compare each line.</p>
				{:else}
					<p class="muted">{data.draft?.here ? 'This browser read the page once, so no words are marked. It does not keep the lines as they are on the page, and it can correct the writer’s spelling without saying so.' : 'One model read this page, so no words are marked.'} Any word can be wrong.</p>
				{/if}
			</div>
			{#if data.guarded}<p class="notice">This item is published. When you say the page is checked, the item goes back for review, and visitors cannot see it until a second steward approves it.</p>{/if}
			<div class="row">
				<button type="button" class="btn" disabled={!body.trim() || keeping === 'saving'} onclick={right}>I have checked this page{data.next === null ? '' : ', go on'}</button>
				<button type="button" class="link-btn" onclick={throwAway}>Throw the draft away</button>
			</div>
		{:else}
		<div class="row">
			<button type="button" class="btn" disabled={locked || !dirty || keeping === 'saving'} onclick={() => save()}>Save</button>
			{#if data.source === 'machine' && !locked}
				<button type="button" class="btn quiet" onclick={right}>This page is right{data.next === null ? '' : ', go on'}</button>
			{/if}
		</div>
		{/if}
		{#if data.draft && !drafting && data.source === null}<p class="notice">Software looked for handwriting on this page and found nothing it could read.</p>{/if}
		{#if !locked && (data.source === null || data.source === 'machine') && !dirty}
			<div class="software">
				<ReadWords
					scans={[{ ...data.file, label: `page ${data.current.number}` }]}
					page={data.current.page}
					button={data.source ? 'Read this page again' : 'Read the printed words for me'}
					ondone={invalidateAll}
				/>
				<p class="muted hint">This happens in your browser, and the picture is not sent to anyone. It reads English print and typewriting.</p>
			</div>
			<div class="software">
				{#if data.help.engine && !data.help.refused}
					<ReadHandwriting scans={[{ ...data.file, label: `page ${data.current.number}`, asks: data.help.asks }]} help={data.help} page={data.current.page} button="Draft a reading of the handwriting" ondone={invalidateAll} />
					<p class="muted hint">{data.help.engine === 'browser' ? 'This happens in your browser too. Nothing is sent.' : `The picture of this page goes to ${data.help.name}.`} You get a draft to check.</p>
				{:else if data.help.refused}
					<p class="muted hint">Handwriting: {data.help.refused}</p>
				{:else if data.steward}
					<p class="muted hint">Software can also draft a reading of handwriting. <a href="/desk/settings/helpers">Set it up</a></p>
				{/if}
			</div>
		{/if}
		<details>
			<summary>How to type out a page</summary>
			<ul>
				<li>Type what is written, with its own spelling, even where it is wrong.</li>
				<li>Put a question mark in brackets after a word you are unsure of, like this: Ferryman [?].</li>
				<li>Write [cannot read] where you cannot make it out.</li>
				<li>Start a new line where the page does, if you can.</li>
			</ul>
		</details>
	</section>
</div>

<style>
	.head {
		margin-bottom: 1rem;
		align-items: flex-end;
	}
	.head h1 {
		font-size: clamp(1.5rem, 3vw, 2.1rem);
		margin: 0;
	}
	.head select {
		width: auto;
		max-width: 15rem;
	}
	.sides {
		display: grid;
		grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
		gap: clamp(1rem, 2.5vw, 2rem);
		align-items: start;
	}
	.tools {
		min-height: 2.75rem;
		margin-bottom: 0.6rem;
		align-items: center;
	}
	.tools label {
		font-weight: 500;
	}
	.frame {
		position: relative;
		overflow: auto;
		height: min(76vh, 60rem);
		background: var(--wash);
		border: 1px solid var(--rule);
	}
	.frame img {
		max-width: none;
		height: auto;
	}
	.state {
		padding: 1rem;
	}
	textarea {
		min-height: min(52vh, 40rem);
		font-family: var(--serif);
		font-size: 1.15rem;
		line-height: 1.55;
	}
	textarea[readonly] {
		background: var(--wash);
	}
	.notice {
		margin-bottom: 0.8rem;
	}
	.from {
		margin: 0.5rem 0 0.8rem;
		font-size: 0.95rem;
	}
	.software {
		margin-top: 1.25rem;
	}
	.first {
		margin-bottom: 1rem;
	}
	.first h2 {
		margin: 0 0 0.3rem;
	}
	.doubtful {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		max-height: 14rem;
		overflow-y: auto;
	}
	.doubtful .btn {
		padding-inline: 0.7rem;
		font-family: var(--serif);
		overflow-wrap: anywhere;
	}
	.hint {
		margin-top: 0.5rem;
		font-size: 0.9rem;
	}
	details {
		margin-top: 0.75rem;
	}
	summary {
		cursor: pointer;
		padding-block: 0.6rem;
	}
	details ul {
		margin: 0;
		padding-left: 1.2rem;
	}
	details li {
		margin-bottom: 0.3rem;
	}
	@media (max-width: 56rem) {
		.sides {
			grid-template-columns: minmax(0, 1fr);
		}
		.frame {
			height: 46vh;
		}
		textarea {
			min-height: 30vh;
		}
	}
</style>
