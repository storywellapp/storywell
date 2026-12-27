<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import { beforeNavigate, invalidateAll } from '$app/navigation';
	import { worthAnotherLook } from '#lib/shared/translation.ts';

	let { data, form }: PageProps = $props();
	const { target } = $derived(data);
	const name = $derived(data.languages.find((one) => one.code === data.lang)?.name ?? data.lang);
	/** What has been typed and not saved, by its original. */
	let mine = $state<Record<string, string>>({});
	const now = (part: { original: string; words: string }) => mine[part.original] ?? part.words;
	const changed = $derived(data.parts.some((part) => now(part) !== part.words));
	const missing = $derived(data.parts.filter((part) => !now(part).trim()).length);
	const unread = $derived(data.parts.filter((part) => part.unread && now(part) === part.words).length);
	const begun = $derived(data.parts.some((part) => now(part).trim()));

	let busy = $state(false);
	let question = $state(false);
	let problem = $state('');
	let said = $state('');

	async function draft() {
		question = false;
		busy = true;
		problem = said = '';
		let drafted = 0;
		try {
			const { ask } = await import('#lib/client/helpers.ts');
			for (let left = 1; left > 0; ) {
				const did = await ask<{ drafted: number; left: number }>(`/desk/api/helpers/translate/${target.kind}/${target.id}`, 'POST', { in: data.lang, sure: data.offer.name });
				drafted += did.drafted;
				left = did.drafted ? did.left : 0;
				await invalidateAll();
				said = left ? `${drafted} done, ${left} to go.` : `${drafted} ${drafted === 1 ? 'part is' : 'parts are'} drafted. Read each one beside the original.`;
			}
		} catch (error) {
			problem = (error as Error).message;
		}
		busy = false;
	}

	const keep = () => ({ update, result }: { update: (options: { reset: boolean }) => Promise<void>; result: { type: string } }) =>
		update({ reset: false }).then(() => {
			if (result.type === 'success') mine = {};
		});
	beforeNavigate((navigation) => {
		if (changed && navigation.type !== 'form' && !confirm('You have changes that are not saved. Leave them?')) navigation.cancel();
	});
	const STATUS: Record<string, string> = { none: 'Not begun', draft: 'Draft. Visitors still read the original', review: 'Waiting for a second steward', published: 'Published' };
</script>

<svelte:head><title>{target.title}, in {name} · Desk</title></svelte:head>

<p><a href="/desk/translations?in={data.lang}">Other languages</a></p>
<div class="page-head"><h1>{target.title}</h1></div>
<p class="row meta"><a href={target.href}>See the page</a> <a href={target.desk}>Change the original</a></p>

