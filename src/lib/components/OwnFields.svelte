<script lang="ts">
	import { enhance } from '#lib/client/forms.ts';
	import { confirmFirst } from '#lib/client/confirm.ts';
	import { MOST_FIELDS } from '#lib/shared/import.ts';
	import { inGroups, STANDARD_FIELDS } from '#lib/shared/standard-fields.ts';
	import type { SuggestedField } from '#lib/shared/starting-points.ts';

	/** Settings for the facts an organization keeps that Storywell has no box for. */
	interface Field {
		id: string;
		key: string;
		standard: string;
		label: string;
		help: string;
		shown: number;
		uses: number;
		asked_at: number | null;
		revision: number;
		asker: string | null;
		askedByMe: boolean;
		waiting: { id: string; accession: string; title: string; value: string }[];
	}
	let {
		collectionId,
		fields,
		suggested,
		secondReview
	}: { collectionId: string; fields: Field[]; suggested: SuggestedField[]; secondReview: boolean } = $props();

	const taken = $derived(fields.flatMap((field) => [field.key, field.standard]));
	const library = $derived(inGroups(STANDARD_FIELDS.filter((field) => !taken.includes(field.key)).map((field) => ({ ...field, standard: field.key }))));
	const left = $derived(suggested.filter((field) => !taken.includes(field.key)));
	const items = (n: number) => (n === 1 ? '1 item' : `${n} items`);
	let problem = $state('');
	const keep = () => ({ update }: { update: (options: { reset: boolean }) => Promise<void> }) => update({ reset: false });
</script>

