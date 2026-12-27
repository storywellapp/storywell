<script lang="ts">
	import HelpLink from '#lib/components/HelpLink.svelte';
	import type { PageProps } from './$types';
	import { hours, WAITING_LABEL } from '#lib/shared/standing.ts';
	import { formatTime } from '#lib/shared/transcript.ts';

	let { data }: PageProps = $props();

	const filters = $derived(
		[
			['', 'All', data.counts.all],
			['stewards', 'Waiting on stewards', data.counts.stewards],
			['narrator', 'Waiting on narrators', data.counts.narrator],
			['second', 'Waiting on a second steward', data.counts.second]
		] as const
	);
	const sum = $derived(data.totals);
</script>

<svelte:head><title>Interviews · Desk</title></svelte:head>

<div class="spread head">
	<div class="page-head"><h1>Interviews</h1><HelpLink topic="recording-an-interview" /></div>
	<a class="btn" href="/desk/interviews/new">Record an interview</a>
</div>

{#if data.counts.all === 0}
	<p class="lede">No interviews yet. Record one here, or bring in a recording you already have. Each one is listed with what has been done and what it is waiting for.</p>
{:else}
	<dl class="sums">
		<div><dt>Interviews</dt><dd>{sum.interviews}</dd></div>
		{#if sum.recorded_ms < 3600000}<div><dt>Minutes recorded</dt><dd>{Math.ceil(sum.recorded_ms / 60000)}</dd></div>{:else}<div><dt>Hours recorded</dt><dd>{hours(sum.recorded_ms)}</dd></div>{/if}
		<div><dt>Transcribed</dt><dd>{sum.transcribed}</dd></div>
		<div><dt>Drafts to check</dt><dd>{sum.drafts}</dd></div>
		<div><dt>Approved</dt><dd>{sum.approved}</dd></div>
		<div><dt>Published</dt><dd>{sum.published}</dd></div>
	</dl>
	{#if sum.unknown}<p class="muted small">The length of {sum.unknown} {sum.unknown === 1 ? 'recording is' : 'recordings is'} not known yet, so the hours are a little low. Open the interview once and its length is read.</p>{/if}

	<nav class="filters" aria-label="Show">
		{#each filters as [value, label, n] (value)}
			<a href={value ? `?waiting=${value}` : '?'} aria-current={data.waiting === value ? 'true' : undefined}>{label} <span class="number">{n}</span></a>
		{/each}
	</nav>

	{#if data.interviews.length === 0}
		<p class="muted">Nothing is waiting here.</p>
	{:else}
		<ul class="list">
			{#each data.interviews as row (row.id)}
				<li>
					<div class="who">
						<a href="/desk/items/{row.id}/interview">{row.narrator}</a>
						<p class="number">{row.accession}</p>
					</div>
					<p class="when">
						{row.recorded_on || 'No date'}<br />
						<span class="muted">{row.duration_ms ? formatTime(row.duration_ms) : 'Length not known'}</span>
					</p>
					<div class="where">
						<ol>
							{#each row.steps as step (step.name)}
								<li class={{ done: step.done }}>{step.name}<span class="visually-hidden">{step.done ? ', done' : ', not yet'}</span></li>
							{/each}
						</ol>
						<p class="muted small">Transcript: {row.transcript.charAt(0).toLowerCase() + row.transcript.slice(1)}</p>
					</div>
					<p class="next">
						{#if row.waiting !== 'nobody'}<span class="muted small">{WAITING_LABEL[row.waiting]}</span><br />{/if}
						{row.next}
					</p>
				</li>
			{/each}
		</ul>
	{/if}

	<section class="ledger report">
		<div class="margin label">For a report</div>
		<div class="body">
			<p>Download this list as a spreadsheet, with the totals underneath. Interviews that were withdrawn are counted and not listed.</p>
			<div class="row">
				<a class="btn quiet" href="/desk/interviews/list.csv?c={data.active?.id}&names=0" download>Without names</a>
				<a class="btn quiet" href="/desk/interviews/list.csv?c={data.active?.id}" download>With names</a>
			</div>
			<p class="muted small">Some narrators have not agreed to be named yet. Send the one without names outside the stewards.</p>
		</div>
	</section>
{/if}

<style>
	.head {
		flex-wrap: wrap;
		gap: 0.5rem 1rem;
	}
	.sums {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem 2.75rem;
		margin: 1.25rem 0 1rem;
	}
	.sums dt {
		font-size: 0.88rem;
		color: var(--ink-2);
	}
	.sums dd {
		margin: 0;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.9rem;
		line-height: 1.15;
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1.5rem;
		margin-top: 1rem;
	}
	.filters a {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		min-height: 44px;
		color: var(--ink-2);
		text-decoration: none;
		border-bottom: 2px solid transparent;
	}
	.filters a[aria-current] {
		color: var(--ink);
		border-bottom-color: var(--accent-text);
	}
	.filters .number {
		font-size: 0.8rem;
		color: var(--ink-3);
	}
	.list {
		margin: 0;
		padding: 0;
		list-style: none;
		border-top: 1px solid var(--rule);
	}
	.list > li {
		display: grid;
		grid-template-columns: minmax(10rem, 1.1fr) 7.5rem minmax(16rem, 2.2fr) minmax(11rem, 1.2fr);
		gap: 0.5rem 1.5rem;
		padding: 0.9rem 0;
		border-bottom: 1px solid var(--rule);
	}
	.list p {
		margin: 0;
	}
	.who a {
		display: inline-block;
		padding-block: 0.15rem;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.2rem;
		line-height: 1.25;
	}
	.where ol {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1rem;
		margin: 0 0 0.15rem;
		padding: 0;
		list-style: none;
		font-size: 0.92rem;
		color: var(--ink-3);
	}
	.where li.done {
		color: var(--ink);
	}
	.where li.done::before {
		content: '✓ ' / '';
		color: var(--good);
	}
	.report {
		margin-top: 2.5rem;
	}
	.report .row {
		flex-wrap: wrap;
		margin-block: 0.75rem;
	}
	@media (max-width: 60rem) {
		.list > li {
			grid-template-columns: 1fr auto;
		}
		.where,
		.next {
			grid-column: 1 / -1;
		}
		.when {
			text-align: right;
		}
	}
</style>
