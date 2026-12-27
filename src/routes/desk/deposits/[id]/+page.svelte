<script lang="ts">
	import type { PageProps } from './$types';
	import { LANGUAGE_IN_ENGLISH } from '#lib/i18n/languages.ts';
	import { enhance } from '#lib/client/forms.ts';
	import { formatDay } from '#lib/shared/dates.ts';

	let { data, form }: PageProps = $props();
	const deposit = $derived(data.deposit);
	const choices = $derived([
		['show_public', 'Show it publicly'],
		['allow_download', 'Let people download it'],
		['allow_search', 'Let people search its text'],
		['allow_ai', deposit.terms.own_computer ? 'Let an AI service work on it' : 'Let AI tools process it']
	]);
</script>

<svelte:head><title>{deposit.depositor_name} · Deposits</title></svelte:head>

<p class="label"><a href="/desk/deposits">Deposits</a> · {deposit.status}</p>
<h1>{deposit.depositor_name}</h1>

{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}

<section class="ledger first">
	<div class="margin label">Next step</div>
	<div class="body">
		{#if deposit.status === 'received'}
			<p class="muted">Accepting keeps these items as private drafts for you to review. It does not publish anything.</p>
			<div class="row">
				<form method="POST" action="?/accept" {@attach enhance()}><button class="btn">Accept into the collection</button></form>
				<form method="POST" action="?/decline" {@attach enhance()}><button class="btn quiet">Decline</button></form>
			</div>
		{:else if deposit.status === 'withdrawn'}
			<p>The depositor withdrew this. Their items are hidden.</p>
		{:else}
			<p>{deposit.status === 'accepted' ? 'Accepted' : 'Declined'} {deposit.decided_at ? formatDay(deposit.decided_at) : ''}.</p>
		{/if}
	</div>
</section>

<section class="ledger">
	<div class="margin label">From them</div>
	<div class="body">
		{#if deposit.relation}<p>{deposit.relation}</p>{/if}
		{#if deposit.message}<p class="prose">{deposit.message}</p>{/if}
		{#if deposit.depositor_contact}<p>{deposit.depositor_contact}</p>{:else}<p class="muted">No contact details on file.</p>{/if}
		<p class="label">Received {formatDay(deposit.created_at)}</p>
	</div>
</section>

<section class="ledger">
	<div class="margin label">What they agreed to</div>
	<div class="body">
		<ul class="plain">
			{#each choices as [key, label]}
				<li>{deposit.terms[key] ? 'Yes' : 'No'}: {label}</li>
			{/each}
		</ul>
		{#if deposit.shown_in !== 'en'}<p class="label">The page was in {LANGUAGE_IN_ENGLISH[deposit.shown_in] ?? deposit.shown_in} when they chose this.</p>{/if}
		{#if data.agreement}
			<details>
				<summary>Agreement version {data.agreement.version}</summary>
				<p class="agreement">{data.agreement.body}</p>
			</details>
		{/if}
		{#if deposit.agreement_hash}<p class="label hash">Fingerprint of the text they saw: {deposit.agreement_hash}</p>{/if}
	</div>
</section>

<section class="ledger">
	<div class="margin label">Items</div>
	<div class="body">
		<ul class="rows">
			{#each data.items as item (item.id)}
				<li class="spread">
					<a href="/desk/items/{item.id}">{item.title}</a>
					<span class="label">{item.accession} · {item.status}</span>
				</li>
			{/each}
		</ul>
	</div>
</section>

<style>
	h1 {
		margin-bottom: 1.25rem;
	}
	.first {
		margin-top: 1rem;
	}
	.agreement {
		white-space: pre-line;
		font-size: 0.95rem;
		max-width: 60ch;
	}
	.hash {
		overflow-wrap: anywhere;
		margin-top: 0.75rem;
	}
	.notice {
		margin-bottom: 1rem;
	}
</style>
