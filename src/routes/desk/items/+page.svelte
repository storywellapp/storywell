<script lang="ts">
	import GroupActions from '#lib/components/GroupActions.svelte';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import type { PageProps } from './$types';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { usePasskey } from '#lib/client/passkey.ts';
	import { ACCESS_LABEL } from '#lib/shared/vocab.ts';

	import ItemThumb from '#lib/components/ItemThumb.svelte';

	let { data }: PageProps = $props();
	const statuses = [
		['', 'All'],
		['draft', 'Drafts'],
		['review', 'In review'],
		['published', 'Published'],
		['withdrawn', 'Withdrawn']
	];
	const statusLabel: Record<string, string> = { draft: 'Draft', review: 'In review', published: 'Published', withdrawn: 'Withdrawn' };

	type Chosen = { id: string; status: string; record_access: string; revision: number };
	// Kept by id, so a choice survives moving between pages of the list.
	let chosen = $state<Record<string, Chosen>>({});
	let gathering = $state(false);
	let problem = $state('');
	/** The sheet holds everything the stewards keep to themselves, so it takes a fresh passkey. */
	async function download(event: MouseEvent & { currentTarget: HTMLAnchorElement }) {
		event.preventDefault();
		const { href } = event.currentTarget;
		problem = '';
		try {
			await usePasskey('confirm');
			location.href = href;
		} catch (error) {
			problem = (error as Error).message;
		}
	}
	const list = $derived(Object.values(chosen));
	const numbered = $derived(data.items.some((item) => item.local_id));
	const wholePage = $derived(data.items.length > 0 && data.items.every((item) => chosen[item.id]));

	const pick = ({ id, status, record_access, revision }: Chosen) => (chosen[id] = { id, status, record_access, revision });
	function pickPage(on: boolean) {
		for (const item of data.items) {
			if (on) pick(item);
			else delete chosen[item.id];
		}
	}
	function link(changes: Record<string, string>) {
		const query = new URLSearchParams(page.url.search);
		query.delete('every');
		for (const [key, value] of Object.entries(changes)) {
			if (value) query.set(key, value);
			else query.delete(key);
		}
		return `?${query}`;
	}
	/** Chooses everything listed, or, given some ids, reads those items again as they are now. */
	async function pickAll(only?: Set<string>) {
		gathering = true;
		const here = page.url.search;
		await goto(`${here ? `${here}&` : '?'}every=1`, { replace: true, reset: false });
		chosen = Object.fromEntries((data.every ?? []).filter((item) => !only || only.has(item.id)).map((item) => [item.id, item]));
		await goto(here || '?', { replace: true, reset: false });
		gathering = false;
	}
</script>

<svelte:head><title>Items · Desk</title></svelte:head>

