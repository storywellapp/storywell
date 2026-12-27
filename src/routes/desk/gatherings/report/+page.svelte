<script lang="ts">
	import type { PageProps } from './$types';
	import { page } from '$app/state';
	import { gatheringLabel, NOTE_KINDS } from '#lib/shared/gatherings.ts';

	let { data }: PageProps = $props();
	const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
	const totals = $derived(data.totals);
	const file = $derived(`/desk/gatherings/report/file?${new URLSearchParams({ collection: page.data.active?.id ?? '', for: data.asked.reader, from: data.asked.from, to: data.asked.to, 'part-of': data.asked.series })}`);
</script>

<svelte:head><title>Report · Gatherings · Desk</title></svelte:head>

<div class="screen-only">
	<p class="number"><a href="/desk/gatherings">Gatherings</a></p>
	<h1>Report on a period</h1>
	<form method="GET" class="ask">
		<div class="field"><label for="from">From</label><input id="from" name="from" type="date" value={data.asked.from} /></div>
		<div class="field"><label for="to">Until</label><input id="to" name="to" type="date" value={data.asked.to} /></div>
		{#if data.series.length}<div class="field"><label for="part-of">Part of</label><select id="part-of" name="part-of" value={data.asked.series}><option value="">Everything</option>{#each data.series as name (name)}<option value={name}>{name}</option>{/each}</select></div>{/if}
		<div class="field"><label for="for">Who will read it</label><select id="for" name="for" value={data.asked.reader}>{#each data.readers as reader (reader.key)}<option value={reader.key}>{reader.title}</option>{/each}</select></div>
		<div class="row"><button class="btn">Show it</button><button type="button" class="btn quiet" onclick={() => print()}>Print, or save as PDF</button><a class="btn quiet" href={file}>Download as a spreadsheet</a></div>
	</form>
</div>

<div class="report">
	<h2 class="for">{page.data.active?.title}{data.asked.series ? `: ${data.asked.series}` : ''}</h2>
	{#if data.asked.from || data.asked.to}<p>{[data.asked.from && `From ${data.asked.from}`, data.asked.to && `until ${data.asked.to}`].filter(Boolean).join(' ')}</p>{/if}
	{#if totals.gatherings}
		<dl>
			<div><dt>Gatherings</dt><dd>{totals.gatherings.toLocaleString('en')}</dd></div>
			{#if totals.counted}<div><dt>People, added up</dt><dd>{totals.people.toLocaleString('en')}</dd></div>{/if}
			<div><dt>Pictures and recordings</dt><dd>{totals.items.toLocaleString('en')}</dd></div>
			<div><dt>Things learned</dt><dd>{totals.learned}</dd></div>
			<div><dt>Questions</dt><dd>{totals.question}{#if totals.question}<small>{totals.answered} answered</small>{/if}</dd></div>
			<div><dt>Next steps</dt><dd>{totals.next}{#if totals.next}<small>{totals.done} done</small>{/if}</dd></div>
		</dl>
		{#if totals.counted}<p class="muted">Somebody who came three times is counted three times.{#if totals.counted < totals.gatherings} {count(totals.gatherings - totals.counted, 'gathering has', 'gatherings have')} no number of people.{/if}</p>{/if}
		{#each data.gatherings as row (row.id)}
			<article>
				<h3>{row.title}</h3>
				<p class="label">{[row.date_text, gatheringLabel(row.kind), row.place, row.people_count === null ? '' : count(row.people_count, 'person', 'people'), row.status === 'published' ? '' : 'not published'].filter(Boolean).join(' · ')}</p>
				{#if row.summary}<p>{row.summary}</p>{/if}
				{#each NOTE_KINDS as kind (kind.key)}
					{const notes = $derived(row.notes.filter((note) => note.kind === kind.key))}
					{#if notes.length}
						<h4>{kind.title}</h4>
						<ul>{#each notes as note, index (index)}<li>{note.body}{#if note.said_by}{' '}<span class="muted">({note.said_by})</span>{/if}{#if note.who || note.due_on}{' '}<span class="muted">{[note.who, note.due_on].filter(Boolean).join(', ')}</span>{/if}{#if note.settled_at !== null}{' '}<strong>{note.kind === 'question' ? 'Answered.' : 'Done.'}</strong>{/if}{#if note.outcome}{' '}{note.outcome}{/if}</li>{/each}</ul>
					{/if}
				{/each}
			</article>
		{/each}
	{:else}
		<p class="muted">{data.asked.reader === 'open' ? 'Nothing public in this time. Choose another reader to see more.' : 'Nothing in this time.'}</p>
	{/if}
</div>

<style>
	.ask {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1rem;
		align-items: flex-end;
		margin-bottom: 1.5rem;
	}
	.ask .field {
		flex: 0 1 auto;
	}
	.ask .row {
		flex-basis: 100%;
	}
	.report {
		max-width: 48rem;
		padding-top: 1.5rem;
		border-top: 1px solid var(--rule);
	}
	.for {
		margin-top: 0;
	}
	dl {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(6.5rem, 1fr));
		gap: 1rem;
		margin: 1.5rem 0 1rem;
	}
	dl div {
		display: flex;
		flex-direction: column-reverse;
		justify-content: flex-end;
	}
	dt {
		color: var(--ink-2);
	}
	dd {
		margin: 0;
		font-family: var(--title);
		font-size: 2.2rem;
		line-height: 1.1;
	}
	dd small {
		display: block;
		font-family: var(--sans);
		font-size: 0.9rem;
		color: var(--ink-2);
	}
	article {
		padding-block: 1.4rem;
		border-top: 1px solid var(--rule);
	}
	h3 {
		margin: 0 0 0.25rem;
	}
	h4 {
		margin: 1rem 0 0.25rem;
		break-after: avoid;
	}
	ul {
		margin: 0;
		padding-left: 1.2rem;
	}
	li {
		margin: 0.25rem 0;
		white-space: pre-line;
	}
	@media print {
		.screen-only {
			display: none;
		}
		.report {
			padding-top: 0;
			border: 0;
		}
		article {
			break-inside: avoid-page;
		}
	}
</style>
