<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import { accountLines, ACCOUNT_FIELDS } from '#lib/shared/accounts.ts';
	import { formatDay } from '#lib/shared/dates.ts';

	let { data, form }: PageProps = $props();
	const lines = $derived(accountLines(data.accounts));
</script>

<svelte:head><title>The accounts · Desk</title></svelte:head>

<div class="screen">
	<p><a href="/desk/safekeeping">Safekeeping</a></p>
	<h1>The accounts behind this archive</h1>
	<p class="lede">Most lost archives are lost because one person knew where everything was. Write it down here, print it, and look at it once a year.</p>
	<p class="muted">Every steward and the owner can read this sheet, and it is in every complete copy. <strong>Do not write passwords or card numbers here.</strong></p>
	{#if form?.saved}<p class="notice good" role="status">Saved.</p>{/if}
	<form method="POST" action="?/save" {@attach enhance(() => ({ update }) => update({ reset: false }))}>
		{#each ACCOUNT_FIELDS as field (field.key)}
			<div class="field">
				<label for={field.key}>{field.label}</label>
				{#if 'type' in field && field.type === 'long'}
					<textarea id={field.key} name={field.key} rows="4" value={data.accounts[field.key] ?? ''}></textarea>
				{:else}
					<input id={field.key} name={field.key} type={'type' in field ? 'date' : 'text'} value={data.accounts[field.key] ?? ''} />
				{/if}
				{#if field.help}<span class="hint">{field.help}</span>{/if}
			</div>
		{/each}
		<div class="row">
			<button class="btn">Save. It is right as of today</button>
			{#if lines.length}<button type="button" class="btn quiet" onclick={() => window.print()}>Print it</button>{/if}
		</div>
		{#if data.accounts.checked_at}<p class="label after">Last looked at on {formatDay(data.accounts.checked_at)}</p>{/if}
	</form>
</div>

<div class="paper" aria-hidden="true">
	<h1>{data.site.name}</h1>
	<p>The accounts behind the archive at {data.address}, as of {data.accounts.checked_at ? formatDay(data.accounts.checked_at) : 'today'}. Keep this with your organization’s important papers.</p>
	<table>
		<tbody>
			{#each lines as line (line.label)}<tr><th scope="row">{line.label}</th><td>{line.value}</td></tr>{/each}
		</tbody>
	</table>
</div>

<style>
	form {
		margin-top: 1.5rem;
		max-width: 38rem;
	}
	.after {
		margin-top: 0.75rem;
	}
	.notice {
		margin-block: 1rem;
	}
	.paper {
		display: none;
	}
	.paper td {
		white-space: pre-wrap;
	}
	@media print {
		.screen {
			display: none;
		}
		.paper {
			display: block;
		}
	}
</style>
