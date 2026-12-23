<script lang="ts">
	import { FIELD_LIMIT } from '#lib/shared/import.ts';
	import { inGroups } from '#lib/shared/standard-fields.ts';

	/**
	 * The fields a collection has switched on, in the item editor. They sit under
	 * a few headings. A long group starts folded, and so does every group once there
	 * are many fields, so that a museum with thirty and a family with two both get a
	 * form they can take in.
	 */
	let {
		fields,
		suggest = [],
		settings = ''
	}: {
		fields: { id: string; standard: string; label: string; help: string; shown: number; value: string }[];
		/** The usual ones for this kind of collection, named when none is switched on yet. */
		suggest?: string[];
		settings?: string;
	} = $props();

	const LONG = 4;
	const MANY = 8;
	const groups = $derived(inGroups(fields));
	const filled = (list: { value: string }[]) => list.filter((field) => field.value).length;
</script>

{#if fields.length}
	<section class="ledger">
		<div class="margin label">More details</div>
		<div class="body fields">
			<p class="muted">All optional. Visitors can see these when they can see the item, except the ones marked for stewards only, which are never on a public page, in search or in a feed.</p>
			{#each groups as group (group.label)}
				<details open={groups.length === 1 || (fields.length <= MANY && group.fields.length < LONG)}>
					<summary><span class="name">{group.label}</span> <span class="muted">{filled(group.fields)} of {group.fields.length} filled in</span></summary>
					{#each group.fields as field (field.id)}
						<div class="field">
							<label for="own-{field.id}">{field.label}{#if !field.shown} <span class="only">Stewards only</span>{/if}</label>
							<textarea id="own-{field.id}" name="own_{field.id}" rows="1" maxlength={FIELD_LIMIT}>{field.value}</textarea>
							{#if field.help}<span class="hint">{field.help}</span>{/if}
						</div>
					{/each}
				</details>
			{/each}
		</div>
	</section>
{:else if suggest.length}
	<section class="ledger">
		<div class="margin label">More details</div>
		<div class="body fields">
			<p>There can be boxes here for anything else you record, such as {suggest.slice(0, 4).map((label) => label.toLowerCase()).join(', ')}. Each one can be open to visitors or private.</p>
			<p><a class="btn quiet" href={settings}>Choose the boxes to add</a></p>
		</div>
	</section>
{/if}

<style>
	.fields {
		max-width: 44rem;
	}
	details {
		border-top: 1px solid var(--rule);
	}
	details[open] {
		padding-bottom: 0.75rem;
	}
	summary {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.75rem;
		padding-block: 0.7rem;
		cursor: pointer;
		font-size: 0.93rem;
	}
	.name {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.2rem;
		text-decoration: underline;
		text-decoration-color: var(--rule-2);
		text-underline-offset: 0.18em;
	}
	.only {
		margin-left: 0.35rem;
		padding: 0.1rem 0.5rem;
		border-radius: 999px;
		background: var(--wash);
		color: var(--ink-2);
		font-size: 0.8rem;
		font-weight: 400;
	}
	textarea {
		min-height: 2.75rem;
		field-sizing: content;
	}
</style>
