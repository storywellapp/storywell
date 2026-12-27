<script lang="ts">
	import OtherLanguages from '#lib/components/OtherLanguages.svelte';
	import type { PageProps } from './$types';
	import { untrack } from 'svelte';
	import { fromAction } from 'svelte/attachments';
	import { enhance } from '#lib/client/forms.ts';
	import Approve from '#lib/components/Approve.svelte';
	import EmbedPanel from '#lib/components/EmbedPanel.svelte';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { formatMoment } from '#lib/shared/dates.ts';
	import { formatTime, parseTime } from '#lib/shared/transcript.ts';
	import { CHECKLIST } from '#lib/shared/vocab.ts';

	let { data, form }: PageProps = $props();

	type Kind = 'heading' | 'text' | 'item' | 'quote' | 'place';
	interface Block {
		key: number;
		kind: Kind;
		body: string;
		accession: string;
		place_id: string;
		at: number | null;
		caption: string;
		attribution: string;
	}

	const KIND_LABEL: Record<Kind, string> = { heading: 'Heading', text: 'Text', item: 'Item', quote: 'Quote', place: 'Place' };
	const STATUS: Record<string, string> = { draft: 'Draft', review: 'Waiting for review', published: 'Published' };
	let nextKey = 0;
	const fresh = () => data.blocks.map((block) => ({ ...block, key: nextKey++ }) as Block);

	// svelte-ignore state_referenced_locally
	let blocks = $state<Block[]>(fresh());
	// svelte-ignore state_referenced_locally
	let title = $state(data.story.title);
	// svelte-ignore state_referenced_locally
	let access = $state(data.story.access);
	let saved = $state('');

	const serialize = () => JSON.stringify(blocks.map(({ key: _key, ...rest }) => rest));

	$effect.pre(() => {
		// After a save, the server's copy is the truth again.
		void data.blocks;
		void data.story;
		untrack(() => {
			blocks = fresh();
			title = data.story.title;
			access = data.story.access;
			saved = serialize();
		});
	});

	const dirty = $derived(serialize() !== saved);
	const byAccession = $derived(new Map(data.items.map((item) => [item.accession.toLowerCase(), item])));
	const lookup = (accession: string) => byAccession.get(accession.trim().toLowerCase());
	const story = $derived(data.story);
	const publicUrl = $derived(`/c/${data.collectionSlug}/stories/${story.slug}`);

	function add(kind: Kind) {
		blocks.push({ key: nextKey++, kind, body: '', accession: '', place_id: data.places[0]?.id ?? '', at: null, caption: '', attribution: '' });
		requestAnimationFrame(() => document.getElementById(`block-${blocks[blocks.length - 1].key}`)?.querySelector<HTMLElement>('input, textarea, select')?.focus());
	}

	function move(index: number, by: number) {
		const target = index + by;
		if (target < 0 || target >= blocks.length) return;
		const [block] = blocks.splice(index, 1);
		blocks.splice(target, 0, block);
	}

	function remove(index: number) {
		const block = blocks[index];
		const empty = !block.body && !block.accession && !block.caption;
		if (empty || confirm(`Remove this ${KIND_LABEL[block.kind].toLowerCase()} block?`)) blocks.splice(index, 1);
	}

	function setTime(block: Block, value: string) {
		const ms = value.trim() ? parseTime(value) : null;
		block.at = ms === null ? null : Math.floor(ms / 1000);
	}

	function grow(node: HTMLTextAreaElement) {
		const fit = () => {
			node.style.height = 'auto';
			node.style.height = `${node.scrollHeight + 2}px`;
		};
		fit();
		node.addEventListener('input', fit);
		return { destroy: () => node.removeEventListener('input', fit) };
	}

	function warn(event: BeforeUnloadEvent) {
		if (dirty) event.preventDefault();
	}
	const keep = () => ({ update }: { update: (options: { reset: boolean }) => Promise<void> }) => update({ reset: false });
</script>

<svelte:window onbeforeunload={warn} />
<svelte:head><title>{story.title} · Stories · Desk</title></svelte:head>

