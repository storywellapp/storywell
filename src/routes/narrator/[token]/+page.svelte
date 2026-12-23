<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '$app/forms';
	import InterviewPlayer from '#lib/components/InterviewPlayer.svelte';
	import { formatTime, type Line } from '#lib/shared/transcript.ts';

	let { data, form }: PageProps = $props();

	const first = $derived(data.narrator.split(/\s+/)[0]);
	const media = $derived(data.media[0]);
	const lines = $derived(
		data.cues
			.filter((cue) => cue.file_id === media?.id)
			.map((cue) => ({ kind: 'line', start_ms: cue.start_ms, end_ms: cue.end_ms, speaker: cue.speaker, body: cue.body }) as Line)
	);
	// svelte-ignore state_referenced_locally
	let listen = $state<'public' | 'stewards'>(data.terms.listen ?? 'public');
	// svelte-ignore state_referenced_locally
	let sealYear = $state(data.terms.sealed_until ? String(new Date(data.terms.sealed_until).getUTCFullYear()) : '');
	// svelte-ignore state_referenced_locally
	let seal = $state(Boolean(data.terms.sealed_until));
	const privateCount = $derived(data.cues.filter((cue) => cue.restricted).length);
	const decided = $derived(form?.done ?? (data.status === 'approved' ? 'approved' : null));
</script>

