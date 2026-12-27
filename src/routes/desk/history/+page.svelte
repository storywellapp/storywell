<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import { formatMoment } from '#lib/shared/dates.ts';

	let { data, form }: PageProps = $props();

	const accessionOf = (detail: string, type: string) => {
		try {
			const { accession, name } = JSON.parse(detail) as { accession?: string; name?: string };
			return accession ?? (type === 'import' ? name : '') ?? '';
		} catch {
			return '';
		}
	};
	const words = (action: string) => action.replace('.', ': ').replaceAll('_', ' ');
</script>

<svelte:head><title>History · Desk</title></svelte:head>

<div class="spread">
	<h1>History</h1>
	<form method="POST" action="?/verify" {@attach enhance()}>
		<input type="hidden" name="collection" value={data.active?.id} />
		<button class="btn quiet">Check it has not been altered</button>
	</form>
</div>
<p class="lede">Everything that happens here is written down and cannot be changed. Each entry is sealed to the one before it.</p>

{#each data.origins as one (one.origin)}
	<p class="muted">
		This collection was brought in from {one.origin || 'another archive'}, with {one.n} earlier entries.
		{one.unsound ? `${one.unsound} of them no longer match their seal.` : 'Each still matches the seal it was given there.'}
		{#if data.earlier}<a href="/desk/history">Back to what happened here</a>{:else}<a href="/desk/history?earlier">Read them</a>{/if}
	</p>
{/each}

{#if form?.check}
	{#if form.check.ok}
		<p class="notice good" role="status">All {form.check.count} entries in this archive’s history are intact.</p>
	{:else}
		<p class="notice" role="alert">The history is broken at entry {form.check.brokenAt}. Someone changed the database directly. Keep your exported copies safe and look into this.</p>
	{/if}
{/if}

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div class="scroll-x" tabindex="0" role="region" aria-label="What happened">
	<table>
		<thead><tr><th>When</th><th>Who</th><th>What</th><th>Item</th></tr></thead>
		<tbody>
			{#each data.events as event (event.seq)}
				<tr>
					<td class="label when">{formatMoment(event.at)}</td>
					<td>{event.actor_name || 'Someone'}</td>
					<td>{words(event.action)}</td>
					<td class="number">{accessionOf(event.detail, event.target_type)}</td>
				</tr>
			{:else}
				<tr><td colspan="4" class="muted">Nothing yet.</td></tr>
			{/each}
		</tbody>
	</table>
</div>
{#if data.events.length === 100}
	<p class="more"><a href="?{data.earlier ? 'earlier&' : ''}before={data.events[data.events.length - 1].seq}">Earlier</a></p>
{/if}

<style>
	.lede {
		margin-block: 0.25rem 1.25rem;
	}
	.notice {
		margin-bottom: 1rem;
	}
	.when {
		white-space: nowrap;
	}
	.more {
		margin-top: 1rem;
	}
</style>