<datalist id="items">
	{#each data.items as item (item.accession)}<option value={item.accession}>{item.title}</option>{/each}
</datalist>

<div class="spread top">
	<div>
		<p class="number"><a href="/desk/stories">Stories</a> · {STATUS[story.status]}</p>
	</div>
	<div class="row">
		<HelpLink topic="telling-a-story" />
		<OtherLanguages kind="story" id={story.id} />
		<a class="btn quiet" href={publicUrl}>{story.status === 'published' ? 'Open the story' : 'Preview'}</a>
	</div>
</div>

{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}
{#if form?.movedToReview}<p class="notice">This story has gone back for review, and it is hidden until a second steward approves the change.</p>{:else if form?.saved}<p class="notice good" role="status">Saved.</p>{/if}

<h1 class="visually-hidden">Story: {story.title}</h1>
<form method="POST" action="?/save" {@attach enhance(keep)} class="editor">
	<input type="hidden" name="blocks" value={serialize()} />

	<div class="meta">
		<label class="visually-hidden" for="title">Title</label>
		<input id="title" class="headline" name="title" type="text" bind:value={title} placeholder="Title" required />
		<div class="field"><label for="summary">A sentence about it</label><input id="summary" name="summary" type="text" value={story.summary} placeholder="How a church kitchen fed forty families through the strike." /></div>
		<div class="pair">
			<div class="field">
				<label for="slug">Address</label>
				<input id="slug" name="slug" type="text" value={story.slug} />
				<span class="hint">/c/{data.collectionSlug}/stories/{story.slug}</span>
			</div>
			<div class="field">
				<label for="cover">Cover item <span class="muted">(optional)</span></label>
				<input id="cover" name="cover" type="text" list="items" value={data.cover} placeholder="HS-0004" />
				<span class="hint">Its image leads the story, for readers who can see it.</span>
			</div>
		</div>
		<fieldset class="who">
			<legend class="field-label">Who can read it</legend>
			<label class="check"><input type="radio" name="access" value="public" bind:group={access} /> <span>Anyone</span></label>
			<label class="check"><input type="radio" name="access" value="circle" bind:group={access} /> <span>A circle</span></label>
			<label class="check"><input type="radio" name="access" value="stewards" bind:group={access} /> <span>Stewards only</span></label>
			{#if access === 'circle'}
				<select name="circle" aria-label="Circle">
					{#each data.circles as circle (circle.id)}<option value={circle.id} selected={circle.id === story.circle_id}>{circle.name}</option>{/each}
				</select>
			{/if}
		</fieldset>
		<p class="muted small">Each block shows only what a reader is allowed to see. Restricted or withdrawn items drop out of the story for readers who cannot see them.</p>
	</div>

	<ol class="blocks">
		{#each blocks as block, index (block.key)}
			<li class="block" data-kind={block.kind} id="block-{block.key}">
				<div class="block-head">
					<span class="label">{KIND_LABEL[block.kind]}</span>
					<span class="controls">
						<button type="button" class="icon" onclick={() => move(index, -1)} disabled={index === 0} aria-label="Move up">↑</button>
						<button type="button" class="icon" onclick={() => move(index, 1)} disabled={index === blocks.length - 1} aria-label="Move down">↓</button>
						<button type="button" class="icon" onclick={() => remove(index)} aria-label="Remove this block">×</button>
					</span>
				</div>

				{#if block.kind === 'heading'}
					<input class="h-input" type="text" bind:value={block.body} placeholder="A heading" aria-label="Heading" />
				{:else if block.kind === 'text'}
					<textarea class="prose-input" {@attach fromAction(grow)} bind:value={block.body} rows="3" placeholder="Write in plain words. A blank line starts a new paragraph." aria-label="Text"></textarea>
					<span class="hint">*Italic*, **bold**, and [links](https://example.org) work here.</span>
				{:else if block.kind === 'item'}
					<div class="pair">
						<div class="field"><label for="acc-{block.key}">Item number</label><input id="acc-{block.key}" type="text" list="items" bind:value={block.accession} placeholder="HS-0002" /></div>
						<div class="field"><label for="cap-{block.key}">Caption <span class="muted">(optional)</span></label><input id="cap-{block.key}" type="text" bind:value={block.caption} /></div>
					</div>
					{#if block.accession}
						{const found = $derived(lookup(block.accession))}
						<p class={['found', { missing: !found }]}>{found ? found.title : 'No item has that number in this collection.'}{#if found && found.status !== 'published'} <span class="label">not published yet</span>{/if}</p>
					{/if}
				{:else if block.kind === 'quote'}
					<textarea class="quote-input" {@attach fromAction(grow)} bind:value={block.body} rows="2" placeholder="Words from a record or an interview" aria-label="Quote"></textarea>
					<div class="trio">
						<div class="field"><label for="attr-{block.key}">Who said or wrote it</label><input id="attr-{block.key}" type="text" bind:value={block.attribution} placeholder="Lena Sayles, 2026" /></div>
						<div class="field"><label for="from-{block.key}">From item <span class="muted">(optional)</span></label><input id="from-{block.key}" type="text" list="items" bind:value={block.accession} /></div>
						{#if lookup(block.accession)?.kind === 'oral-history'}
							<div class="field"><label for="at-{block.key}">At</label><input id="at-{block.key}" type="text" inputmode="numeric" value={block.at === null ? '' : formatTime(block.at * 1000)} onchange={(event) => setTime(block, event.currentTarget.value)} placeholder="0:42" /></div>
						{/if}
					</div>
					{#if block.accession}<p class="muted small">Readers who cannot open that item’s files will not see this quote.</p>{/if}
				{:else if block.kind === 'place'}
					{#if data.places.length}
						<div class="pair">
							<div class="field">
								<label for="pl-{block.key}">Place</label>
								<select id="pl-{block.key}" bind:value={block.place_id}>
									{#each data.places as place (place.id)}<option value={place.id}>{place.name}</option>{/each}
								</select>
							</div>
							<div class="field"><label for="pcap-{block.key}">Caption <span class="muted">(optional)</span></label><input id="pcap-{block.key}" type="text" bind:value={block.caption} /></div>
						</div>
					{:else}
						<p class="muted">There are no places yet. <a href="/desk/places">Add one</a> first.</p>
					{/if}
				{/if}
			</li>
		{/each}
	</ol>

	{#if !blocks.length}<p class="muted start">Add the first block. Most stories open with a few sentences of text, then an item.</p>{/if}

	<div class="adder" role="group" aria-label="Add a block">
		<span class="label">Add</span>
		{#each Object.entries(KIND_LABEL) as [kind, label] (kind)}
			<button type="button" class="chip" onclick={() => add(kind as Kind)}>+ {label}</button>
		{/each}
	</div>

	<div class={['savebar', { dirty }]}>
		<span class="muted small">{dirty ? 'Unsaved changes' : 'All changes saved'}</span>
		<button class="btn">Save the story</button>
	</div>
</form>

<section class="ledger step">
	<div class="margin label">Next step</div>
	<div class="body">
		{#if data.quoteNotes.length}
			<h2>What visitors will not see</h2>
			<ul class="plain">
				{#each data.quoteNotes as quote, at (at)}<li>{quote.name}<br /><span class="muted">{quote.note}</span></li>{/each}
			</ul>
		{/if}
		{#if story.status === 'draft'}
			<form method="POST" action="?/submit" {@attach enhance()}>
				<h2>Before this is published</h2>
				<p class="muted">{data.secondReview ? 'A second steward will read it before it goes live.' : 'This will publish it.'}</p>
				{#each CHECKLIST as question (question.key)}
					<label class="check"><input type="checkbox" name={question.key} /> <span><strong>{question.title}.</strong> {question.text}</span></label>
				{/each}
				<p><button class="btn" disabled={dirty}>{data.secondReview ? 'Send for review' : 'Publish'}</button>{#if dirty}<span class="muted small"> Save your changes first.</span>{/if}</p>
			</form>
		{:else if story.status === 'review'}
			{#if data.secondReview && data.isSubmitter}
				<h2>Waiting for a second steward</h2>
				<p class="muted">Someone other than the person who sent this needs to approve it.</p>
			{:else}
				<h2>Approve this story?</h2>
				<p class="muted">Read it through on the preview, as a visitor would.</p>
				<div class="row">
					<Approve revision={story.revision} disabled={dirty} />
					<form method="POST" action="?/unpublish" {@attach enhance()}><button class="btn quiet">Send back to draft</button></form>
				</div>
			{/if}
		{:else}
			<h2>This story is published</h2>
			<form method="POST" action="?/unpublish" {@attach enhance()} class="stack">
				<p class="muted">Taking it down is immediate, and one steward can do it.</p>
				<button class="btn danger">Take it down</button>
			</form>
		{/if}
		{#if story.status !== 'published'}
			<details class="delete">
				<summary>Delete this story</summary>
				<form method="POST" action="?/remove" {@attach enhance(({ cancel }) => { if (!confirm('Delete this story for good? Its items stay in the archive.')) cancel(); })}>
					<p class="muted">The items in it stay in the archive.</p>
					<button class="btn danger">Delete the story</button>
				</form>
			</details>
		{/if}
	</div>
</section>

<section class="ledger" id="your-website">
	<div class="margin label">Other websites</div>
	<div class="body">
		<EmbedPanel path={publicUrl} collection={{ id: story.collection_id, slug: data.collectionSlug }} published={story.status === 'published' && story.access === 'public'} />
	</div>
</section>

{#if data.events.length}
	<section class="ledger">
		<div class="margin label">History</div>
		<div class="body">
			<ul class="plain history">
				{#each data.events as event (event.seq)}<li><span class="label">{formatMoment(event.at)}</span> {event.actor_name} · {event.action.replace('story.', '')}</li>{/each}
			</ul>
		</div>
	</section>
{/if}

<style>
	.top {
		align-items: center;
		margin-bottom: 0.5rem;
	}
	.top .number a {
		color: inherit;
	}
	.editor {
		max-width: 46rem;
	}
	.meta {
		padding-bottom: 1.5rem;
		margin-bottom: 1.5rem;
		border-bottom: 1px solid var(--rule);
	}
	.headline {
		width: 100%;
		margin: 0 0 1rem;
		padding: 0.1rem 0;
		border: 0;
		border-bottom: 1px solid transparent;
		background: none;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: clamp(2rem, 4.5vw, 2.9rem);
		line-height: 1.1;
		color: var(--ink);
		min-height: 0;
	}
	.headline:focus {
		outline: none;
		border-bottom-color: var(--accent-text);
		box-shadow: none;
	}
	.pair {
		display: grid;
		align-items: start;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: 0 1rem;
	}
	.trio {
		display: grid;
		grid-template-columns: 2fr 1.2fr 0.8fr;
		gap: 0 1rem;
	}
	.who {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem 1.25rem;
		margin: 0.5rem 0;
		padding: 0;
		border: 0;
	}
	.who legend {
		width: 100%;
		margin-bottom: 0.25rem;
	}
	.who select {
		width: auto;
	}
	.blocks {
		display: grid;
		gap: 0.85rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.block {
		padding: 0.75rem 1rem 1rem;
		background: var(--raised);
		border: 1px solid var(--rule);
		border-left: 3px solid var(--rule-2);
		border-radius: var(--r);
		transition: border-color 0.2s;
	}
	.block:focus-within {
		border-color: var(--rule-2);
		border-left-color: var(--accent-text);
	}
	.block .field {
		margin-bottom: 0.5rem;
	}
	.block-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 0.4rem;
	}
	.controls {
		display: flex;
		gap: 0.15rem;
		opacity: 0.45;
		transition: opacity 0.2s;
	}
	.block:hover .controls,
	.block:focus-within .controls {
		opacity: 1;
	}
	.icon {
		width: 1.9rem;
		height: 1.9rem;
		padding: 0;
		border: 1px solid transparent;
		border-radius: var(--r);
		background: none;
		color: var(--ink-2);
		font-size: 1rem;
		cursor: pointer;
	}
	.icon:hover:not(:disabled) {
		border-color: var(--rule);
		color: var(--ink);
	}
	.icon:disabled {
		opacity: 0.3;
		cursor: default;
	}
	.h-input {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.5rem;
	}
	.prose-input,
	.quote-input {
		width: 100%;
		font-family: var(--read);
		font-size: 1.1rem;
		line-height: 1.6;
		resize: vertical;
		overflow: hidden;
	}
	.quote-input {
		font-style: italic;
		font-size: 1.25rem;
		margin-bottom: 0.6rem;
	}
	.found {
		margin: 0;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.05rem;
	}
	.found.missing {
		color: var(--warn);
		font-family: var(--sans);
		font-size: 0.92rem;
	}
	.start {
		margin: 0 0 1rem;
	}
	.adder {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
		margin: 1.25rem 0;
		padding: 0.75rem 0;
		border-top: 1px dashed var(--rule-2);
		border-bottom: 1px dashed var(--rule-2);
	}
	.adder .label {
		margin-right: 0.5rem;
	}
	.chip {
		padding: 0.35rem 0.8rem;
		border: 1px solid var(--rule);
		border-radius: 999px;
		background: var(--raised);
		color: var(--ink);
		font: inherit;
		font-size: 0.92rem;
		cursor: pointer;
	}
	.chip:hover {
		border-color: var(--accent-text);
		color: var(--accent-text);
	}
	.savebar {
		position: sticky;
		bottom: 0;
		z-index: 2;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 1rem;
		margin: 0 0 2rem;
		padding: 0.75rem 0;
		background: linear-gradient(to bottom, transparent, var(--ground) 30%);
	}
	.savebar.dirty .muted {
		color: var(--accent-text);
	}
	.step h2 {
		font-size: 1.5rem;
		margin-bottom: 0.3rem;
	}
	.delete {
		margin-top: 1.5rem;
	}
	.history li {
		padding: 0.2rem 0;
		font-size: 0.92rem;
	}
	@media (max-width: 40rem) {
		.trio {
			grid-template-columns: 1fr;
		}
	}
</style>
