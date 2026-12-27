<script lang="ts">
	/** Finds the form of a subject or a name that libraries share. Nothing is sent until the button is pressed. */
	interface Term {
		label: string;
		uri: string;
		also: string;
	}
	let {
		id,
		collectionId,
		kind,
		words = '',
		choose
	}: { id: string; collectionId: string; kind: 'subjects' | 'names'; words?: string; choose: (term: Term) => void } = $props();

	// svelte-ignore state_referenced_locally
	let typed = $state(words);
	let terms = $state.raw<Term[] | null>(null);
	let says = $state('');
	let working = $state(false);

	async function look() {
		if (typed.trim().length < 2) {
			says = 'Type a word or two to look up.';
			return;
		}
		working = true;
		says = '';
		terms = null;
		try {
			const answer = await fetch('/desk/api/terms', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ collectionId, kind, words: typed })
			});
			const body = (await answer.json()) as { terms?: Term[]; away?: boolean; message?: string };
			if (!answer.ok) says = body.message ?? 'That did not work. Try again in a minute.';
			else if (body.away) says = 'The Library of Congress is not answering just now. Your own words are fine, and you can look again later.';
			else {
				terms = body.terms ?? [];
				says = terms.length ? `${terms.length} found. Choose one, or keep your own words.` : 'Nothing found. Try fewer words, or keep your own.';
			}
		} catch {
			says = 'The connection dropped. Your own words are fine, and you can look again later.';
		}
		working = false;
	}

	function pick(term: Term) {
		choose(term);
		terms = null;
		says = `“${term.label}” is in the box. It is kept when you save.`;
	}
</script>

<details>
	<summary>Look up a standard term</summary>
	<div class="ask">
		<label class="visually-hidden" for={id}>Words to look up</label>
		<!-- Enter looks the words up. Without this it would save the form around it. -->
		<input {id} type="text" maxlength="120" bind:value={typed} placeholder={kind === 'names' ? 'Bearden, Romare' : 'textile workers'} onkeydown={(event) => { if (event.key === 'Enter') { event.preventDefault(); look(); } }} />
		<button type="button" class="btn quiet" onclick={look} disabled={working}>{working ? 'Looking' : 'Look it up'}</button>
	</div>
	<p class="hint">This sends the words you typed to the Library of Congress.</p>
	<p role="status" class={{ 'visually-hidden': !says }}>{says}</p>
	{#if terms?.length}
		<ul class="plain">
			{#each terms as term (term.uri)}
				<li><button type="button" class="link-btn" onclick={() => pick(term)}>{term.label}</button>{#if term.also}<span class="muted"> also {term.also}</span>{/if}</li>
			{/each}
		</ul>
	{/if}
</details>

<style>
	details {
		margin: -0.5rem 0 1rem;
		font-size: 0.93rem;
	}
	summary {
		display: inline-flex;
		align-items: center;
		min-height: 2.75rem;
		cursor: pointer;
		color: var(--ink-2);
		text-decoration: underline;
		text-decoration-color: var(--rule-2);
		text-underline-offset: 0.18em;
	}
	.ask {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.ask input {
		flex: 1 1 14rem;
		width: auto;
	}
	p {
		margin: 0.4rem 0;
	}
	.hint {
		color: var(--ink-3);
		font-size: 0.875rem;
	}
	li button {
		min-height: 2.5rem;
		text-align: left;
	}
</style>