<svelte:head>
	<title>Your interview · {data.site.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page narrator">
	{#if data.withdrawn || form?.done === 'withdrawn'}
		<p class="label">{data.collection}</p>
		<h1>Your interview has been withdrawn</h1>
		<p class="lede">It is no longer part of the archive, and nobody outside the stewards can see that it existed. The stewards will see that you withdrew it.</p>
		<p class="muted">Thank you for your time, {first}.</p>
	{:else}
		<p class="label">{data.collection} · Your interview</p>
		<h1>Your interview, {first}</h1>
		<p class="lede">
			Recorded{data.recorded_on ? ` on ${data.recorded_on}` : ''}{data.interviewer ? ` with ${data.interviewer}` : ''}. Listen to it, read it through, and decide how it may be shared. Nothing is shared until you say so.
		</p>

		{#if form?.done === 'approved'}
			<p class="notice good big" role="status">Thank you. Your choices are saved. The stewards cannot share it more widely than you allowed. You can come back to this page and change them at any time.</p>
		{:else if form?.done === 'changes'}
			<p class="notice good big" role="status">Thank you. The stewards have your message. Nothing will be shared until you approve it.</p>
		{:else if data.status === 'approved'}
			<p class="notice big">You approved this interview. You can change your choices below at any time.</p>
		{/if}
		{#if form?.done === 'machine'}
			<p class="notice good big" role="status">
				{#if data.machine}Your answer is saved. A person will still correct every line.{:else}Your answer is saved. Software will not be used to write down your interview.{form.removed ? ' The unchecked draft it had made has been deleted.' : ''}{/if}
			</p>
		{/if}
		{#if form?.problem}<p class="notice big" role="alert">{form.problem}</p>{/if}

		{#if media}
			<section class="listen">
				<InterviewPlayer recording={{ src: media.src, mime: '', video: media.video, captions: null, transcript: lines }} title="your interview" />
			</section>
		{/if}

		{#if data.unchecked}
			<p class="notice big">The words shown here were written down by software, and nobody has checked them yet. Expect mistakes. Only you and the stewards can read them until a steward has corrected them.</p>
		{/if}

		{#if data.asksMachine}
			<form method="POST" action="?/machine" use:enhance={() => ({ update }) => update({ reset: false })} class="choose software">
				<h2>Writing down what you said</h2>
				<fieldset>
					<legend>May a computer program write down a first draft of what you said?</legend>
					<p class="muted">
						The sound would go to Cloudflare, the company whose computers hold this archive, and come back as text. Cloudflare says it does not keep the sound or train AI with it. A person then corrects every line. Anything you mark as
						private is not sent.
					</p>
					<label class="option"><input type="radio" name="machine" value="yes" checked={data.machine === true} /> <span><strong>Yes</strong>, that is all right with me.</span></label>
					<label class="option"><input type="radio" name="machine" value="no" checked={data.machine === false} /> <span><strong>No.</strong> A person writes it down from the start. If there is a draft that nobody has checked, it is deleted.</span></label>
				</fieldset>
				<p class="muted">If you do not answer, that counts as no. This is separate from your choices below.</p>
				<button class="btn quiet">Save this answer</button>
			</form>
		{/if}

		<form method="POST" action="?/approve" use:enhance={() => ({ update }) => update({ reset: false })} class="choose">
			<h2>How it may be shared</h2>

			<fieldset>
				<legend>Who may listen to it?</legend>
				<label class="option" class:on={listen === 'public'}>
					<input type="radio" name="listen" value="public" bind:group={listen} />
					<span><strong>Anyone</strong>, once the stewards publish it.</span>
				</label>
				<label class="option" class:on={listen === 'stewards'}>
					<input type="radio" name="listen" value="stewards" bind:group={listen} />
					<span><strong>Only the stewards</strong> who look after the collection.</span>
				</label>
			</fieldset>

			<fieldset>
				<legend>Should it stay closed for a while?</legend>
				<label class="check"><input type="checkbox" bind:checked={seal} /> <span>Keep it closed until a year I choose</span></label>
				{#if seal}
					<div class="field year">
						<label for="year">Closed until</label>
						<input id="year" name="sealed_until" type="number" inputmode="numeric" min={new Date().getFullYear() + 1} max={new Date().getFullYear() + 100} placeholder="2045" bind:value={sealYear} />
						<span class="hint">People can see that it exists, but nobody can listen or read it until then.</span>
					</div>
				{/if}
			</fieldset>

			<fieldset>
				<legend>Searching</legend>
				<label class="check"><input type="checkbox" name="search" checked={data.terms.search !== false} /> <span>Let people find it by searching for words I said</span></label>
			</fieldset>

			{#if lines.length}
				<details class="lines" open={privateCount > 0}>
					<summary>Keep some parts private{privateCount ? ` (${privateCount} chosen)` : ''}</summary>
					<p class="muted">Tick anything you said that should stay with the stewards. It will be left out of the transcript, and silenced in what others hear.</p>
					<ol>
						{#each data.cues.filter((cue) => cue.file_id === media?.id) as cue (cue.id)}
							<li>
								<label>
									<input type="checkbox" name="private" value={cue.id} checked={cue.restricted === 1} />
									<span class="t number">{formatTime(cue.start_ms)}</span>
									<span>{#if cue.speaker}<strong>{cue.speaker}:</strong> {/if}{cue.body || 'Private, and not written down.'}</span>
								</label>
							</li>
						{/each}
					</ol>
				</details>
			{/if}

			<div class="field contact">
				<label for="contact">How can the stewards reach you? <span class="muted">(optional)</span></label>
				<input id="contact" name="contact" type="text" autocomplete="email" />
				<span class="hint">Only the stewards see this, and it is deleted after 30 days.</span>
			</div>

			<p><button class="btn big-btn">{data.status === 'approved' ? 'Save my choices' : 'I approve'}</button></p>
		</form>

		<details class="other">
			<summary>Something needs changing</summary>
			<form method="POST" action="?/changes" use:enhance class="stack">
				<div class="field"><label for="note">What should change?</label><textarea id="note" name="note" rows="4" placeholder="At 12:40 I said 1951, but it was 1952."></textarea></div>
				<div class="field"><label for="contact2">How can the stewards reach you? <span class="muted">(optional)</span></label><input id="contact2" name="contact" type="text" /></div>
				<button class="btn quiet">Send to the stewards</button>
			</form>
		</details>

		<details class="other">
			<summary>Withdraw my interview</summary>
			<form method="POST" action="?/withdraw" use:enhance class="stack">
				<p>It will be removed from the archive at once{data.published ? ', and taken down from the public site' : ''}. You do not need to give a reason.</p>
				<label class="check"><input type="checkbox" name="sure" /> <span>Yes, withdraw it</span></label>
				<button class="btn danger">Withdraw my interview</button>
			</form>
		</details>

		<p class="muted keep">Keep this link. It is how you change your mind later. Anyone who has it can make these choices, so do not share it.</p>
	{/if}
</div>

<style>
	.narrator {
		max-width: 48rem;
		padding-block: 3rem 5rem;
		font-size: 1.08rem;
	}
	h1 {
		margin-block: 0.4rem 1rem;
		font-size: clamp(2.3rem, 6vw, 3.4rem);
	}
	.lede {
		margin-bottom: 2rem;
	}
	.big {
		font-size: 1.05rem;
		margin-bottom: 2rem;
	}
	.listen {
		margin-bottom: 3rem;
	}
	.choose {
		padding: clamp(1.25rem, 4vw, 2.25rem);
		background: var(--raised);
		border: 1px solid var(--rule);
		border-radius: var(--r-2);
	}
	.software {
		margin-bottom: 1.5rem;
	}
	.option:has(input:checked) {
		border-color: var(--accent-text);
	}
	.choose h2 {
		margin: 0 0 1.5rem;
		font-size: 1.75rem;
	}
	fieldset {
		margin: 0 0 1.75rem;
		padding: 0;
		border: 0;
	}
	legend {
		margin-bottom: 0.6rem;
		font-weight: 600;
	}
	.option {
		display: flex;
		gap: 0.75rem;
		align-items: baseline;
		margin-bottom: 0.5rem;
		padding: 0.9rem 1rem;
		border: 1px solid var(--rule);
		border-radius: var(--r);
		cursor: pointer;
	}
	.option.on {
		border-color: var(--accent-text);
		box-shadow: inset 0 0 0 1px var(--accent-text);
	}
	.year {
		max-width: 14rem;
		margin-top: 0.75rem;
	}
	.lines {
		margin: 0 0 1.75rem;
	}
	.lines summary {
		font-weight: 600;
		cursor: pointer;
	}
	.lines ol {
		max-height: 26rem;
		overflow-y: auto;
		margin: 0.75rem 0 0;
		padding: 0;
		list-style: none;
		border-top: 1px solid var(--rule);
	}
	.lines li label {
		display: grid;
		grid-template-columns: auto 3.4rem 1fr;
		gap: 0.6rem;
		align-items: baseline;
		padding: 0.55rem 0;
		border-bottom: 1px solid var(--rule);
		cursor: pointer;
	}
	.t {
		font-size: 0.8rem;
		color: var(--ink-3);
	}
	.contact {
		max-width: 28rem;
	}
	.big-btn {
		min-height: 3.2rem;
		padding-inline: 1.75rem;
		font-size: 1.05rem;
	}
	.other {
		margin-top: 1.5rem;
		padding: 1rem 0;
		border-bottom: 1px solid var(--rule);
	}
	.other summary {
		cursor: pointer;
		font-weight: 500;
	}
	.other form {
		margin-top: 1rem;
	}
	.keep {
		margin-top: 2.5rem;
		font-size: 0.95rem;
	}
</style>