{#snippet whoSees(id: string, shown: boolean)}
	<fieldset>
		<legend>Who can see it?</legend>
		<label class="check"><input type="radio" name="shown" value="0" checked={!shown} /> <span>Only the people who run the archive</span></label>
		<label class="check"><input type="radio" name="shown" value="1" checked={shown} /> <span>Visitors can see this</span></label>
	</fieldset>
{/snippet}

<p class="muted">Add a box for anything you record that is not already on the item page. Pick from the details that museums, libraries and artists use most, or make up your own. Each box says who can see it.</p>

{#if problem}<p class="notice" role="alert">{problem}</p>{/if}

{#if fields.length}
	<ul class="rows">
		{#each fields as field, index (field.id)}
			<li id="field-{field.id}">
				<div class="line">
					<div>
						<span class="name">{field.label}</span>
						<span class="label">{field.shown ? 'Visitors can see this' : 'Only the people who run the archive'} · {field.uses ? `filled in on ${items(field.uses)}` : 'not used yet'}</span>
					</div>
					<form method="POST" action="?/moveField" {@attach enhance(keep)} class="move">
						<input type="hidden" name="field" value={field.id} />
						<button class="btn quiet" name="by" value="up" disabled={index === 0} aria-label="Move {field.label} up">Up</button>
						<button class="btn quiet" name="by" value="down" disabled={index === fields.length - 1} aria-label="Move {field.label} down">Down</button>
					</form>
				</div>

				{#if field.asked_at}
					<div class="notice">
						<p>
							{field.askedByMe ? 'You asked' : `${field.asker ?? 'A steward'} asked`} to let visitors see this. It would show what is written on {items(field.uses)}, so a second steward needs to read it and agree. It stays private until then.
						</p>
						<details>
							<summary>Read what would be shown</summary>
							<ul class="plain values">
								{#each field.waiting as row (row.id)}
									<li><a href="/desk/items/{row.id}">{row.accession}</a> <span class="muted">{row.title}:</span> {row.value}</li>
								{/each}
								{#if field.uses > field.waiting.length}<li class="muted">And {items(field.uses - field.waiting.length)} more.</li>{/if}
							</ul>
						</details>
						{#if !field.askedByMe || !secondReview}
							<!-- An ordinary form, so if the words changed the page comes back with the new ones. -->
							<form method="POST" action="?/agreeField#field-{field.id}">
								<input type="hidden" name="field" value={field.id} />
								<input type="hidden" name="seen" value={field.revision} />
								<button class="btn">Agree, and show it to visitors</button>
							</form>
						{/if}
					</div>
				{/if}

				<details>
					<summary>Change {field.label}</summary>
					<form method="POST" action="?/saveField" {@attach enhance(keep)}>
						<input type="hidden" name="field" value={field.id} />
						<div class="field"><label for="label-{field.id}">Name</label><input id="label-{field.id}" name="label" type="text" value={field.label} maxlength="60" required /></div>
						<div class="field"><label for="help-{field.id}">Help for whoever fills it in <span class="muted">(optional)</span></label><input id="help-{field.id}" name="help" type="text" value={field.help} maxlength="200" /></div>
						{@render whoSees(field.id, field.shown === 1 || field.asked_at !== null)}
						{#if !field.shown && field.uses && secondReview}<p class="hint">Showing this to visitors takes a second steward, because words written in private would become public. Hiding a field takes one person and happens at once.</p>{/if}
						<button class="btn quiet">Save {field.label}</button>
					</form>
					<form method="POST" action="?/removeField" {@attach enhance(confirmFirst((message) => (problem = message), () => field.uses > 0))} class="remove">
						<input type="hidden" name="field" value={field.id} />
						<p class="hint">
							{field.uses ? `Removing this deletes what is written in it on ${items(field.uses)}. It cannot be undone, so you will be asked for your passkey.` : 'Nothing is written in this yet, so removing it loses nothing.'}
						</p>
						<button class="btn danger">Remove {field.label}</button>
					</form>
				</details>
			</li>
		{/each}
	</ul>
{/if}

{#if left.length}
	<details open={fields.length === 0} class="add">
		<summary>{fields.length ? 'Add more of the usual ones' : 'Start with the usual ones'}</summary>
		<form method="POST" action="?/suggestedFields" {@attach enhance()}>
			<input type="hidden" name="collection" value={collectionId} />
			{#each left as field (field.key)}
				<label class="check">
					<input type="checkbox" name="suggest" value={field.key} checked={fields.length === 0} />
					<span><strong>{field.label}.</strong> <span class="muted">{field.shown ? 'Visitors can see this.' : 'Private.'} {field.help}</span></span>
				</label>
			{/each}
			<p><button class="btn quiet">Add the ticked fields</button></p>
		</form>
	</details>
{/if}

{#if library.length}
	<details class="add">
		<summary>Add standard fields</summary>
		<form method="POST" action="?/standardFields" {@attach enhance()}>
			<input type="hidden" name="collection" value={collectionId} />
			<p class="muted">Tick what you need, now or later. Libraries and other programs know what these mean, so they travel well. They do not count toward your {MOST_FIELDS} own fields.</p>
			{#each library as group (group.label)}
				<fieldset class="group">
					<legend>{group.label}</legend>
					{#each group.fields as field (field.key)}
						<label class="check">
							<input type="checkbox" name="standard" value={field.key} />
							<span><strong>{field.label}.</strong> <span class="muted">{field.shown ? 'Visitors can see this.' : 'Private.'} {field.help}</span></span>
						</label>
					{/each}
				</fieldset>
			{/each}
			<p><button class="btn quiet">Add the ticked fields</button></p>
		</form>
	</details>
{/if}

<details class="add">
	<summary>Add a field of your own</summary>
	<form method="POST" action="?/addField" {@attach enhance()}>
		<input type="hidden" name="collection" value={collectionId} />
		<div class="field"><label for="new-field">Name</label><input id="new-field" name="label" type="text" maxlength="60" required /></div>
		<div class="field"><label for="new-field-help">Help for whoever fills it in <span class="muted">(optional)</span></label><input id="new-field-help" name="help" type="text" maxlength="200" /></div>
		{@render whoSees('new', false)}
		<button class="btn quiet">Add the field</button>
	</form>
</details>

<style>
	.rows {
		margin-block: 1rem 0.5rem;
	}
	.line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 1rem;
	}
	.line > div {
		display: grid;
		gap: 0.15rem;
	}
	.name {
		font-weight: 500;
	}
	.move {
		display: flex;
		gap: 0.4rem;
	}
	.move .btn {
		padding-inline: 0.7rem;
		font-size: 0.93rem;
	}
	summary {
		display: flex;
		align-items: center;
		min-height: 2.75rem;
		cursor: pointer;
		text-decoration: underline;
		text-decoration-color: var(--rule-2);
		text-underline-offset: 0.18em;
	}
	details > form {
		padding-block: 0.4rem 0.8rem;
	}
	.remove {
		margin-top: 0.5rem;
		padding-top: 0.8rem;
		border-top: 1px solid var(--rule);
	}
	fieldset {
		margin: 0 0 0.9rem;
		padding: 0;
		border: 0;
	}
	legend {
		padding: 0;
		font-size: 0.95rem;
		font-weight: 500;
	}
	.group {
		margin-top: 1.25rem;
	}
	.group legend {
		margin-bottom: 0.25rem;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.2rem;
	}
	.hint {
		font-size: 0.875rem;
		color: var(--ink-3);
	}
	.notice {
		margin-block: 0.6rem;
	}
	.values {
		max-height: 18rem;
		overflow: auto;
		margin-bottom: 0.75rem;
	}
	.values li {
		padding-block: 0.25rem;
		overflow-wrap: anywhere;
	}
	.add {
		margin-top: 0.25rem;
	}
</style>
