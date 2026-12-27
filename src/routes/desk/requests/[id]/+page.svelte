<script lang="ts">
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { LANGUAGE_IN_ENGLISH } from '#lib/i18n/languages.ts';
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import { formatDay } from '#lib/shared/dates.ts';
	import { purposeLabel, wishLabel } from '#lib/shared/basis.ts';
	import { formatChosenDay } from '#lib/shared/dates.ts';
	import { REQUEST_LABEL } from '#lib/shared/vocab.ts';

	let { data, form }: PageProps = $props();
	const request = $derived(data.request);
	let answer = $state('');
	const TOPIC: Record<string, string> = { use: 'when-someone-asks-to-use-something', rights: 'things-that-are-not-yours' };
</script>

<svelte:head><title>Request · Desk</title></svelte:head>

<p class="label"><a href="/desk?tab=requests">Requests</a> · {request.status}</p>
<div class="page-head"><h1>{REQUEST_LABEL[request.kind]}{request.about_me ? ' from the person or their family' : ''}</h1><HelpLink topic={TOPIC[request.kind] ?? 'when-someone-asks-for-something-to-be-removed'} /></div>

{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}
{#if form?.link}
	<p class="notice good">Send this link to them. It adds them to the circle.</p>
	<CopyLink value={form.link} />
{/if}

<section class="ledger first">
	<div class="margin label">What they wrote</div>
	<div class="body">
		<div class="prose"><p>{request.body}</p></div>
		{#if data.details.purpose || data.details.where || data.details.when || data.details.sold || data.details.wish}
			<dl class="facts">
				{#if data.details.wish}<dt>They would like you to</dt><dd>{wishLabel(data.details.wish)}</dd>{/if}
				{#if data.details.purpose}<dt>It is for</dt><dd>{purposeLabel(data.details.purpose)}</dd>{/if}
				{#if data.details.where}<dt>Where</dt><dd>{data.details.where}</dd>{/if}
				{#if data.details.when}<dt>When</dt><dd>{data.details.when}</dd>{/if}
				{#if data.details.sold}<dt>For sale</dt><dd>{data.details.sold === 'yes' ? 'Yes' : 'No'}</dd>{/if}
			</dl>
		{/if}
	</div>
</section>

<section class="ledger">
	<div class="margin label">From</div>
	<div class="body">
		<p>{request.name || 'No name given'}{#if request.relation}, {request.relation}{/if}</p>
		{#if request.contact}<p>{request.contact}</p>{:else}<p class="muted">No contact details.</p>{/if}
		{#if request.shown_in !== 'en'}<p class="label">The page was in {LANGUAGE_IN_ENGLISH[request.shown_in] ?? request.shown_in} when they wrote.</p>{/if}
		<p class="label">Received {formatDay(request.created_at)}</p>
	</div>
</section>

{#if data.item}
	<section class="ledger">
		<div class="margin label">About</div>
		<div class="body">
			<p><a href="/desk/items/{data.item.id}">{data.item.title}</a> <span class="label">{data.item.accession} · {data.item.status}</span></p>
			{#if data.item.status === 'published'}
				<form method="POST" action="?/hide" {@attach enhance()}>
					<button class="btn danger">Hide it now while you look into this</button>
				</form>
			{/if}
		</div>
	</section>
{/if}

{#if data.permit}
	<section class="ledger">
		<div class="margin label">What you answered</div>
		<div class="body">
			<p><strong>{data.permit.answer === 'yes' ? 'Yes' : 'No'}</strong>{#if data.permit.taken_back_at}, taken back {formatDay(data.permit.taken_back_at)}{:else if data.permit.ends_at}, until {formatChosenDay(data.permit.ends_at)}{/if}</p>
			{#if data.permit.credit_line}<p>Credit: {data.permit.credit_line}</p>{/if}
			{#if data.permit.words}<p class="lines">{data.permit.words}</p>{/if}
			<p class="label"><a href="/desk/rights#given">All the answers you have given</a></p>
		</div>
	</section>
{/if}

{#if request.status === 'open'}
	{#if request.kind === 'use'}
		<section class="ledger">
			<div class="margin label">Your answer</div>
			<div class="body close">
				{#if data.advice}<p class="notice"><strong>{data.advice.title}</strong> {data.advice.words}</p>{/if}
				<p class="muted">They read it on a private page that only they have the address of.</p>
				<form method="POST" action="?/answer" {@attach enhance()}>
					<label class="option"><input type="radio" name="answer" value="yes" bind:group={answer} required /> <span>Yes, they may use it</span></label>
					<label class="option"><input type="radio" name="answer" value="no" bind:group={answer} /> <span>No, or not like this</span></label>
					{#if answer === 'yes'}
						<div class="field"><label for="credit">The credit they should print</label><input id="credit" name="credit" type="text" value={data.credit} /></div>
						<div class="field"><label for="words">Anything you ask of them <span class="muted">(optional)</span></label><textarea id="words" name="words" rows="3" placeholder="Please send us a copy of the book. Please do not crop it."></textarea></div>
						<div class="field"><label for="ends_at">Until <span class="muted">(optional)</span></label><input id="ends_at" name="ends_at" type="date" /></div>
						{#if data.canGive}<label class="check"><input type="checkbox" name="original" /> <span>Let them download the files from that page. An original can hold the place where a picture was taken. Faces you covered stay covered, and private parts of a recording stay out.</span></label>
						{:else if data.item}<p class="muted">You cannot give them the files of this item. Somebody was promised that they stay here, or a permission is missing.</p>{/if}
					{:else if answer === 'no'}
						<div class="field"><label for="words">What you would like to tell them</label><textarea id="words" name="words" rows="4" required placeholder="This belongs to somebody else, so we cannot give permission for it. You could ask…"></textarea></div>
					{/if}
					<button class="btn" disabled={!answer}>Send the answer</button>
				</form>
			</div>
		</section>
	{/if}

	{#if request.kind === 'rights' && data.item && data.item.status !== 'withdrawn'}
		<section class="ledger">
			<div class="margin label">If it is theirs</div>
			<div class="body">
				<p class="muted">Write them down as its owner. The files close to visitors, and open again if they agree.</p>
				<form method="POST" action="?/owner" {@attach enhance()}><button class="btn quiet">Write them down as the owner</button></form>
			</div>
		</section>
	{/if}

	{#if request.kind === 'access'}
		<section class="ledger">
			<div class="margin label">Give access</div>
			<div class="body">
				{#if data.circles.length}
					<form method="POST" action="?/grant" {@attach enhance()} class="row">
						<select name="circle" aria-label="Circle">
							{#each data.circles as circle (circle.id)}<option value={circle.id}>{circle.name}</option>{/each}
						</select>
						<button class="btn quiet">Make an invitation</button>
					</form>
				{:else}
					<p class="muted"><a href="/desk/people">Make a circle</a> to give people access.</p>
				{/if}
			</div>
		</section>
	{/if}

	{#if request.kind === 'note' && data.item}
		<section class="ledger">
			<div class="margin label">Share it</div>
			<div class="body">
				<p class="muted">Only do this if they said you may share their words.</p>
				<form method="POST" action="?/publishVoice" {@attach enhance()}><button class="btn quiet">Add as a voice on the item</button></form>
			</div>
		</section>
	{/if}

	<section class="ledger">
		<div class="margin label">Close this</div>
		<div class="body close">
			<form method="POST" action="?/close" {@attach enhance()}>
				<div class="field"><label for="decision">What was decided</label><textarea id="decision" name="decision" rows="2"></textarea></div>
				<div class="row">
					<button class="btn quiet" name="status" value="done">Done</button>
					<button class="btn quiet" name="status" value="declined">Decline</button>
				</div>
				<p class="muted hint">Their contact details are deleted 30 days after you close this.</p>
			</form>
		</div>
	</section>
{:else if request.decision}
	<section class="ledger">
		<div class="margin label">Decision</div>
		<div class="body"><p>{request.decision}</p></div>
	</section>
{/if}

<style>
	h1 {
		margin-bottom: 1.25rem;
	}
	.first {
		margin-top: 1rem;
	}
	.facts {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 0.3rem 1.25rem;
		margin: 1rem 0 0;
	}
	.facts dt {
		color: var(--ink-3);
	}
	.facts dd {
		margin: 0;
	}
	.lines {
		white-space: pre-line;
	}
	.close {
		max-width: 40rem;
	}
	.row select {
		width: auto;
	}
	.hint {
		font-size: 0.925rem;
		margin-top: 0.5rem;
	}
	.notice {
		margin-bottom: 1rem;
	}
</style>