{#if data.languages.length > 1}
	<nav class="chips" aria-label="Language">
		{#each data.languages as one (one.code)}<a href="?in={one.code}" aria-current={one.code === data.lang ? 'true' : undefined}>{one.name}</a>{/each}
	</nav>
{/if}

{#if form && 'problem' in form && form.problem}<p class="notice" role="alert">{form.problem}</p>
{:else if form && 'movedToReview' in form && form.movedToReview}<p class="notice good" role="status">Saved. Visitors read the original until a second steward has approved the change.</p>
{:else if form && 'saved' in form}<p class="notice good" role="status">Saved.</p>
{:else if form && 'sent' in form}<p class="notice good" role="status">{data.status === 'published' ? 'Published.' : 'Sent. A second steward can approve it now.'}</p>
{:else if form && 'approved' in form}<p class="notice good" role="status">Approved and published.</p>
{:else if form && 'down' in form}<p class="notice good" role="status">It is a draft again. Visitors read the original.</p>
{:else if form && 'removed' in form}<p class="notice good" role="status">The translation is deleted.</p>{/if}

<section class="ledger first">
	<div class="margin label">Where it stands</div>
	<div class="body">
		<p><strong>{STATUS[data.status]}.</strong> {#if data.parts.length}{data.parts.length - missing} of {data.parts.length} parts are translated. Where there is no translation, visitors read the {target.from}.{/if}</p>
		{#if unread}<p>Software wrote {unread === data.parts.length ? 'all of them' : unread === 1 ? 'one of them' : `${unread} of them`}, and nobody has read {unread === 1 ? 'it' : 'them'} yet.</p>{/if}
		{#if target.status !== 'published'}<p class="muted">The original is not public yet, so the translation will not be seen until it is.</p>{/if}

		{#if data.offer.engine && data.steward}
			{#if data.offer.refused}<p class="muted">{data.offer.refused}</p>
			{:else if missing}
				{#if question}
					<div class="notice">
						<p>This is not open to everyone yet. May its words go to {data.offer.name} to be translated?</p>
						<div class="row"><button type="button" class="btn" onclick={draft}>Yes, send them to {data.offer.name}</button> <button type="button" class="btn quiet" onclick={() => (question = false)}>No</button></div>
					</div>
				{:else}
					<p class="row"><button type="button" class="btn quiet" disabled={busy || changed} onclick={() => (data.offer.asks ? (question = true) : draft())}>{busy ? 'Drafting…' : `Draft ${missing === data.parts.length ? 'it' : 'the rest'} with software`}</button></p>
					<p class="muted">{changed ? 'Save first. ' : ''}The words go to {data.offer.name}. What comes back is a draft for somebody who reads {name} to check.</p>
				{/if}
			{/if}
		{:else if data.steward && missing}
			<p class="muted">Software can write a first draft for somebody to check. Turn it on in <a href="/desk/settings/helpers">Help from software</a>.</p>
		{/if}
		<p role="status" class="said">{said}</p>
		{#if problem}<p class="notice" role="alert">{problem}</p>{/if}

		{#if data.steward && data.status !== 'none'}
			<div class="row">
				{#if data.status === 'review' && !data.isSubmitter}
					<!-- An ordinary form, so if the words changed the page comes back with the new ones. -->
					<form method="POST" action="?/approve&in={data.lang}"><input type="hidden" name="lang" value={data.lang} /><input type="hidden" name="seen" value={data.revision} /><button class="btn">Approve and publish</button></form>
				{/if}
				{#if data.status !== 'draft'}<form method="POST" action="?/takeDown&in={data.lang}" {@attach enhance(keep)}><input type="hidden" name="lang" value={data.lang} /><button class="btn quiet">{data.status === 'review' ? 'Back to draft' : 'Take it down'}</button></form>{/if}
			</div>
		{/if}
	</div>
</section>

{#if !data.parts.length}
	<p class="muted">There are no words to translate here yet.</p>
{:else}
	<form method="POST" action="?/save&in={data.lang}" {@attach enhance(keep)}>
		<input type="hidden" name="lang" value={data.lang} />
		<div class="heads" aria-hidden="true"><span class="label">{target.from}</span><span class="label">{name}</span></div>
		<ol class="plain parts">
			{#each data.parts as part, at (part.original)}
				{const look = $derived(worthAnotherLook(part.original, now(part)))}
				<li>
					<div class="side">
						<p class="label" id="l-{at}">{part.label}</p>
						<p class="original" id="o-{at}" lang={target.fromCode === 'en' ? undefined : target.fromCode}>{part.original}</p>
						<input type="hidden" name="original" value={part.original} />
					</div>
					<div class="side">
						<textarea name="words" lang={data.lang} rows={Math.min(14, Math.ceil(part.original.length / 48) + part.original.split('\n').length - 1)} aria-labelledby="l-{at}" aria-describedby="o-{at}" value={now(part)} oninput={(event) => (mine[part.original] = event.currentTarget.value)} readonly={!data.mayChange} maxlength="20000"></textarea>
						{#if part.unread && now(part) === part.words}<p class="mark">Written by software. Read it beside the original.</p>{/if}
						{#if look}<p class="mark look">{look}</p>{/if}
					</div>
				</li>
			{/each}
		</ol>
		{#if data.mayChange}
			<div class="save">
				<button class="btn quiet">Save</button>
				{#if data.status === 'none' || data.status === 'draft'}
					<button class="btn" formaction="?/send&in={data.lang}" disabled={!begun}>{data.secondReview || !data.steward ? 'I have read it all. Send it for review' : 'I have read it all. Publish it'}</button>
				{/if}
				<p class="muted">{data.status === 'published' && data.secondReview ? 'If you change it, visitors read the original until a second steward has approved the change.' : 'Whoever sends it says that it means the same as the original.'}</p>
			</div>
		{/if}
	</form>
{/if}

{#if data.old.length}
	<section class="ledger">
		<div class="margin label">From before</div>
		<div class="body">
			<p>The {target.from} for these has changed since, so visitors no longer see the translation. Copy what you can still use. They go when you send the translation.</p>
			<ul class="rows">{#each data.old as one (one.original)}<li><p class="muted">{one.original}</p><p lang={data.lang}>{one.words}</p></li>{/each}</ul>
		</div>
	</section>
{/if}

{#if data.steward && data.status !== 'none'}
	<details class="end">
		<summary>Delete this translation</summary>
		<form method="POST" action="?/remove&in={data.lang}" {@attach enhance(keep)}>
			<input type="hidden" name="lang" value={data.lang} />
			<p>All of the {name} for “{target.title}” is deleted. The original stays.</p>
			<button class="btn quiet">Delete the {name}</button>
		</form>
	</details>
{/if}

<style>
	.meta {
		gap: 1.25rem;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin-block: 1rem;
	}
	.chips a {
		display: inline-flex;
		align-items: center;
		min-height: 2.6rem;
		padding: 0.3rem 1rem;
		border: 1px solid var(--rule);
		border-radius: 99rem;
		color: var(--ink-2);
		font-weight: 500;
		text-decoration: none;
	}
	.chips a[aria-current] {
		color: var(--ground);
		background: var(--ink);
		border-color: var(--ink);
	}
	.said:empty {
		display: none;
	}
	.heads,
	.parts li {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.5rem clamp(1rem, 3vw, 2.5rem);
	}
	.heads {
		position: sticky;
		z-index: 1;
		top: var(--head);
		margin-top: 2rem;
		padding-block: 0.6rem;
		background: var(--ground);
		border-bottom: 1px solid var(--rule);
	}
	.parts li {
		padding-block: 1.25rem;
		border-bottom: 1px solid var(--rule);
	}
	.original {
		margin-top: 0.3rem;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	textarea {
		width: 100%;
		field-sizing: content;
		min-height: 3rem;
		line-height: 1.5;
	}
	.mark {
		margin-top: 0.4rem;
		font-size: 0.875rem;
		color: var(--ink-2);
	}
	.mark.look {
		color: var(--ink);
		font-weight: 600;
	}
	.save {
		position: sticky;
		bottom: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem 1rem;
		padding-block: 0.9rem;
		background: var(--ground);
		border-top: 1px solid var(--rule);
	}
	.save p {
		flex: 1 1 16rem;
		font-size: 0.875rem;
	}
	.end {
		margin-top: 2.5rem;
	}
	@media (max-width: 46rem) {
		.heads {
			display: none;
		}
		.parts li {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
