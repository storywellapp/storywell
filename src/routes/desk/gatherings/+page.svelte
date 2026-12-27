<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import { page } from '$app/state';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import Shelf from '#lib/components/Shelf.svelte';
	import { GATHERING_KINDS } from '#lib/shared/gatherings.ts';

	let { data, form }: PageProps = $props();
	const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
</script>

<svelte:head><title>Gatherings · Desk</title></svelte:head>

<div class="page-head">
	<h1>Gatherings</h1>
	<div class="row">
		<HelpLink topic="work-happening-now" />
		{#if data.gatherings.length}<a class="btn quiet" href="/desk/gatherings/report">Report on a period</a>{/if}
	</div>
</div>
<p class="lede">Meetings, study sessions, work days and actions: what happened, what people took away from it, and what comes next.</p>

{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}

<Shelf
	icon="people"
	empty="Write the page the same week, while people still remember. Three notes and one picture are enough to begin with."
	items={data.gatherings.map((row) => ({
		id: row.id,
		href: `/desk/gatherings/${row.id}`,
		title: row.title,
		line: row.summary || [row.kind, row.series].filter(Boolean).join(' · '),
		thumb: row.thumb,
		status: row.status,
		facts: [row.unread ? `${row.unread} new to read` : '', row.date_text, row.notes ? count(row.notes, 'note') : '', row.items ? count(row.items, 'item') : ''].filter(Boolean)
	}))}
>
	{#snippet start()}
		<form method="POST" action="?/create" {@attach enhance()}>
			<input type="hidden" name="collection" value={page.data.active?.id} />
			<div class="field"><label for="title">What was it?</label><input id="title" name="title" type="text" placeholder="Tenants’ meeting at the library" required /></div>
			<div class="field">
				<label for="kind">Kind</label>
				<select id="kind" name="kind">{#each GATHERING_KINDS as [key, label] (key)}<option value={key}>{label}</option>{/each}</select>
			</div>
			<div class="field"><label for="date_text">When</label><input id="date_text" name="date_text" type="text" value={data.today} /></div>
			<div class="field">
				<label for="series">Part of <span class="muted">(optional)</span></label>
				<input id="series" name="series" type="text" list="series-list" placeholder="Thursday study circle" />
				<datalist id="series-list">{#each data.series as name (name)}<option value={name}></option>{/each}</datalist>
			</div>
			<button class="btn">Start its page</button>
		</form>
	{/snippet}
</Shelf>
