<script lang="ts">
	import type { PageProps } from './$types';
	import { formatChosenDay, formatDay } from '#lib/shared/dates.ts';
	import { REQUEST_LABEL } from '#lib/shared/vocab.ts';
	import { enhance } from '#lib/client/forms.ts';
	import { page } from '$app/state';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import ItemThumb from '#lib/components/ItemThumb.svelte';

	let { data }: PageProps = $props();
	const tabs = [
		['review', 'To review'],
		['deposits', 'Deposits'],
		['requests', 'Requests'],
		['drafts', 'Drafts']
	] as const;
	/** The things stewards do most, one press away. */
	const quick = $derived(
		(
			[
				['/desk/add', 'Add items', 'plus', true],
				['/desk/import', 'Bring in a catalog', 'bring', true],
				['/desk/interviews/new', 'Record an interview', 'voice', page.data.features?.interviews],
				['/desk/gatherings', 'Write up a gathering', 'people', page.data.features?.gatherings],
				['/desk/exhibits', 'Make an exhibit', 'cube', page.data.features?.exhibits],
				['/desk/places', 'Make a walking tour', 'walk', page.data.features?.places]
			] as [string, string, IconName, boolean][]
		).filter((row) => row[3])
	);
	const OTHER = { exhibit: ['Exhibit', '/desk/exhibits/'], story: ['Story', '/desk/stories/'], place: ['Place', '/desk/places/'], tour: ['Tour', '/desk/places/tours/'], field: ['Field to show to visitors', '/desk/settings#field-'], finding_aid: ['Guide', '/desk/finding-aid#'], translation: ['Translation', ''], gathering: ['Gathering', '/desk/gatherings/'], shared: ['People sent something', '/desk/gatherings/'], notes: ['New notes', '/desk/gatherings/'], use: ['Where something was used', '/desk/rights#'] } as Record<
		string,
		[string, string]
	>;
	const doneCount = $derived(data.steps?.filter((step) => step.done).length ?? 0);
	const nextStep = $derived(data.steps?.find((step) => !step.done));
</script>

<svelte:head><title>Queue · Desk</title></svelte:head>

