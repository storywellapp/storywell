<script lang="ts">
	import HelpLink from '#lib/components/HelpLink.svelte';
	import type { PageProps } from './$types';
	import { ACCESS_LABEL } from '#lib/shared/vocab.ts';

	let { data }: PageProps = $props();
	const statuses = [
		['', 'All'],
		['draft', 'Drafts'],
		['review', 'In review'],
		['published', 'Published'],
		['withdrawn', 'Withdrawn']
	];
	const statusLabel: Record<string, string> = { draft: 'Draft', review: 'In review', published: 'Published', withdrawn: 'Withdrawn' };
</script>

<svelte:head><title>Items · Desk</title></svelte:head>

<div class="spread">
	<div class="page-head"><h1>Items</h1><HelpLink topic="who-can-see-what" /></div>
	<a class="btn" href="/desk/add">Add</a>
</div>

<form class="tools">
	<input type="search" name="q" value={data.q} placeholder="Search everything here, including drafts" aria-label="Search items" />
	<select name="status" aria-label="Status" value={data.status} onchange={(event) => event.currentTarget.form?.requestSubmit()}>
		{#each statuses as [value, label]}<option {value}>{label}</option>{/each}
	</select>
</form>

{#if data.items.length === 0}
	<p class="muted">Nothing here yet.</p>
{:else}
	<div class="scroll-x">
		<table>
			<thead>
				<tr><th>Number</th><th>Title</th><th>Date</th><th>State</th><th>Who can see it</th></tr>
			</thead>
			<tbody>
				{#each data.items as item (item.id)}
					<tr>
						<td class="number">{item.accession}{#if item.local_id}<br />{item.local_id}{/if}</td>
						<td><a class="title" href="/desk/items/{item.id}">{item.title}</a></td>
						<td class="muted">{item.date_text}</td>
						<td><span class="tag" class:on={item.status === 'review'}>{statusLabel[item.status]}</span></td>
						<td class="muted">{ACCESS_LABEL[item.record_access]}{#if item.file_access !== item.record_access}; files: {ACCESS_LABEL[item.file_access].toLowerCase()}{/if}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/if}

<style>
	.tools {
		display: flex;
		gap: 0.5rem;
		margin-block: 1rem 1.5rem;
	}
	.tools select {
		width: auto;
	}
	.title {
		font-family: var(--serif);
		font-size: 1.1rem;
		line-height: 1.2;
		text-decoration: none;
	}
	td.number {
		padding-top: 0.85rem;
	}
</style>
