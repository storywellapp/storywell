<script lang="ts">
	import { onMount } from 'svelte';
	import { ask, NoHelp } from '#lib/client/helpers.ts';
	import { privateWords } from '#lib/shared/decisions.ts';

	interface Marked {
		where: string;
		body: string;
		kinds: string[];
	}
	let {
		itemId,
		help,
		auto
	}: {
		itemId: string;
		help: { engine: string; name: string; asks: boolean; refused: string | null; left: number };
		/** Whether to look as soon as the page opens. */
		auto: boolean;
	} = $props();

	let busy = $state(false);
	let question = $state(false);
	let problem = $state('');
	let done = $state(0);
	let total = $state(0);
	/** Null until a look has begun. */
	let marked = $state.raw<Marked[] | null>(null);
	let stop = false;

	async function look() {
		question = false;
		busy = true;
		stop = false;
		problem = '';
		done = total = 0;
		marked = [];
		let version = '';
		try {
			do {
				const next = await ask<{ marked: Marked[]; done: number; total: number; version: string }>(`/desk/api/helpers/private/${itemId}`, 'POST', { sure: help.name, from: done, version });
				marked = [...marked, ...next.marked];
				({ done, total, version } = next);
			} while (done < total && !stop);
		} catch (error) {
			problem = (error as Error).message;
			// The marks belong to words that are no longer there.
			if (error instanceof NoHelp && error.status === 409) done = 0;
			if (done === 0) marked = null;
		}
		busy = false;
	}
	const start = () => (help.asks ? (question = true) : look());
	onMount(() => {
		if (auto && !help.refused && help.left > 0) start();
		return () => (stop = true);
	});
</script>

<div class="private" id="private-details">
	<h3>Private details</h3>
	{#if help.refused}
		<p class="muted">{help.refused}</p>
	{:else}
		{#if marked === null}
			<p class="muted">
				Software can mark sentences that may give away something private about a living person, such as a phone number or an illness. It misses things, so read everything yourself too.
				{help.engine === 'own' ? 'The words stay on your own computer.' : `The words go to ${help.name}, and nothing else does.`}
			</p>
		{:else if marked.length}
			<p><strong>{marked.length === 1 ? 'One sentence' : `${marked.length} sentences`} to look at again.</strong> You decide what to do. Nothing has been changed.</p>
			<ul class="rows">
				{#each marked as one}
					<li>
						<p class="label">{one.where}</p>
						<p class="quote"><mark>{one.body}</mark></p>
						<p class="muted">This may give {privateWords(one.kinds)}.</p>
					</li>
				{/each}
			</ul>
		{/if}
		{#if marked && !busy}
			{#if done < total}<p class="notice">Only the first {done} of {total} sentences were looked at.</p>{/if}
			<p>{marked.length ? 'The check misses things, so please read the rest yourself.' : 'No private details were marked. The check misses things, so please read it yourself.'}</p>
		{/if}
		{#if question}
			<div class="notice" role="alert">
				<p><strong>This item is not open to everyone.</strong> May its words go to {help.name}?</p>
				<div class="row"><button type="button" class="btn" onclick={look}>Yes, send them to {help.name}</button><button type="button" class="btn quiet" onclick={() => (question = false)}>Not now</button></div>
			</div>
		{:else if busy}
			<p role="status">{total ? `Looking. ${done} of ${total} sentences so far.` : 'Looking through the words.'}</p>
			<button type="button" class="btn quiet" onclick={() => (stop = true)}>Stop</button>
		{:else}
			<button type="button" class="btn quiet" disabled={help.left === 0} onclick={start}>{marked ? 'Look again' : 'Look for private details'}</button>
			{#if help.left === 0}<p class="muted">This month’s pages are used up.</p>{/if}
		{/if}
		{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
	{/if}
</div>

<style>
	.private {
		margin-block: 1rem 1.5rem;
		max-width: 44rem;
	}
	h3 {
		margin: 0 0 0.4rem;
	}
	li {
		padding-block: 0.8rem;
	}
	li p {
		margin: 0;
	}
	.quote {
		margin-block: 0.3rem;
		overflow-wrap: anywhere;
	}
	mark {
		background: none;
		color: inherit;
		text-decoration: underline;
		text-decoration-color: var(--accent);
		text-decoration-thickness: 2px;
		text-underline-offset: 0.2em;
	}
	.notice {
		margin-block: 0.75rem;
	}
</style>
