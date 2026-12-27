<script lang="ts" module>
	import type { PickItem } from '#lib/exhibit/parts.ts';

	export interface Ask {
		/** What is being chosen, as a heading. */
		title: string;
		/** How many may be chosen. One closes the picker at once. */
		most: number;
		only?: '' | 'pictures' | 'recordings';
		/** Numbers that are already there. */
		have?: string[];
	}
</script>

<script lang="ts">
	import { tick } from 'svelte';
	import { kindLabel } from '#lib/shared/vocab.ts';

	/** `address` answers searches, one page at a time. */
	let { address }: { address: string } = $props();

	let dialog: HTMLDialogElement;
	let ask = $state<Ask | null>(null);
	let answer: ((items: PickItem[]) => void) | null = null;
	let q = $state('');
	let only = $state<'' | 'pictures' | 'recordings'>('');
	let items = $state<PickItem[]>([]);
	let more = $state(false);
	let standing = $state<'looking' | 'ready' | 'failed'>('ready');
	let chosen = $state<PickItem[]>([]);
	let pageNumber = 0;
	let waiting: ReturnType<typeof setTimeout> | undefined;
	let request: AbortController | undefined;

	const many = $derived((ask?.most ?? 1) > 1);
	const full = $derived(many && chosen.length >= (ask?.most ?? 1));
	const place = (item: PickItem) => chosen.findIndex((one) => one.accession === item.accession);

	/** Opens the picker and gives back what was chosen, or nothing. */
	export async function choose(options: Ask): Promise<PickItem[]> {
		ask = options;
		q = '';
		only = options.only ?? '';
		chosen = [];
		items = [];
		dialog.showModal();
		look();
		await tick();
		dialog.querySelector<HTMLInputElement>('input[type=search]')?.focus();
		return new Promise((resolve) => (answer = resolve));
	}

	function finish(result: PickItem[]) {
		answer?.(result);
		answer = null;
		dialog.close();
	}

	async function look(next = false) {
		request?.abort();
		const mine = (request = new AbortController());
		pageNumber = next ? pageNumber + 1 : 0;
		standing = 'looking';
		try {
			const response = await fetch(`${address}?${new URLSearchParams({ q, only, page: String(pageNumber) })}`, { signal: mine.signal });
			if (!response.ok) throw new Error();
			const found: { items: PickItem[]; more: boolean } = await response.json();
			items = next ? [...items, ...found.items] : found.items;
			more = found.more;
			standing = 'ready';
		} catch {
			if (!mine.signal.aborted) standing = 'failed';
		}
	}

	function typed() {
		clearTimeout(waiting);
		waiting = setTimeout(look, 180);
	}

	function press(item: PickItem) {
		if (!many) return finish([item]);
		const at = place(item);
		if (at >= 0) chosen.splice(at, 1);
		else if (!full) chosen.push(item);
	}
</script>

