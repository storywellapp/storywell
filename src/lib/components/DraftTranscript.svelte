<script lang="ts">
	import { onDestroy } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { DraftProblem, runDraft, type DraftedCue } from '#lib/client/draft.ts';
	import { CENTS_PER_MINUTE } from '#lib/shared/draft.ts';
	import { formatTime } from '#lib/shared/transcript.ts';

	interface Props {
		fileId: string;
		url: string;
		narrator: string;
		state: 'off' | 'not_asked' | 'refused' | 'withdrawn' | 'missing' | 'steward_only' | 'ready';
		steward: boolean;
		/** Set while an unchecked draft exists. */
		drafted_ms: number | null;
		duration_ms: number | null;
		empty: boolean;
		onlines: (lines: DraftedCue[]) => void;
	}

	let { fileId, url, narrator, state: ready, steward, drafted_ms, duration_ms, empty, onlines }: Props = $props();

	let running = $state(false);
	let opening = $state(false);
	let waiting = $state(false);
	let at = $state<number | null>(null);
	let length = $state<number | null>(null);
	let problem = $state('');
	let done = $state(false);
	let note = $state('');
	let stop: AbortController | null = null;

	const total = $derived(length ?? duration_ms);
	const reached = $derived(at ?? drafted_ms ?? 0);
	const partial = $derived(!running && drafted_ms !== null && total !== null && reached < total - 500);
	const cents = $derived(total ? Math.max(1, Math.round((total / 60000) * CENTS_PER_MINUTE)) : null);

	async function run(again = false) {
		if (again && !confirm('Delete this draft and write a new one? Corrections you have made to it are lost. Lines marked private stay private.')) return;
		problem = '';
		done = false;
		running = true;
		opening = true;
		stop = new AbortController();
		try {
			done = await runDraft({
				fileId,
				url,
				again,
				signal: stop.signal,
				report: (now) => {
					opening = false;
					waiting = now.waiting === true;
					at = now.at_ms;
					length = now.duration_ms;
					if (now.lines?.length) onlines(now.lines);
				}
			});
		} catch (error) {
			problem = error instanceof DraftProblem ? error.message : 'The recording could not be read. Try again, or try another browser.';
		}
		running = false;
		waiting = false;
		opening = false;
		await invalidateAll();
		at = null;
	}

	async function step(body: Record<string, unknown>) {
		problem = '';
		const response = await fetch(`/desk/api/transcripts/${fileId}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
		if (!response?.ok) {
			problem = ((await response?.json().catch(() => null)) as { message?: string } | null)?.message ?? 'That could not be saved. Please try again.';
			return;
		}
		await invalidateAll();
	}

	async function discard() {
		if (!confirm('Delete this draft? The recording is not affected.')) return;
		await step({ step: 'discard' });
	}

	onDestroy(() => stop?.abort());
</script>

<svelte:window
	onbeforeunload={(event) => {
		if (running) event.preventDefault();
	}}
/>

{#if running}
	<div class="run">
		<p aria-live="polite">
			{#if opening}Opening the recording.{:else if waiting}The connection was lost. Trying again.{:else}Writing a draft: {formatTime(reached)} of {formatTime(total ?? 0)}.{/if}
		</p>
		<div class="bar" role="progressbar" aria-label="Draft transcript" aria-valuemin="0" aria-valuemax="100" aria-valuenow={total ? Math.round((reached / total) * 100) : 0}>
			<span style:width="{total ? (reached / total) * 100 : 0}%"></span>
		</div>
		<p class="muted small">Keep this page open. If it closes, the draft waits where it stopped and you can carry on.</p>
		<button type="button" class="btn quiet" onclick={() => stop?.abort()}>Stop here</button>
	</div>
{:else if drafted_ms !== null}
	{#if done}<p class="notice good" role="status">The draft is ready to check.</p>{/if}
	{#if partial}
		<p>The draft stopped at {formatTime(reached)}{total ? ` of ${formatTime(total)}` : ''}.</p>
	{/if}
	{#if steward}
		<div class="row">
			{#if partial && ready === 'ready'}<button type="button" class="btn" onclick={() => run()}>Carry on with the draft</button>{/if}
			{#if ready === 'ready'}<button type="button" class="link-btn" onclick={() => run(true)}>Delete it and write a new draft</button>{/if}
			<button type="button" class="link-btn" onclick={discard}>Delete the draft</button>
		</div>
	{/if}
{:else if empty && steward && ready !== 'withdrawn'}
	{#if ready === 'ready'}
		<div class="offer">
			<p>
				Software can write a first draft for you to correct. The sound goes to Cloudflare, the company that already stores this archive, and comes back as text. Cloudflare says it does not keep the sound or train AI with it. Private
				stretches are never sent.
			</p>
			<p class="muted small">
				It gets names, places and older ways of speaking wrong, and it does not know who is talking. Nobody but stewards and {narrator} can read it until a steward has checked it.
				{#if total && cents}This recording is {formatTime(total)} long. Cloudflare lists that at about {cents} {cents === 1 ? 'cent' : 'cents'}, and gives around three and a half hours of sound free each day.{/if}
			</p>
			<button type="button" class="btn" onclick={() => run()}>Draft a transcript</button>
		</div>
	{:else if ready === 'not_asked'}
		<details class="offer">
			<summary>Have software write a first draft</summary>
			<p>{narrator} has not said yes to this, so it is off for this interview. Ask them:</p>
			<blockquote>May a computer program write down a first draft of what you said? The sound goes to Cloudflare, which says it does not keep it or train AI with it. A person then corrects every line.</blockquote>
			<p class="muted small">They can also answer on their own review page. If they say no there, only they can change it.</p>
			<div class="field"><label for="answer-{fileId}">How they told you</label><input id="answer-{fileId}" type="text" bind:value={note} placeholder="By phone on 3 March." /></div>
			<div class="row">
				<button type="button" class="btn quiet" onclick={() => step({ step: 'answer', yes: true, note })} disabled={!note.trim()}>They said yes</button>
				<button type="button" class="btn quiet" onclick={() => step({ step: 'answer', yes: false, note })}>They said no</button>
			</div>
		</details>
	{:else if ready === 'refused'}
		<p class="muted small">{narrator} said no to a draft written by software, so this one is written by hand.</p>
	{:else if ready === 'missing'}
		<p class="muted small">Drafts written by software are turned on, but this installation is not connected to speech recognition. Whoever runs it can add the “ai” line back to wrangler.jsonc. On your own computer it is not available.</p>
	{/if}
{/if}
{#if problem}<p class="notice" role="alert">{problem}</p>{/if}

<style>
	.offer {
		max-width: 42rem;
	}
	.offer blockquote {
		margin: 0.75rem 0;
		padding-left: 1rem;
		border-left: 2px solid var(--rule-2);
		font-family: var(--serif);
		font-size: 1.08rem;
	}
	details.offer {
		margin-top: 1rem;
	}
	summary {
		cursor: pointer;
	}
	.run {
		display: grid;
		gap: 0.5rem;
		max-width: 42rem;
		justify-items: start;
	}
	.run p {
		margin: 0;
	}
	.bar {
		width: 100%;
		height: 3px;
		background: var(--wash);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--accent-text);
		transition: width 0.3s;
	}
	.row {
		gap: 0.5rem 1.25rem;
		flex-wrap: wrap;
	}
	@media (prefers-reduced-motion: reduce) {
		.bar span {
			transition: none;
		}
	}
</style>
