<script lang="ts">
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { LANGUAGE_IN_ENGLISH } from '#lib/i18n/languages.ts';
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import { formatDay } from '#lib/shared/dates.ts';
	import { REQUEST_LABEL } from '#lib/shared/vocab.ts';

	let { data, form }: PageProps = $props();
	const request = $derived(data.request);
</script>

<svelte:head><title>Request · Desk</title></svelte:head>

<p class="label"><a href="/desk?tab=requests">Requests</a> · {request.status}</p>
<div class="page-head"><h1>{REQUEST_LABEL[request.kind]}{request.about_me ? ' from the person or their family' : ''}</h1><HelpLink topic="when-someone-asks-for-something-to-be-removed" /></div>

{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}
{#if form?.link}
	<p class="notice good">Send this link to them. It adds them to the circle.</p>
	<CopyLink value={form.link} />
{/if}

<section class="ledger first">
	<div class="margin label">What they wrote</div>
	<div class="body prose"><p>{request.body}</p></div>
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

{#if request.status === 'open'}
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