<dialog bind:this={dialog} aria-labelledby="picker-title" onclose={() => finish([])}>
	<header>
		<div class="top">
			<h2 id="picker-title">{ask?.title}</h2>
			<button type="button" class="btn quiet" onclick={() => finish([])}>Cancel</button>
		</div>
		<div class="search">
			<div>
				<label class="visually-hidden" for="picker-q">Search the collection</label>
				<input id="picker-q" type="search" bind:value={q} oninput={typed} placeholder="A title, a name, a year or a number" autocomplete="off" />
			</div>
			{#if !ask?.only}
				<div>
					<label class="visually-hidden" for="picker-only">Show</label>
					<select id="picker-only" bind:value={only} onchange={() => look()}>
						<option value="">Everything</option>
						<option value="pictures">Items with pictures</option>
						<option value="recordings">Recordings</option>
					</select>
				</div>
			{/if}
		</div>
	</header>

	<div class="found" aria-busy={standing === 'looking'}>
		{#if items.length}
			<ul class="plain">
				{#each items as item (item.accession)}
					{const at = $derived(place(item))}
					{const here = $derived(ask?.have?.includes(item.accession) ?? false)}
					<li>
						<button type="button" class={{ on: at >= 0 }} aria-pressed={many ? at >= 0 : undefined} disabled={here || (full && at < 0)} onclick={() => press(item)}>
							<span class="art">
								{#if item.thumb}<img src="/file/{item.thumb}/pick?size=web" alt="" loading="lazy" decoding="async" />
								{:else}<span class="label">{kindLabel(item.kind)}</span>{/if}
								{#if at >= 0}<span class="order">{at + 1}</span>{/if}
							</span>
							<span class="name">{item.title}</span>
							<span class="label">{item.accession}{item.date_text ? ` · ${item.date_text}` : ''}</span>
							{#if here}<span class="note">Already here</span>
							{:else if item.note}<span class="note warn">{item.note}</span>{/if}
						</button>
					</li>
				{/each}
			</ul>
			{#if more}<p class="more"><button type="button" class="btn quiet" onclick={() => look(true)} disabled={standing === 'looking'}>Show more</button></p>{/if}
		{:else if standing === 'ready'}
			<p class="muted">{q ? 'Nothing matches those words. Try fewer of them, or a different spelling.' : only === 'recordings' ? 'There are no recordings in this collection yet.' : only === 'pictures' ? 'Nothing in this collection has a picture yet.' : 'There is nothing in this collection yet.'}</p>
		{/if}
		{#if standing === 'failed'}<p class="notice" role="alert">The collection could not be searched just now. Check your connection and try again.</p>{/if}
	</div>

	{#if many}
		<footer>
			<p class="muted" role="status">{chosen.length ? `${chosen.length} chosen, in the order you chose them.` : 'Choose as many as you like.'}{full ? ' That is as many as will fit.' : ''}</p>
			<button type="button" class="btn" disabled={!chosen.length} onclick={() => finish($state.snapshot(chosen))}>
				{chosen.length > 1 ? `Add these ${chosen.length}` : 'Add this one'}
			</button>
		</footer>
	{/if}
</dialog>

<style>
	dialog {
		flex-direction: column;
		width: min(72rem, calc(100vw - 2rem));
		height: min(52rem, calc(100dvh - 2rem));
		max-width: none;
		max-height: none;
		padding: 0;
		color: var(--ink);
		background: var(--ground);
		border: 1px solid var(--rule-2);
	}
	dialog[open] {
		display: flex;
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 45%);
	}
	header {
		padding: 1.1rem 1.25rem 0.9rem;
		border-bottom: 1px solid var(--rule);
	}
	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		margin-bottom: 0.75rem;
	}
	h2 {
		font-size: 1.5rem;
	}
	.search {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.75rem;
	}
	.found {
		flex: 1;
		overflow-y: auto;
		padding: 1.25rem;
		overscroll-behavior: contain;
	}
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(10.5rem, 1fr));
		gap: 1.5rem 1.1rem;
	}
	li button {
		display: grid;
		align-content: start;
		gap: 0.2rem;
		width: 100%;
		height: 100%;
		padding: 0.4rem;
		font: inherit;
		text-align: left;
		color: inherit;
		background: none;
		border: 1px solid transparent;
		cursor: pointer;
	}
	li button:hover:not(:disabled) {
		border-color: var(--rule-2);
	}
	li button.on {
		border-color: var(--accent-text);
		box-shadow: inset 0 0 0 1px var(--accent-text);
	}
	li button:disabled {
		cursor: default;
		opacity: 0.5;
	}
	.art {
		position: relative;
		display: grid;
		place-items: center;
		aspect-ratio: 1;
		margin-bottom: 0.35rem;
		overflow: hidden;
		background: var(--wash);
	}
	.art img {
		width: 100%;
		height: 100%;
		object-fit: contain;
	}
	.order {
		position: absolute;
		top: 0;
		left: 0;
		min-width: 1.75rem;
		padding: 0.15rem 0.4rem;
		text-align: center;
		font: 500 0.85rem/1.4 var(--mono);
		color: var(--on-accent);
		background: var(--accent);
	}
	.name {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.02rem;
		line-height: 1.2;
	}
	.note {
		font-size: 0.82rem;
		line-height: 1.35;
		color: var(--ink-2);
	}
	.warn {
		color: var(--warn);
	}
	.more {
		margin: 1.5rem 0 0;
	}
	footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.8rem 1.25rem;
		border-top: 1px solid var(--rule);
	}
	footer p {
		margin: 0;
	}
	@media (max-width: 40rem) {
		dialog {
			width: 100vw;
			height: 100dvh;
			border: 0;
			margin: 0;
		}
		ul {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 1rem 0.5rem;
		}
		.search {
			grid-template-columns: 1fr;
			gap: 0.5rem;
		}
	}
</style>
