<script lang="ts">
	import { newFieldLabel, TARGETS, targetLabel, type Column, type OwnField, type PlanRow } from '#lib/shared/import.ts';
	import { kindLabel, rightsLabel } from '#lib/shared/vocab.ts';

	let { row, columns, fields, small = false }: { row: PlanRow; columns: Column[]; fields: OwnField[]; small?: boolean } = $props();

	const ELSEWHERE = ['title', 'local_id', 'summary', 'accession', 'subjects', 'file'];
	const cut = (words: string) => (small && words.length > 140 ? `${words.slice(0, 140).trimEnd()}…` : words);
</script>

<article class={{ small }}>
	<p class="number">{row.existing ? `Fills in ${row.existing.accession}` : 'New number'}{row.values.local_id ? ` · ${row.values.local_id}` : ''}</p>
	<p class="shown-title">{row.values.title ?? row.existing?.title}</p>
	{#if row.values.summary}<p class="muted">{cut(row.values.summary)}</p>{/if}
	<dl>
		{#each TARGETS.filter(([key]) => !ELSEWHERE.includes(key)) as [key, label]}
			{const value = $derived(row.values[key as keyof typeof row.values])}
			{#if value}<div><dt>{label}</dt><dd>{key === 'kind' ? kindLabel(value) : key === 'rights' ? rightsLabel(value) : cut(value)}</dd></div>{/if}
		{/each}
		{#if row.subjects.length}<div><dt>Subjects</dt><dd>{row.subjects.join('; ')}</dd></div>{/if}
		{#each Object.entries(row.fields) as [index, value]}
			{const column = $derived(columns[Number(index)])}
			{const own = $derived(fields.find((field) => `field:${field.id}` === column.target))}
			<div>
				<dt>{own?.label ?? newFieldLabel(column)}</dt>
				<dd>{cut(value)} <span class="label">{(own ? own.shown : column.newShown) ? 'visitors may see this' : 'stewards only'}</span></dd>
			</div>
		{/each}
		{#if row.files.length}<div><dt>{targetLabel('file')}</dt><dd>{row.files.map((name) => name.split('/').pop()).join('; ')}</dd></div>{/if}
	</dl>
</article>

<style>
	article {
		padding: clamp(1rem, 3vw, 1.75rem);
		background: var(--raised);
		border: 1px solid var(--rule);
		border-radius: var(--r-2);
	}
	.shown-title {
		margin: 0.25rem 0 0.75rem;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: clamp(1.5rem, 3vw, 2rem);
		line-height: 1.15;
		overflow-wrap: anywhere;
	}
	dl {
		margin: 0;
	}
	dl > div {
		display: grid;
		grid-template-columns: 11rem minmax(0, 1fr);
		gap: 0 1.25rem;
		padding-block: 0.45rem;
		border-top: 1px solid var(--rule);
	}
	dt {
		color: var(--ink-3);
		font-size: 0.9rem;
	}
	dd {
		margin: 0;
		max-height: 12rem;
		overflow-y: auto;
		white-space: pre-line;
		overflow-wrap: anywhere;
	}
	.small {
		padding: 1rem;
		font-size: 0.925rem;
	}
	.small .shown-title {
		margin-bottom: 0.5rem;
		font-size: 1.25rem;
	}
	.small dl > div {
		grid-template-columns: minmax(0, 1fr);
		padding-block: 0.3rem;
	}
	.small dt {
		font-size: 0.8rem;
	}
	@media (max-width: 44rem) {
		dl > div {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
