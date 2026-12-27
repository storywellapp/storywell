<script lang="ts">
	import { enhance } from '#lib/client/forms.ts';
	import { NOTE_KINDS, noteWords, usualAudience, WIDTH, type NoteAudience, type NoteKind, type Widest } from '#lib/shared/gatherings.ts';

	interface Note {
		id: string;
		kind: NoteKind;
		body: string;
		topic: string;
		said_by: string;
		access: NoteAudience;
		who: string;
		due_on: string;
		settled_at: number | null;
		outcome: string;
	}

	/** One note from a gathering, new or being changed. */
	let {
		note = null,
		group,
		pageFor,
		widest = 'open',
		done
	}: {
		note?: Note | null;
		/** The name of the group, or null when the gathering has none yet. */
		group: string | null;
		/** Who can see the page itself, said beside the widest choice. */
		pageFor: string;
		/** The limit set by the person who sent it. */
		widest?: Widest;
		done?: () => void;
	} = $props();

	const uid = $props.id();
	// svelte-ignore state_referenced_locally
	let kind = $state<NoteKind>(note?.kind ?? 'learned');
	// svelte-ignore state_referenced_locally
	let access = $state<NoteAudience>(note?.access ?? 'open');
	/** A new note starts where notes of its kind usually belong. */
	let touched = $state(false);
	const usual = $derived<NoteAudience>(usualAudience(kind) === 'group' && !group ? 'stewards' : usualAudience(kind));
	const shown = $derived(note || touched ? access : usual);
	const words = $derived(noteWords(kind));
	const settles = $derived(kind === 'question' || kind === 'next');
	let field = $state<HTMLTextAreaElement>();
	let busy = $state(false);
</script>

<form
	method="POST"
	action="?/note"
	{@attach enhance(() => {
		busy = true;
		return async ({ result, update }) => {
			await update({ reset: result.type === 'success' && !note });
			busy = false;
			if (result.type !== 'success') return;
			if (note) done?.();
			else field?.focus();
		};
	})}
>
	{#if note}<input type="hidden" name="id" value={note.id} />{/if}
	<input type="hidden" name="kind" value={kind} />
	<div class="chips" role="group" aria-label="What kind of note">
		{#each NOTE_KINDS as one (one.key)}<button type="button" class="chip" aria-pressed={kind === one.key} onclick={() => (kind = one.key)}>{one.title}</button>{/each}
	</div>
	<div class="field">
		<label for="{uid}-body">{words.ask}</label>
		<textarea id="{uid}-body" name="body" rows="3" value={note?.body ?? ''} bind:this={field}></textarea>
		<span class="hint">{words.hint}</span>
	</div>
	<div class="pair">
		<div class="field"><label for="{uid}-topic">Topic <span class="muted">(optional)</span></label><input id="{uid}-topic" name="topic" type="text" list="topics" value={note?.topic ?? ''} placeholder="Repairs" /></div>
		<div class="field"><label for="{uid}-said">Who said it <span class="muted">(optional)</span></label><input id="{uid}-said" name="said_by" type="text" value={note?.said_by ?? ''} /><span class="hint">Shown with the note. Leave it empty unless they agreed to that.</span></div>
	</div>
	{#if kind === 'next'}
		<div class="pair">
			<div class="field"><label for="{uid}-who">Who does it</label><input id="{uid}-who" name="who" type="text" value={note?.who ?? ''} /><span class="hint">Seen by the group only.</span></div>
			<div class="field"><label for="{uid}-due">By when</label><input id="{uid}-due" name="due_on" type="text" value={note?.due_on ?? ''} placeholder="Before the March meeting" /><span class="hint">Seen by the group only.</span></div>
		</div>
	{/if}
	{#if note && settles}
		<div class="field"><label for="{uid}-outcome">{kind === 'question' ? 'The answer' : 'What came of it'}</label><textarea id="{uid}-outcome" name="outcome" rows="2" value={note.outcome}></textarea></div>
		<label class="check"><input type="checkbox" name="settled" checked={note.settled_at !== null} /> <span>{kind === 'question' ? 'This question is answered.' : 'This is done.'}</span></label>
	{/if}
	<div class="foot">
		<div class="field">
			<label for="{uid}-access">Who can see it</label>
			<select id="{uid}-access" name="access" value={shown} onchange={(event) => ((access = event.currentTarget.value as NoteAudience), (touched = true))}>
				{#if WIDTH[widest] >= WIDTH.open}<option value="open">{pageFor}</option>{/if}
				{#if group && WIDTH[widest] >= WIDTH.group}<option value="group">Only {group}</option>{/if}
				<option value="stewards">Only stewards</option>
			</select>
		</div>
		<div class="row">
			<button class="btn" disabled={busy}>{note ? 'Save the note' : 'Add the note'}</button>
			{#if note && done}<button type="button" class="btn quiet" onclick={done}>Cancel</button>{/if}
		</div>
	</div>
</form>

<style>
	form {
		max-width: 44rem;
	}
	.chips {
		margin-bottom: 1rem;
	}
	.pair {
		display: grid;
		align-items: start;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: 0 1rem;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 0.5rem 1rem;
	}
	.foot .field {
		flex: 1 1 16rem;
	}
	.foot .row {
		margin-bottom: 1.1rem;
	}
</style>