{#if data.mailTrouble}
	<p class="notice" role="status">An email alert was not sent. {data.mailTrouble.reason} <a href={data.mailTrouble.href}>Look at email alerts</a></p>
{/if}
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
					<li class={{ done: step.done, next: step === nextStep }}>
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
				<form method="POST" action="?/hideGuide" {@attach enhance()}>
					<input type="hidden" name="collection" value={page.data.active?.id} />
					<button class="link-btn">Hide this list</button>
				</form>
			</div>
		</section>
	{/if}

	<h1>Queue</h1>
	<ul class="plain quick">
		{#each quick as [href, label, icon] (href)}<li><a class="btn quiet" {href}><Icon name={icon} size={18} /> {label}</a></li>{/each}
	</ul>
	{#if data.keptBack}
		<p class="notice">Visitors cannot open {data.keptBack} {data.keptBack === 1 ? 'file' : 'files'} on published items, because {data.keptBack === 1 ? 'it says' : 'they say'} where {data.keptBack === 1 ? 'it was' : 'they were'} made, or may do. <a href="/desk/scans#kept-back">See which, and what to do</a>.</p>
	{/if}
	{#each data.ending as permission (permission.id)}
		<p class="notice">The permission from <a href="/desk/rights/{permission.id}">{permission.owner}</a> {(permission.ends_at ?? 0) < Date.now() ? `ended on ${formatChosenDay(permission.ends_at!)}, and the files it covers are closed to visitors.` : `ends on ${formatChosenDay(permission.ends_at!)}. The files it covers close to visitors then, unless you hear from them.`}</p>
	{/each}
	<nav class="tabs" aria-label="Queue">
		{#each tabs as [key, label] (key)}
			<a href="?tab={key}" aria-current={data.tab === key ? 'page' : undefined} class={{ none: !data.counts?.[key] }} data-sveltekit-noscroll>
				<span class="n">{data.counts?.[key]}</span> {label}
			</a>
		{/each}
	</nav>

	{#snippet row(href: string, title: string, line: string, item?: { thumb: string | null; kind: string }, body?: string)}
		<li>
			<a class={['entry', { pictured: item }]} {href}>
				{#if item}<span class="small"><ItemThumb thumb={item.thumb} {title} kind={item.kind} shape={1} /></span>{/if}
				<span class="words">
					<strong>{title}</strong>
					{#if body}<span class="muted clip">{body}</span>{/if}
					<span class="label">{line}</span>
				</span>
				<Icon name="right" size={18} />
			</a>
		</li>
	{/snippet}

	{#if data.tab === 'review'}
		{#if data.queue.review.length || data.queue.others.length}
			{#if data.queue.review.length > 10}
				<p>{data.queue.review.length} items are waiting. <a href="/desk/items?status=review">Look at them together in Items</a>, where you can approve many at once.</p>
			{/if}
			<ul class="plain entries">
				{#each data.queue.review.slice(0, 100) as item (item.id)}{@render row(`/desk/items/${item.id}`, item.title, `${item.accession} · sent by ${item.submitter ?? 'someone'} · ${formatDay(item.updated_at)}`, item)}{/each}
				{#each data.queue.others as other (other.id)}{@render row(other.href ?? `${OTHER[other.kind][1]}${other.id}`, other.title, `${OTHER[other.kind][0]} · ${other.kind === 'shared' ? `${other.submitter} to read` : `sent by ${other.submitter ?? 'someone'}`} · ${formatDay(other.updated_at)}`)}{/each}
			</ul>
		{:else}
			<p class="muted">Nothing is waiting for review.</p>
		{/if}
	{:else if data.tab === 'deposits'}
		{#if data.queue.deposits.length}
			<ul class="plain entries">
				{#each data.queue.deposits as deposit (deposit.id)}{@render row(`/desk/deposits/${deposit.id}`, deposit.depositor_name, `${deposit.items} ${deposit.items === 1 ? 'item' : 'items'} · ${formatDay(deposit.created_at)}`, undefined, deposit.message)}{/each}
			</ul>
		{:else}
			<p class="muted">No deposits are waiting. <a href="/desk/deposits">Make a deposit link</a> to invite someone to share their work.</p>
		{/if}
	{:else if data.tab === 'requests'}
		{#if data.queue.requests.length}
			<ul class="plain entries">
				{#each data.queue.requests as request (request.id)}{@render row(`/desk/requests/${request.id}`, `${REQUEST_LABEL[request.kind]}${request.about_me ? ' from the person or their family' : ''}${request.title ? `: ${request.title}` : ''}`, `${request.name || 'Someone'} · ${formatDay(request.created_at)}`, undefined, request.body)}{/each}
			</ul>
		{:else}
			<p class="muted">No requests are open.</p>
		{/if}
	{:else if data.queue.drafts.length}
		<ul class="plain entries">
			{#each data.queue.drafts as item (item.id)}{@render row(`/desk/items/${item.id}`, item.title, `${item.accession} · changed ${formatDay(item.updated_at)}`, item)}{/each}
		</ul>
	{:else}
		<p class="muted">No drafts. <a href="/desk/add">Add something</a>.</p>
	{/if}
{/if}

<style>
	.start {
		margin: 0 0 3rem;
		padding: clamp(1.25rem, 3vw, 2rem);
		background: var(--wash);
		border-radius: var(--r-3);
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
		height: 8px;
		background: var(--ground);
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
	.quick {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-block: 1.1rem 2rem;
	}
	/* Four counts that are also the four lists. */
	.tabs {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
		gap: 0.75rem;
		margin-block: 0 1.75rem;
	}
	.tabs a {
		display: grid;
		gap: 0.1rem;
		padding: 0.9rem 1.1rem 1rem;
		font-weight: 600;
		background: var(--tile-1);
		border: 2px solid transparent;
		border-radius: var(--r-2);
		text-decoration: none;
		transition: transform 0.25s var(--ease);
	}
	.tabs a:nth-child(2) {
		background: var(--tile-2);
	}
	.tabs a:nth-child(3) {
		background: var(--tile-3);
	}
	.tabs a:nth-child(4) {
		background: var(--tile-4);
	}
	.tabs a.none {
		color: var(--ink-2);
		background: var(--wash);
	}
	.tabs a:hover {
		transform: translateY(-2px);
	}
	.tabs a[aria-current] {
		border-color: var(--ink);
	}
	.n {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: calc(2.4rem * var(--title-size));
		line-height: 1.1;
	}
	.entry {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		gap: 1.1rem;
		min-height: 4rem;
		padding: 0.65rem 0.75rem;
		border-bottom: 1px solid var(--rule);
		text-decoration: none;
	}
	.entry.pictured {
		grid-template-columns: 4rem minmax(0, 1fr) auto;
	}
	.entry:hover {
		background: var(--wash);
	}
	.small :global(.kind) {
		display: none;
	}
	.words {
		display: grid;
		gap: 0.1rem;
	}
	strong {
		font-weight: 600;
		font-size: 1.08rem;
		line-height: 1.3;
	}
	.clip {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
</style>
