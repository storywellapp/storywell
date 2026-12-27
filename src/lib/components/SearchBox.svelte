<script lang="ts">
	import { goto } from '$app/navigation';
	import type { Segment } from '#lib/server/search.ts';
	import { kindLabel } from '#lib/shared/vocab.ts';
	import Icon from './Icon.svelte';
	import ItemThumb from './ItemThumb.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	interface Found {
		items: { accession: string; title: string; kind: string; date_text: string; thumb: string | null; noted: number; page: number | null; scope: string; segments: Segment[] }[];
		names: { id: string; name: string; born: string; died: string }[];
		exhibits: { slug: string; title: string; collection: string }[];
		/** Whether the search page can also look for what is close in meaning. */
		meaning: boolean;
		/** Titles that are in the visitor's language because the archive translated them. */
		translated: string[];
	}
	let dialog = $state<HTMLDialogElement>();
	let input = $state<HTMLInputElement>();
	let query = $state('');
	let found = $state<Found | null>(null);
	let asked = $state('');
	let marked = $state(-1);
	let timer: ReturnType<typeof setTimeout>;
	let asking: AbortController | undefined;

	const links = $derived([
		...(found?.names ?? []).map((name) => `/n/${name.id}`),
		...(found?.exhibits ?? []).map((exhibit) => `/c/${exhibit.collection}/exhibits/${exhibit.slug}`),
		...(found?.items ?? []).map((item) => `/i/${item.accession}${item.page && item.page > 1 ? `?page=${item.page}` : ''}`)
	]);
	const own = (title: string) => (found?.translated.includes(title) ? undefined : t.own(title));
	const none = $derived(found !== null && links.length === 0);

	export function open() {
		dialog?.showModal();
		input?.select();
	}
	const close = () => dialog?.close();

	function typed() {
		clearTimeout(timer);
		marked = -1;
		if (query.trim().length < 2) {
			asking?.abort();
			found = null;
			return;
		}
		timer = setTimeout(ask, 160);
	}

	async function ask() {
		asking?.abort();
		asking = new AbortController();
		try {
			const answer = await fetch(`/search/quick?q=${encodeURIComponent(query)}`, { signal: asking.signal });
			if (!answer.ok) return;
			found = await answer.json();
			asked = query;
		} catch {
			// Another letter was typed, or there is no connection. Pressing Enter still searches.
		}
	}

	function keys(event: KeyboardEvent) {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			const by = event.key === 'ArrowDown' ? 1 : -1;
			marked = Math.max(-1, Math.min(links.length - 1, marked + by));
			document.getElementById(`found-${marked}`)?.scrollIntoView({ block: 'nearest' });
		} else if (event.key === 'Escape') {
			// A search field uses the first Escape to empty itself. Here one press closes the box.
			event.preventDefault();
			close();
		} else if (event.key === 'Enter' && marked >= 0) {
			event.preventDefault();
			close();
			goto(links[marked]);
		}
	}

	function shortcut(event: KeyboardEvent) {
		const target = event.target as HTMLElement;
		if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || dialog?.open) return;
		if (target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName)) return;
		event.preventDefault();
		open();
	}
</script>

