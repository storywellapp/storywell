<script lang="ts">
	import { untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';

	interface Suggested {
		id: string;
		kind: string;
		words: string;
		iso: string;
		quote: string;
		page: number | null;
	}
	let {
		itemId,
		help,
		list,
		names,
		date,
		place,
		goesBack
	}: {
		itemId: string;
		help: { engine: string; name: string; asks: boolean; refused: string | null; left: number };
		list: Suggested[];
		/** The Names part is switched on. */
		names: boolean;
		date: string;
		place: string;
		/** A change sends the item back for review. */
		goesBack: boolean;
	} = $props();

	let busy = $state('');
	let question = $state(false);
	let problem = $state('');
	let said = $state('');
	let mine = $state<Record<string, string>>({});
	const address = untrack(() => `/desk/api/helpers/suggest/${itemId}`);
	const KINDS: Record<string, string> = { person: 'A name', place: 'A place', organization: 'An organization', date: 'A date', subject: 'A subject' };

	const ways = (one: Suggested): [as: string, label: string][] => [
		...(one.kind === 'person' && names ? [['person', 'Add to names'] as [string, string]] : []),
		...(one.kind === 'date' ? [['date', date ? `Use instead of ${date}` : 'Use as the date'] as [string, string]] : []),
		...(one.kind === 'place' ? [['place', place ? `Use instead of ${place}` : 'Use as the place'] as [string, string]] : []),
		...(one.kind === 'date' ? [] : [['subject', 'Add to subjects'] as [string, string]])
	];

	async function run(what: string, work: (ask: typeof import('#lib/client/helpers.ts').ask) => Promise<string>) {
		question = false;
		busy = what;
		problem = said = '';
		try {
			const { ask } = await import('#lib/client/helpers.ts');
			said = await work(ask);
			await invalidateAll();
		} catch (error) {
			problem = (error as Error).message;
		}
		busy = '';
	}
	const look = () =>
		run('look', async (ask) => {
			const { found, whole } = await ask<{ found: number; whole: boolean }>(address, 'POST', { sure: help.name });
			return `${found ? '' : 'The software found nothing new. '}${whole ? '' : 'This item is long, so only the first part of its text was looked through.'}`;
		});
	const settle = (one: Suggested, as: string) =>
		run(one.id, async (ask) => {
			const { movedToReview } = await ask<{ movedToReview: boolean }>(address, 'POST', { id: one.id, as, words: mine[one.id] ?? one.words });
			return movedToReview ? 'Saved. This item has gone back for review, and it is hidden until a second steward approves it.' : as === 'ignore' ? '' : 'Saved.';
		});
</script>

{#if list.length}
	<p>Software found these in the item’s text. Nobody has checked them, and none is in the record. Change the words if they are not right, and use the ones you want.</p>
	{#if goesBack}<p class="muted">Using a date, a place or a subject sends this item back for review.</p>{/if}
	<ul class="rows">
		{#each list as one (one.id)}
			<li>
				<label class="label" for="s-{one.id}">{KINDS[one.kind]}{one.iso && one.iso !== one.words ? `, ${one.iso}` : ''}</label>
				<input id="s-{one.id}" type="text" value={mine[one.id] ?? one.words} oninput={(event) => (mine[one.id] = event.currentTarget.value)} maxlength="200" />
				<p class="muted quote">{one.page ? `Page ${one.page}: ` : ''}“{one.quote}”</p>
				<div class="row">
					{#each ways(one) as [as, label] (as)}<button type="button" class="btn quiet" disabled={busy !== ''} onclick={() => settle(one, as)}>{label}</button>{/each}
					<button type="button" class="link-btn" disabled={busy !== ''} onclick={() => settle(one, 'ignore')} aria-label="Ignore {one.words}">Ignore</button>
				</div>
			</li>
		{/each}
	</ul>
{:else if question}
	<div class="notice" role="alert">
		<p><strong>This item is not open to everyone.</strong> May its text go to {help.name}?</p>
		<div class="row"><button type="button" class="btn" onclick={look}>Yes, send it to {help.name}</button><button type="button" class="btn quiet" onclick={() => (question = false)}>Not now</button></div>
	</div>
{:else if help.refused}
	<p class="muted">{help.refused}</p>
{:else}
	<p class="muted">Software can look through the words of this item for names, dates, places and subjects. You decide about each one. The text goes to {help.name}, and nothing else does.</p>
	<button type="button" class="btn quiet" disabled={busy !== '' || help.left === 0} onclick={() => (help.asks ? (question = true) : look())}>{busy ? 'Looking through the text' : 'Look for names and dates'}</button>
	{#if help.left === 0}<p class="muted">This month’s pages are used up.</p>{/if}
{/if}
{#if said}<p class="notice good" role="status">{said}</p>{/if}
{#if problem}<p class="notice" role="alert">{problem}</p>{/if}

<style>
	li {
		padding-block: 0.9rem;
	}
	input {
		max-width: 30rem;
	}
	.label {
		display: block;
		margin-bottom: 0.3rem;
	}
	.quote {
		margin: 0.4rem 0;
		overflow-wrap: anywhere;
	}
	.notice {
		margin-top: 0.75rem;
	}
</style>
