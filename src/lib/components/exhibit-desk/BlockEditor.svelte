<script lang="ts">
	import { grow } from '#lib/client/grow.ts';
	import { blockMissing, newEntry, type DraftBlock } from '#lib/exhibit/draft.ts';
	import { MOST_ENTRIES, PART, readSeconds, type PickItem, type PickPlace } from '#lib/exhibit/parts.ts';
	import { formatTime } from '#lib/shared/transcript.ts';
	import Entries from './Entries.svelte';
	import type { Ask } from './ItemPicker.svelte';
	import LayoutChoice from './LayoutChoice.svelte';
	import { fromAction } from 'svelte/attachments';

	let {
		block = $bindable(),
		items,
		places,
		choose,
		say
	}: {
		block: DraftBlock;
		items: Map<string, PickItem>;
		places: Map<string, PickPlace>;
		choose: (ask: Ask) => Promise<PickItem[]>;
		say: (words: string) => void;
	} = $props();

	const kind = $derived(block.kind);
	const most = $derived(MOST_ENTRIES[kind]);
	const room = $derived(most - block.entries.length);
	const missing = $derived(blockMissing(block));
	const source = $derived(items.get(block.entries[0]?.accession ?? ''));
	const start = $derived(readSeconds(block.start));
	const end = $derived(readSeconds(block.end));
	const timeProblem = $derived(
		start === undefined || end === undefined
			? 'Write times as minutes and seconds, such as 1:23.'
			: kind === 'recording' && end !== null && end <= (start ?? 0)
				? 'The end has to come after the start.'
				: ''
	);
	// svelte-ignore state_referenced_locally
	let wordsOpen = $state(Boolean(block.title || block.body));
	let player = $state<HTMLMediaElement>();

	const ASK: Partial<Record<DraftBlock['kind'], string>> = {
		item: 'Choose an item',
		gallery: 'Choose pictures for this gallery',
		timeline: 'Choose items for this timeline',
		compare: 'Choose two items to compare',
		recording: 'Choose a recording',
		quote: 'Which item do these words come from?'
	};

	export async function pick() {
		const swap = most === 1;
		const picked = await choose({
			title: ASK[kind] ?? 'Choose an item',
			most: swap ? 1 : room,
			only: kind === 'recording' ? 'recordings' : kind === 'gallery' || kind === 'compare' ? 'pictures' : '',
			have: block.entries.map((entry) => entry.accession)
		});
		if (!picked.length) return;
		if (swap) block.entries = [newEntry({ accession: picked[0].accession, caption: block.entries[0]?.caption })];
		else block.entries.push(...picked.map((item) => newEntry({ accession: item.accession })));
	}

	function addPlace(event: Event & { currentTarget: HTMLSelectElement }) {
		const id = event.currentTarget.value;
		event.currentTarget.value = '';
		if (id) block.entries.push(newEntry({ place_id: id }));
	}
	const unused = $derived([...places.values()].filter((place) => !block.entries.some((entry) => entry.place_id === place.id)));

	const here = () => formatTime((player?.currentTime ?? 0) * 1000);
</script>

