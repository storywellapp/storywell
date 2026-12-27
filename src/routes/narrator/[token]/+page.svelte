<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import Guest from '#lib/components/Guest.svelte';
	import InterviewPlayer from '#lib/components/InterviewPlayer.svelte';
	import { NARRATOR_LISTEN, NARRATOR_MACHINE, NARRATOR_SEARCH } from '#lib/shared/choices.ts';
	import { spokenDate } from '#lib/shared/dates.ts';
	import { formatTime, type Line } from '#lib/shared/transcript.ts';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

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
	<title>{t('Your interview')} · {data.site.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if data.withdrawn || form?.done === 'withdrawn'}
	<Guest title={t('Your interview has been withdrawn')} label={data.collection} icon="check" tone={2}>
		<p class="lede"><T of="It is no longer part of the archive, and nobody outside the stewards can see that it existed. The stewards will see that you withdrew it." both /></p>
		<p class="muted">{t('Thank you for your time, {first}.', { first })}</p>
	</Guest>
{:else}
	<Guest title={t('Your interview, {first}', { first })} label={data.collection} icon="voice" tone={2} wide>
		{#snippet words()}
			<p>{data.recorded_on && data.interviewer ? t('Recorded on {date} with {interviewer}.', { date: spokenDate(data.recorded_on, t.lang), interviewer: data.interviewer }) : data.recorded_on ? t('Recorded on {date}.', { date: spokenDate(data.recorded_on, t.lang) }) : data.interviewer ? t('Recorded with {interviewer}.', { interviewer: data.interviewer }) : ''}</p>
			<p><T of="Listen to it, read it through, and decide how it may be shared. Nothing is shared until you say so." both /></p>
			<p class="keep"><T of="Keep the address of this page. It is how you change your mind later. Anyone who has it can make these choices, so do not share it." both /></p>
		{/snippet}

		{#if form?.done === 'approved'}
			<p class="notice good big" role="status"><T of="Thank you. Your choices are saved. The stewards cannot share it more widely than you allowed. You can come back to this page and change them at any time." both /></p>
		{:else if form?.done === 'changes'}
			<p class="notice good big" role="status"><T of="Thank you. The stewards have your message. Nothing will be shared until you approve it." both /></p>
		{:else if data.status === 'approved'}
			<p class="notice big"><T of="You approved this interview. You can change your choices below at any time." both /></p>
		{/if}
		{#if form?.done === 'machine'}
			<p class="notice good big" role="status">
				{#if data.machine}<T of="Your answer is saved. A person will still correct every line." both />{:else}<T of="Your answer is saved. Software will not be used to write down your interview." both /> {form.removed ? t('The unchecked draft it had made has been deleted.') : ''}{/if}
			</p>
		{/if}
		{#if form?.problem}<p class="notice big" role="alert">{t(form.problem)}</p>{/if}

		{#if media}
			<section class="listen">
				<InterviewPlayer recording={{ src: media.src, mime: '', video: media.video, captions: null, transcript: lines }} title={t('Your interview')} />
			</section>
		{/if}

		{#if data.unchecked}
			<p class="notice big"><T of="The words shown here were written down by software, and nobody has checked them yet. Expect mistakes. Only you and the stewards can read them until a steward has corrected them." both /></p>
		{/if}

		{#if data.asksMachine}
			<form method="POST" action="?/machine" {@attach enhance(() => ({ update }) => update({ reset: false }))} class="choose software">
				<h2><T of="Writing down what you said" both /></h2>
				<fieldset>
					<legend><T of={NARRATOR_MACHINE.question} both /></legend>
					<p class="muted">
						<T of="The sound would go to Cloudflare, the company whose computers hold this archive, and come back as text. Cloudflare says it does not keep the sound or train AI with it. A person then corrects every line. Anything you mark as private is not sent." both />
					</p>
					<label class="option"><input type="radio" name="machine" value="yes" checked={data.machine === true} /> <span><T of={NARRATOR_MACHINE.yes} both>{#snippet strong(words)}<strong>{words}</strong>{/snippet}</T></span></label>
					<label class="option"><input type="radio" name="machine" value="no" checked={data.machine === false} /> <span><T of={NARRATOR_MACHINE.no} both>{#snippet strong(words)}<strong>{words}</strong>{/snippet}</T></span></label>
				</fieldset>
				<p class="muted"><T of="If you do not answer, that counts as no. This is separate from your choices below." both /></p>
				<button class="btn quiet"><T of="Save this answer" both /></button>
			</form>
		{/if}

		<form method="POST" action="?/approve" {@attach enhance(() => ({ update }) => update({ reset: false }))} class="choose">
			<h2><T of="How it may be shared" both /></h2>

			<fieldset>
				<legend><T of="Who may listen to it?" both /></legend>
				<label class={['option', { on: listen === 'public' }]}>
					<input type="radio" name="listen" value="public" bind:group={listen} />
					<span><T of={NARRATOR_LISTEN.public} both>{#snippet strong(words)}<strong>{words}</strong>{/snippet}</T></span>
				</label>
				<label class={['option', { on: listen === 'stewards' }]}>
					<input type="radio" name="listen" value="stewards" bind:group={listen} />
					<span><T of={NARRATOR_LISTEN.stewards} both>{#snippet strong(words)}<strong>{words}</strong>{/snippet}</T></span>
				</label>
			</fieldset>

			<fieldset>
				<legend><T of="Should it stay closed for a while?" both /></legend>
				<label class="check"><input type="checkbox" bind:checked={seal} /> <span><T of="Keep it closed until a year I choose" both /></span></label>
				{#if seal}
					<div class="field year">
						<label for="year"><T of="Closed until" both /></label>
						<input id="year" name="sealed_until" type="number" inputmode="numeric" min={new Date().getFullYear() + 1} max={new Date().getFullYear() + 100} placeholder="2045" bind:value={sealYear} />
						<span class="hint"><T of="People can see that it exists, but nobody can listen or read it until then." both /></span>
					</div>
				{/if}
			</fieldset>

			<fieldset>
				<legend><T of="Searching" both /></legend>
				<label class="check"><input type="checkbox" name="search" checked={data.terms.search !== false} /> <span><T of={NARRATOR_SEARCH} both /></span></label>
			</fieldset>

			{#if lines.length}
				<details class="lines" open={privateCount > 0}>
					<summary>{privateCount ? t('Keep some parts private ({n} chosen)', { n: privateCount }) : t('Keep some parts private')}</summary>
					<p class="muted"><T of="Tick anything you said that should stay with the stewards. It will be left out of the transcript, and silenced in what others hear." both /></p>
					<ol>
						{#each data.cues.filter((cue) => cue.file_id === media?.id) as cue (cue.id)}
							<li>
								<label>
									<input type="checkbox" name="private" value={cue.id} checked={cue.restricted === 1} />
									<span class="t number">{formatTime(cue.start_ms)}</span>
									<span>{#if cue.speaker}<strong>{cue.speaker}:</strong>{' '}{/if}{#if cue.body}<span lang={t.own(cue.body)}>{cue.body}</span>{:else}{t('Private, and not written down.')}{/if}</span>
								</label>
							</li>
						{/each}
					</ol>
				</details>
			{/if}

			<div class="field contact">
				<label for="contact"><T of="How can the stewards reach you?" both /> <span class="muted">{t('(optional)')}</span></label>
				<input id="contact" name="contact" type="text" autocomplete="email" />
				<span class="hint"><T of="Only the stewards see this, and it is deleted after 30 days." both /></span>
			</div>

			<p><button class="btn bright big-btn">{data.status === 'approved' ? t('Save my choices') : t('I approve')}</button></p>
		</form>

		<details class="other">
			<summary><T of="Something needs changing" both /></summary>
			<form method="POST" action="?/changes" {@attach enhance()} class="stack">
				<div class="field"><label for="note"><T of="What should change?" both /></label><textarea id="note" name="note" rows="4" placeholder={t('At 12:40 I said 1951, but it was 1952.')}></textarea></div>
				<div class="field"><label for="contact2"><T of="How can the stewards reach you?" both /> <span class="muted">{t('(optional)')}</span></label><input id="contact2" name="contact" type="text" /></div>
				<button class="btn quiet"><T of="Send to the stewards" both /></button>
			</form>
		</details>

		<details class="other">
			<summary><T of="Withdraw my interview" both /></summary>
			<form method="POST" action="?/withdraw" {@attach enhance()} class="stack">
				<p>{#if data.published}<T of="It will be removed from the archive at once, and taken down from the public site. You do not need to give a reason." both />{:else}<T of="It will be removed from the archive at once. You do not need to give a reason." both />{/if}</p>
				<label class="check"><input type="checkbox" name="sure" /> <span><T of="Yes, withdraw it" both /></span></label>
				<button class="btn danger"><T of="Withdraw my interview" both /></button>
			</form>
		</details>

	</Guest>
{/if}

<style>
	.big {
		margin-bottom: 1.5rem;
		font-size: 1.05rem;
	}
	.keep {
		margin-top: 1.5rem;
		font-size: 0.98rem;
	}
	.listen {
		margin-bottom: 3rem;
	}
	.choose {
		margin-bottom: 1.5rem;
		padding: clamp(1.25rem, 4vw, 2.5rem);
		background: var(--wash);
		border-radius: var(--r-3);
	}
	.choose h2 {
		margin: 0 0 1.5rem;
		font-size: calc(clamp(1.6rem, 2.6vw, 2.1rem) * var(--title-size));
	}
	fieldset {
		margin: 0 0 1.75rem;
		padding: 0;
		border: 0;
	}
	legend {
		margin-bottom: 0.6rem;
		padding: 0;
		font-weight: 600;
	}
	.option > span {
		display: block;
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
		padding: 0 1rem;
		list-style: none;
		background: var(--raised);
		border-radius: var(--r-2);
	}
	.lines li label {
		display: grid;
		grid-template-columns: auto 3.4rem 1fr;
		gap: 0.6rem;
		align-items: baseline;
		padding: 0.7rem 0;
		cursor: pointer;
	}
	.lines li + li {
		border-top: 1px solid var(--rule);
	}
	/* A line that stays private is struck through, as others will not hear it. */
	.lines li:has(input:checked) label > span:last-child {
		color: var(--ink-3);
		text-decoration: line-through;
	}
	.t {
		font-size: 0.85rem;
		color: var(--ink-3);
	}
	.contact {
		max-width: 28rem;
	}
	.big-btn {
		min-height: 3.6rem;
		padding-inline: 2.25rem;
		font-size: 1.1rem;
	}
	.other {
		padding: 1.1rem 0;
		border-bottom: 1px solid var(--rule);
	}
	.other summary {
		cursor: pointer;
		font-weight: 600;
	}
	.other form {
		margin-top: 1rem;
	}
</style>