<svelte:window onkeydown={shortcut} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dialog} aria-label={t('Search the archive')} onclick={(event) => event.target === dialog && close()}>
	<form action="/search" role="search" onsubmit={close}>
		<Icon name="search" size={24} />
		<input
			bind:this={input}
			bind:value={query}
			name="q"
			type="search"
			placeholder={t('A name, a place, a word')}
			aria-label={t('Search the archive')}
			autocomplete="off"
			role="combobox"
			aria-expanded={links.length > 0}
			aria-controls="found"
			aria-activedescendant={marked >= 0 ? `found-${marked}` : undefined}
			oninput={typed}
			onkeydown={keys}
		/>
		<button class="round" type="button" onclick={close} aria-label={t('Close search')}><Icon name="close" /></button>
	</form>
	<p class="visually-hidden" role="status">{found ? (none ? t('Nothing found yet') : t.n(links.length, '{n} found so far', '{n} found so far')) : ''}</p>
	{#if found}
		<div class="found" id="found" role="listbox" aria-label={t('Found so far')}>
			{#if none}
				<p class="muted none">{t('Nothing found for “{asked}” yet.', { asked })} {found.meaning ? t('The search page can also look for records about the same thing.') : t('Try a shorter word, or another spelling.')}</p>
				{#if found.meaning}<a class="all" href="/search?q={encodeURIComponent(query)}" onclick={close}>{t('Search for what is close in meaning')} <Icon name="arrow" /></a>{/if}
			{/if}
			{#each found.names as name, at (name.id)}
				<a href={links[at]} id="found-{at}" role="option" aria-selected={marked === at} tabindex="-1" onclick={close}>
					<span class="sign"><Icon name="person" /></span>
					<span><strong>{name.name}</strong><small>{(name.born && name.died ? t('{born} to {died}', { born: name.born, died: name.died }) : name.born || name.died) || t('Name')}</small></span>
				</a>
			{/each}
			{#each found.exhibits as exhibit, n (exhibit.collection + exhibit.slug)}
				{const at = $derived(found.names.length + n)}
				<a href={links[at]} id="found-{at}" role="option" aria-selected={marked === at} tabindex="-1" onclick={close}>
					<span class="sign"><Icon name="wall" /></span>
					<span><strong lang={own(exhibit.title)}>{exhibit.title}</strong><small>{t('Exhibit')}</small></span>
				</a>
			{/each}
			{#each found.items as item, n (item.accession)}
				{const at = $derived(found.names.length + found.exhibits.length + n)}
				<a href={links[at]} id="found-{at}" role="option" aria-selected={marked === at} tabindex="-1" onclick={close}>
					<span class="small"><ItemThumb thumb={item.thumb} title={item.title} kind={item.kind} noted={Boolean(item.noted)} shape={1} /></span>
					<span>
						<strong lang={own(item.title)}>{item.title}</strong>
						<small>
							{#if item.scope !== 'record'}{#each item.segments as segment, i (i)}{#if segment.hit}<mark lang={item.scope === 'translation' ? undefined : t.own(segment.text)}>{segment.text}</mark>{:else}{segment.text}{/if}{/each}
							{:else}{[t(kindLabel(item.kind)), item.date_text].filter(Boolean).join(' · ')}{/if}
						</small>
					</span>
				</a>
			{/each}
			{#if !none}<a class="all" href="/search?q={encodeURIComponent(query)}" onclick={close}>{t('See everything for “{query}”', { query })} <Icon name="arrow" /></a>{/if}
		</div>
	{/if}
</dialog>

<style>
	dialog {
		width: min(44rem, calc(100vw - 1.5rem));
		max-height: min(44rem, calc(100dvh - 2rem));
		margin: max(1rem, 9vh) auto auto;
		padding: 0;
		color: var(--ink);
		background: var(--raised);
		border: 0;
		border-radius: var(--r-3);
		box-shadow: var(--lift-2);
		overflow: hidden;
	}
	dialog[open] {
		display: flex;
		flex-direction: column;
		animation: drop 0.28s var(--ease) both;
	}
	@keyframes drop {
		from {
			opacity: 0;
			transform: translateY(-1rem) scale(0.985);
		}
	}
	dialog::backdrop {
		background: color-mix(in oklab, var(--ink) 45%, transparent);
		backdrop-filter: blur(6px);
		animation: appear 0.2s both;
	}
	form {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.75rem 0.9rem 0.75rem 1.4rem;
	}
	input {
		flex: 1;
		min-width: 0;
		min-height: 3.2rem;
		padding: 0;
		font-size: clamp(1.15rem, 3.6vw, 1.45rem);
		background: none;
		border: 0;
	}
	input:focus {
		outline: 0;
	}
	input::-webkit-search-cancel-button {
		display: none;
	}
	.found {
		overflow-y: auto;
		padding: 0.5rem;
		border-top: 1px solid var(--rule);
	}
	a {
		display: grid;
		grid-template-columns: 3.25rem minmax(0, 1fr);
		align-items: center;
		gap: 0.9rem;
		padding: 0.5rem 0.65rem;
		border-radius: var(--r);
		text-decoration: none;
	}
	a:hover,
	a[aria-selected='true'] {
		background: var(--wash);
	}
	strong {
		display: block;
		font-weight: 600;
		line-height: 1.3;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	small {
		display: block;
		font-size: 0.9rem;
		color: var(--ink-3);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	.sign {
		display: grid;
		place-items: center;
		width: 3.25rem;
		height: 3.25rem;
		background: var(--tile-1);
		border-radius: var(--r);
	}
	.small :global(.kind) {
		display: none;
	}
	.none {
		padding: 1rem 0.9rem;
		margin: 0;
	}
	.all {
		display: flex;
		justify-content: center;
		gap: 0.5rem;
		padding-block: 0.9rem;
		font-weight: 600;
		color: var(--accent-text);
	}
</style>