{#snippet words(titleLabel: string, bodyLabel: string)}
	<div class="field">
		<label for="title-{block.key}">{titleLabel} <span class="muted">(optional)</span></label>
		<input id="title-{block.key}" type="text" bind:value={block.title} maxlength="200" />
	</div>
	<div class="field">
		<label for="body-{block.key}">{bodyLabel}</label>
		<textarea id="body-{block.key}" class="prose-input" rows="3" {@attach fromAction(grow)} bind:value={block.body}></textarea>
		<span class="hint">A blank line starts a new paragraph. *Italic*, **bold** and [links](https://example.org) work here.</span>
	</div>
{/snippet}

{#if missing}<p class="missing">{missing}</p>{/if}

{#if kind === 'text'}
	{@render words('Heading', 'Text')}
{:else if kind === 'quote'}
	<div class="field">
		<label for="body-{block.key}">The words</label>
		<textarea id="body-{block.key}" class="prose-input quoted" rows="2" {@attach fromAction(grow)} bind:value={block.body}></textarea>
		<span class="hint">Leave out the quotation marks. They are added for you.</span>
	</div>
	<div class="field">
		<label for="who-{block.key}">Who said or wrote them</label>
		<input id="who-{block.key}" type="text" bind:value={block.attribution} maxlength="300" placeholder="Lena Sayles, 2026" />
	</div>
	{#if block.entries.length}
		<p class="from">
			From <strong>{source?.title ?? block.entries[0].accession}</strong>
			<button type="button" class="link-btn" onclick={pick}>Choose another</button>
			<button type="button" class="link-btn" onclick={() => (block.entries = [])}>No source</button>
		</p>
		{#if source && source.shows !== 'all'}<p class="missing">{source.note} People who cannot open the item will not see this quote.</p>{/if}
		{#if source?.media}
			<div class="field time">
				<label for="start-{block.key}">Where it is said in the recording <span class="muted">(optional)</span></label>
				<input id="start-{block.key}" type="text" bind:value={block.start} placeholder="1:23" aria-invalid={Boolean(timeProblem)} />
			</div>
		{/if}
	{:else}
		<button type="button" class="btn quiet" onclick={pick}>Say which item it comes from</button>
	{/if}
{:else}
	{#if block.entries.length}<Entries bind:entries={block.entries} {items} {places} {say} />{/if}

	{#if kind === 'map'}
		{#if places.size}
			<div class="field place">
				<label for="place-{block.key}">Add a place</label>
				<select id="place-{block.key}" onchange={addPlace} disabled={!unused.length || room < 1}>
					<option value="">{unused.length ? 'Choose a place' : 'Every place is on this map'}</option>
					{#each unused as place (place.id)}<option value={place.id}>{place.name}{place.shows === 'nothing' ? ' (not public)' : ''}</option>{/each}
				</select>
			</div>
		{:else}
			<p class="muted">This collection has no places yet. <a href="/desk/places">Add one under Places</a>, then come back.</p>
		{/if}
	{:else if most === 1}
		<button type="button" class="btn quiet" onclick={pick}>{block.entries.length ? 'Choose a different one' : ASK[kind]}</button>
	{:else if room > 0}
		<button type="button" class="btn quiet" onclick={pick}>{block.entries.length ? 'Add more' : ASK[kind]}</button>
	{/if}

	{#if kind === 'recording' && source?.media}
		<div class="part">
			{#if source.media.type === 'video'}
				<!-- svelte-ignore a11y_media_has_caption -->
				<video bind:this={player} controls preload="metadata" src="/file/{source.media.id}/listen?copy=1"></video>
			{:else}
				<audio bind:this={player} controls preload="metadata" src="/file/{source.media.id}/listen?copy=1"></audio>
			{/if}
			<div class="times">
				<div class="field">
					<label for="start-{block.key}">Begin at</label>
					<div class="with-btn">
						<input id="start-{block.key}" type="text" bind:value={block.start} placeholder="0:00" aria-invalid={Boolean(timeProblem)} />
						<button type="button" class="btn quiet" onclick={() => (block.start = here())}>Use this moment</button>
					</div>
				</div>
				<div class="field">
					<label for="end-{block.key}">Finish at</label>
					<div class="with-btn">
						<input id="end-{block.key}" type="text" bind:value={block.end} placeholder="The end" aria-invalid={Boolean(timeProblem)} />
						<button type="button" class="btn quiet" onclick={() => (block.end = here())}>Use this moment</button>
					</div>
				</div>
			</div>
			<p class="hint">Play the recording and press “Use this moment” where the part begins and where it finishes. Leave both empty for all of it.</p>
		</div>
	{/if}

	{#if wordsOpen || block.layout.startsWith('beside')}
		<div class="beside">{@render words('Heading', block.layout.startsWith('beside') ? 'Words beside the picture' : 'Words to go with it')}</div>
	{:else}
		<p class="open-words"><button type="button" class="link-btn" onclick={() => (wordsOpen = true)}>Add a heading or some words to go with it</button></p>
	{/if}
{/if}
{#if timeProblem}<p class="missing" role="alert">{timeProblem}</p>{/if}

<LayoutChoice {kind} bind:value={block.layout} name="layout-{block.key}" />

<style>
	.field {
		margin-bottom: 0.9rem;
	}
	.prose-input {
		min-height: 0;
		font-family: var(--read);
		font-size: 1.12rem;
		line-height: 1.55;
		resize: none;
		overflow: hidden;
	}
	.quoted {
		font-size: 1.3rem;
		line-height: 1.4;
	}
	.missing {
		margin: 0 0 0.75rem;
		font-size: 0.92rem;
		color: var(--warn);
	}
	.from {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.9rem;
	}
	.from strong {
		font-weight: 500;
	}
	.from button,
	.open-words button {
		min-height: 2.75rem;
		font-size: 0.92rem;
	}
	.open-words {
		margin: 0.4rem 0 0;
	}
	.time {
		max-width: 22rem;
	}
	.place {
		max-width: 26rem;
		margin: 0.5rem 0;
	}
	.part {
		margin-top: 1rem;
		padding-top: 1rem;
		border-top: 1px solid var(--rule);
	}
	audio {
		width: 100%;
		max-width: 34rem;
	}
	video {
		max-height: 16rem;
	}
	.times {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
		gap: 0 1.25rem;
		margin-top: 0.9rem;
	}
	.with-btn {
		display: grid;
		grid-template-columns: minmax(5rem, 1fr) auto;
		gap: 0.5rem;
	}
	.hint {
		font-size: 0.875rem;
		color: var(--ink-3);
	}
	.beside {
		margin-top: 1rem;
	}
	input[aria-invalid='true'] {
		border-color: var(--warn);
	}
</style>