<div class="spread">
	<div class="page-head"><h1>Items</h1><HelpLink topic="who-can-see-what" /></div>
	<div class="row">
		{#if data.isSteward}<a class="btn quiet" href="/desk/import">Bring in a catalog</a>{/if}
		<a class="btn" href="/desk/add">Add</a>
	</div>
</div>

<form class="tools">
	<input type="search" name="q" value={data.q} placeholder="Search everything here, including drafts" aria-label="Search items" />
	<select name="status" aria-label="Status" value={data.status} onchange={(event) => event.currentTarget.form?.requestSubmit()}>
		{#each statuses as [value, label]}<option {value}>{label}</option>{/each}
	</select>
	{#if data.seriesList.length}
		<select name="series" aria-label="Series" value={data.series} onchange={(event) => event.currentTarget.form?.requestSubmit()}>
			<option value="">Any series</option>
			{#each data.seriesList as series}<option value={series}>{series}</option>{/each}
		</select>
	{/if}
	{#if data.importId}<input type="hidden" name="import" value={data.importId} />{/if}
</form>

{#if data.importId}
	<p>Showing what came in with <a href="/desk/import/{data.importId}">{data.importName}</a>. <a href={link({ import: '', page: '' })}>Show everything</a></p>
{/if}

{#if data.items.length === 0}
	<p class="muted">Nothing here yet.</p>
{:else}
	<div class="spread counts">
		<p class="label" aria-live="polite">
			{data.total.toLocaleString('en-US')} {data.total === 1 ? 'item' : 'items'}{#if data.pages > 1}, page {data.page} of {data.pages}{/if}
		</p>
		{#if data.isSteward && data.total > data.items.length && list.length < data.total}
			<button class="link-btn all" onclick={() => pickAll()} disabled={gathering}>{gathering ? 'Choosing' : `Choose all ${data.total.toLocaleString('en-US')}`}</button>
		{/if}
	</div>
	<div class="scroll-x">
		<table>
			<thead>
				<tr>
					{#if data.isSteward}
						<th class="choose"><label><input type="checkbox" checked={wholePage} onchange={(event) => pickPage(event.currentTarget.checked)} /><span class="visually-hidden">Choose every item on this page</span></label></th>
					{/if}
					<th class="face-of"><span class="visually-hidden">Picture</span></th><th>Number</th>{#if numbered}<th>Your number</th>{/if}<th>Title</th><th>Date</th><th>State</th><th>Who can see it</th>
				</tr>
			</thead>
			<tbody>
				{#each data.items as item (item.id)}
					<tr>
						{#if data.isSteward}
							<td class="choose">
								<label>
									<input type="checkbox" checked={Boolean(chosen[item.id])} onchange={(event) => (event.currentTarget.checked ? pick(item) : delete chosen[item.id])} />
									<span class="visually-hidden">Choose {item.title}, {item.accession}</span>
								</label>
							</td>
						{/if}
						<td class="face-of"><ItemThumb thumb={item.thumb} title={item.title} kind={item.kind} shape={1} /></td>
						<td class="number">{item.accession}</td>
						{#if numbered}<td class="number">{item.local_id}</td>{/if}
						<td><a class="title" href="/desk/items/{item.id}">{item.title}</a></td>
						<td class="muted">{item.date_text}</td>
						<td><span class={['tag', { on: item.status === 'review' }]}>{statusLabel[item.status]}</span></td>
						<td class="muted">{ACCESS_LABEL[item.record_access]}{#if item.file_access !== item.record_access}; files: {ACCESS_LABEL[item.file_access].toLowerCase()}{/if}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	{#if data.pages > 1}
		<nav class="row pages" aria-label="Pages">
			{#if data.page > 1}<a class="btn quiet" href={link({ page: String(data.page - 1) })}>Earlier page</a>{/if}
			{#if data.page < data.pages}<a class="btn quiet" href={link({ page: String(data.page + 1) })}>Next page</a>{/if}
		</nav>
	{/if}
{/if}

{#if data.isSteward && data.active && list.length}
	<GroupActions chosen={list} collectionId={data.active.id} secondReview={data.active.second_review === 1} circles={data.circles} seriesList={data.seriesList} clear={() => (chosen = {})} keep={() => pickAll(new Set(list.map((item) => item.id)))} />
{/if}

{#if data.isSteward && data.active && data.total > 0}
	{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
	<p class="download muted"><a href="/desk/import/download?c={data.active.id}" onclick={download}>Download this collection as a spreadsheet</a>. It holds drafts and private fields, so it asks for your passkey. Keep it among the stewards. You can fill in empty boxes there and bring it back in.</p>
{/if}

<style>
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-block: 1rem 1.5rem;
	}
	.tools input[type='search'] {
		flex: 1 1 16rem;
		width: auto;
	}
	.tools select {
		width: auto;
		max-width: 14rem;
	}
	.title {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.1rem;
		line-height: 1.2;
		text-decoration: none;
	}
	.face-of {
		width: 3.75rem;
		padding-block: 0.35rem;
	}
	.face-of :global(.kind) {
		display: none;
	}
	td.number {
		padding-top: 0.85rem;
	}
	.counts {
		align-items: center;
		min-height: 2.75rem;
	}
	.counts p {
		margin: 0;
	}
	.all {
		min-height: 2.75rem;
	}
	.choose {
		width: 2.75rem;
		padding: 0;
	}
	.choose label {
		display: grid;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
		margin-left: -0.75rem;
		cursor: pointer;
	}
	.choose input {
		margin: 0;
	}
	/* On a phone each item is a card: its picture on the left, and what is known about it on the right. */
	@media (max-width: 44rem) {
		thead tr {
			display: flex;
			align-items: center;
		}
		thead th:not(.choose) {
			display: none;
		}
		.choose .visually-hidden {
			position: static;
			width: auto;
			height: auto;
			clip-path: none;
			margin: 0;
			overflow: visible;
			white-space: normal;
		}
		tbody .choose .visually-hidden {
			display: none;
		}
		thead .choose {
			width: 100%;
			border: 0;
		}
		thead .choose label {
			width: auto;
			grid-template-columns: 2.75rem 1fr;
			justify-items: start;
		}
		thead .choose input {
			justify-self: center;
		}
		tbody tr {
			display: grid;
			grid-template-columns: auto 4.25rem minmax(0, 1fr);
			column-gap: 0.75rem;
			align-content: start;
			padding-block: 0.9rem;
			border-bottom: 1px solid var(--rule);
		}
		tbody td {
			grid-column: 3;
			padding: 0;
			border: 0;
			font-size: 0.94rem;
		}
		tbody td:empty {
			display: none;
		}
		tbody .choose {
			grid-area: 1 / 1 / span 7;
		}
		tbody .face-of {
			grid-area: 1 / 2 / span 7;
			width: auto;
		}
		tbody td.number {
			padding: 0;
			color: var(--ink-3);
		}
		.title {
			display: block;
			padding-block: 0.1rem 0.2rem;
			font-size: 1.15rem;
		}
		tbody .tag {
			margin-block: 0.3rem 0.15rem;
		}
	}
	.pages {
		margin-top: 1.25rem;
	}
	.download {
		margin-top: 2.5rem;
		font-size: 0.95rem;
	}
</style>
