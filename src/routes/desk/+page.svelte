<script lang="ts">
	import type { PageProps } from './$types';
	import { formatDay } from '#lib/shared/dates.ts';
	import { REQUEST_LABEL } from '#lib/shared/vocab.ts';

	let { data }: PageProps = $props();
	const tabs = [
		['review', 'To review'],
		['deposits', 'Deposits'],
		['requests', 'Requests'],
		['drafts', 'Drafts']
	] as const;
</script>

<svelte:head><title>Queue · Desk</title></svelte:head>

{#if data.queue}
	<h1>Queue</h1>
	<nav class="tabs" aria-label="Queue">
		{#each tabs as [key, label]}
			<a href="?tab={key}" aria-current={data.tab === key ? 'page' : undefined}>
				{label} <span class="number">{data.counts?.[key]}</span>
			</a>
		{/each}
	</nav>

	{#if data.tab === 'review'}
		{#if data.queue.review.length}
			<ul class="rows">
				{#each data.queue.review as item (item.id)}
					<li>
						<a class="title" href="/desk/items/{item.id}">{item.title}</a>
						<p class="label">{item.accession} · sent by {item.submitter ?? 'someone'} · {formatDay(item.updated_at)}</p>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="muted">Nothing is waiting for review.</p>
		{/if}
	{:else if data.tab === 'deposits'}
		{#if data.queue.deposits.length}
			<ul class="rows">
				{#each data.queue.deposits as deposit (deposit.id)}
					<li>
						<a class="title" href="/desk/deposits/{deposit.id}">{deposit.depositor_name}</a>
						{#if deposit.message}<p class="muted">{deposit.message}</p>{/if}
						<p class="label">{deposit.items} {deposit.items === 1 ? 'item' : 'items'} · {formatDay(deposit.created_at)}</p>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="muted">No deposits are waiting. <a href="/desk/deposits">Make a deposit link</a> to invite someone to share their work.</p>
		{/if}
	{:else if data.tab === 'requests'}
		{#if data.queue.requests.length}
			<ul class="rows">
				{#each data.queue.requests as request (request.id)}
					<li>
						<a class="title" href="/desk/requests/{request.id}">{REQUEST_LABEL[request.kind]}{#if request.title}: {request.title}{/if}</a>
						<p class="muted clip">{request.body}</p>
						<p class="label">{request.name || 'Someone'} · {formatDay(request.created_at)}</p>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="muted">No requests are open.</p>
		{/if}
	{:else if data.queue.drafts.length}
		<ul class="rows">
			{#each data.queue.drafts as item (item.id)}
				<li>
					<a class="title" href="/desk/items/{item.id}">{item.title}</a>
					<p class="label">{item.accession} · changed {formatDay(item.updated_at)}</p>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted">No drafts. <a href="/desk/add">Add something</a>.</p>
	{/if}
{/if}

<style>
	.tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.5rem;
		margin-block: 1rem 1.5rem;
	}
	.tabs a {
		color: var(--ink-3);
		text-decoration: none;
		padding-bottom: 0.2rem;
		border-bottom: 1px solid transparent;
	}
	.tabs a[aria-current] {
		color: var(--ink);
		border-bottom-color: var(--accent-text);
	}
	.title {
		font-family: var(--serif);
		font-size: 1.25rem;
		line-height: 1.22;
		text-decoration: none;
	}
	.rows p {
		margin: 0.15rem 0;
	}
	.clip {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
</style>
