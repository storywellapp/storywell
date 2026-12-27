<script lang="ts">
	import { tick } from 'svelte';
	import type { DraftEntry } from '#lib/exhibit/draft.ts';
	import type { PickItem, PickPlace } from '#lib/exhibit/parts.ts';
	import { kindLabel } from '#lib/shared/vocab.ts';

	/** The items or places in a block, in order, each with its own caption. */
	let {
		entries = $bindable(),
		items,
		places,
		say
	}: { entries: DraftEntry[]; items: Map<string, PickItem>; places: Map<string, PickPlace>; say: (words: string) => void } = $props();

	let list: HTMLElement;

	async function move(index: number, by: number) {
		const [entry] = entries.splice(index, 1);
		entries.splice(index + by, 0, entry);
		say(`Moved to ${index + by + 1} of ${entries.length}.`);
		await tick();
		const row = list.querySelector(`[data-key="${entry.key}"]`);
		const same = row?.querySelector<HTMLButtonElement>(by < 0 ? '.up' : '.down');
		(same?.disabled ? row?.querySelector<HTMLButtonElement>(by < 0 ? '.down' : '.up') : same)?.focus();
	}
</script>

<ol class="plain" bind:this={list}>
	{#each entries as entry, index (entry.key)}
		{const item = $derived(items.get(entry.accession))}
		{const place = $derived(places.get(entry.place_id))}
		{const name = $derived(item?.title ?? place?.name ?? entry.accession)}
		<li data-key={entry.key}>
			{#if entry.accession}
				<span class="art">
					{#if item?.thumb}<img src="/file/{item.thumb}/desk?size=web" alt="" loading="lazy" />{:else}<span class="label">{kindLabel(item?.kind ?? '')}</span>{/if}
				</span>
			{/if}
			<div class="words">
				<p class="name">{name}</p>
				{#if entry.accession}<p class="label">{entry.accession}{item?.date_text ? ` · ${item.date_text}` : ''}</p>{/if}
				{#if item?.note || place?.note}<p class="note">{item?.note || place?.note}</p>{/if}
				<label class="visually-hidden" for="caption-{entry.key}">Caption for {name}</label>
				<input id="caption-{entry.key}" type="text" bind:value={entry.caption} placeholder="Caption, if it needs one" maxlength="1000" />
				<div class="moves">
					{#if entries.length > 1}
						<button type="button" class="link-btn up" disabled={index === 0} onclick={() => move(index, -1)} aria-label="Move {name} earlier">Earlier</button>
						<button type="button" class="link-btn down" disabled={index === entries.length - 1} onclick={() => move(index, 1)} aria-label="Move {name} later">Later</button>
					{/if}
					<button type="button" class="link-btn" onclick={() => entries.splice(index, 1)} aria-label="Take out {name}">Take out</button>
				</div>
			</div>
		</li>
	{/each}
</ol>

<style>
	li {
		display: flex;
		gap: 1rem;
		padding: 0.75rem 0;
		border-top: 1px solid var(--rule);
	}
	li:first-child {
		border-top: 0;
		padding-top: 0.25rem;
	}
	.art {
		flex: none;
		display: grid;
		place-items: center;
		width: 6.5rem;
		height: 6.5rem;
		background: var(--wash);
	}
	.art img {
		width: 100%;
		height: 100%;
		object-fit: contain;
	}
	.words {
		flex: 1;
		min-width: 0;
	}
	p {
		margin: 0;
	}
	.name {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.12rem;
		line-height: 1.25;
	}
	.note {
		margin-top: 0.2rem;
		font-size: 0.9rem;
		color: var(--warn);
	}
	input {
		margin-top: 0.45rem;
	}
	.moves {
		display: flex;
		gap: 1.25rem;
	}
	.moves button {
		min-height: 2.75rem;
		font-size: 0.9rem;
		color: var(--ink-2);
	}
	.moves button:disabled {
		opacity: 0.4;
		text-decoration: none;
		cursor: default;
	}
	.moves button:last-child {
		margin-left: auto;
	}
	@media (max-width: 40rem) {
		.art {
			width: 4.5rem;
			height: 4.5rem;
		}
	}
</style>
