<script lang="ts">
	import type { PageProps } from './$types';
	import { formatDay } from '#lib/shared/dates.ts';
	import { REQUEST_LABEL } from '#lib/shared/vocab.ts';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import HelpLink from '#lib/components/HelpLink.svelte';

	let { data }: PageProps = $props();
	const tabs = [
		['review', 'To review'],
		['deposits', 'Deposits'],
		['requests', 'Requests'],
		['drafts', 'Drafts']
	] as const;
	const OTHER = { exhibit: ['Exhibit', '/desk/exhibits/'], story: ['Story', '/desk/stories/'], place: ['Place', '/desk/places/'], tour: ['Tour', '/desk/places/tours/'], field: ['Field to show to visitors', '/desk/settings#field-'], finding_aid: ['Guide', '/desk/finding-aid#'] } as Record<
		string,
		[string, string]
	>;
	const doneCount = $derived(data.steps?.filter((step) => step.done).length ?? 0);
	const nextStep = $derived(data.steps?.find((step) => !step.done));
</script>

<svelte:head><title>Queue · Desk</title></svelte:head>

{#if data.queue}
	{#if data.steps}
		<section class="start" aria-labelledby="start-title">
			<div class="start-head">
				<div>
					<p class="label">Getting started · {doneCount} of {data.steps.length}</p>
					<h2 id="start-title">Set up {page.data.active?.title}</h2>
				</div>
				<div class="meter" aria-hidden="true"><span style:width="{(doneCount / data.steps.length) * 100}%"></span></div>
			</div>
			<ol class="steps">
				{#each data.steps as step (step.key)}
					<li class:done={step.done} class:next={step === nextStep}>
						<span class="tick" aria-hidden="true">{#if step.done}<svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" /></svg>{/if}</span>
						<div>
							{#if step.done}
								<span class="step-title">{step.title}<span class="visually-hidden"> (done)</span></span>
							{:else}
								<a class="step-title" href={step.href}>{step.title}</a>
								<p class="muted">{step.why}</p>
								{#if step.more}<p class="more"><a href={step.more.href}>{step.more.label}</a></p>{/if}
							{/if}
						</div>
					</li>
				{/each}
			</ol>
			<div class="spread start-foot">
				<HelpLink topic="before-you-start" label="Read the guide" />
				<form method="POST" action="?/hideGuide" use:enhance>
					<input type="hidden" name="collection" value={page.data.active?.id} />
					<button class="link-btn">Hide this list</button>
				</form>
			</div>
		</section>
	{/if}

	<h1>Queue</h1>
	{#if data.keptBack}
		<p class="notice">Visitors cannot open {data.keptBack} {data.keptBack === 1 ? 'file' : 'files'} on published items, because {data.keptBack === 1 ? 'it says' : 'they say'} where {data.keptBack === 1 ? 'it was' : 'they were'} made, or may do. <a href="/desk/scans#kept-back">See which, and what to do</a>.</p>
	{/if}
	<nav class="tabs" aria-label="Queue">
		{#each tabs as [key, label]}
			<a href="?tab={key}" aria-current={data.tab === key ? 'page' : undefined}>
				{label} <span class="number">{data.counts?.[key]}</span>
			</a>
		{/each}
	</nav>

	{#if data.tab === 'review'}
		{#if data.queue.review.length || data.queue.others.length}
			{#if data.queue.review.length > 10}
				<p>{data.queue.review.length} items are waiting. <a href="/desk/items?status=review">Look at them together in Items</a>, where you can approve many at once.</p>
			{/if}
			<ul class="rows">
				{#each data.queue.review.slice(0, 100) as item (item.id)}
					<li>
						<a class="title" href="/desk/items/{item.id}">{item.title}</a>
						<p class="label">{item.accession} · sent by {item.submitter ?? 'someone'} · {formatDay(item.updated_at)}</p>
					</li>
				{/each}
				{#each data.queue.others as other (other.id)}
					<li>
						<a class="title" href="{OTHER[other.kind][1]}{other.id}">{other.title}</a>
						<p class="label">{OTHER[other.kind][0]} · sent by {other.submitter ?? 'someone'} · {formatDay(other.updated_at)}</p>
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
	.start {
		margin: 0 0 3rem;
		padding: clamp(1.25rem, 3vw, 2rem);
		background: var(--raised);
		border: 1px solid var(--rule);
		border-radius: var(--r);
		animation: rise 0.5s var(--ease) both;
	}
	.start-head {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		justify-content: space-between;
		gap: 1rem 2rem;
		margin-bottom: 1.5rem;
	}
	.start h2 {
		margin: 0.2rem 0 0;
		font-size: clamp(1.5rem, 3vw, 1.9rem);
	}
	.meter {
		flex: 0 1 14rem;
		height: 3px;
		background: var(--wash);
		border-radius: var(--r);
		overflow: hidden;
	}
	.meter span {
		display: block;
		height: 100%;
		background: var(--accent-text);
		transition: width 0.6s var(--ease);
	}
	.steps {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr));
		gap: 0 2.5rem;
		margin: 0;
		padding: 0;
		list-style: none;
		counter-reset: step;
	}
	.steps li {
		display: grid;
		grid-template-columns: 1.6rem 1fr;
		gap: 0.75rem;
		padding: 0.85rem 0;
		border-top: 1px solid var(--rule);
	}
	.tick {
		display: grid;
		place-items: center;
		width: 1.35rem;
		height: 1.35rem;
		margin-top: 0.1rem;
		border: 1px solid var(--rule-2);
		border-radius: 50%;
	}
	.tick svg {
		width: 0.8rem;
		fill: none;
		stroke: var(--on-accent);
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.done .tick {
		background: var(--good);
		border-color: var(--good);
	}
	.next .tick {
		border-color: var(--accent-text);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-text) 14%, transparent);
	}
	.step-title {
		font-weight: 500;
		text-decoration: none;
	}
	a.step-title:hover {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	.done .step-title {
		color: var(--ink-3);
		font-weight: 400;
	}
	.steps p {
		margin: 0.2rem 0 0;
		font-size: 0.92rem;
	}
	.start-foot {
		margin-top: 1rem;
		padding-top: 1rem;
		border-top: 1px solid var(--rule);
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(6px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.start {
			animation: none;
		}
	}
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
		font-family: var(--title);
		font-weight: var(--title-weight);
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
