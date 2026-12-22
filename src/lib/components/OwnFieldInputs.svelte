<script lang="ts">
	/** The organization's own fields in the item editor, with the private ones marked. */
	let { fields }: { fields: { id: string; label: string; help: string; shown: number; value: string }[] } = $props();

	const groups = $derived(
		(
			[
				['Your own details', 'Visitors can see these when they can see the item.', fields.filter((field) => field.shown)],
				['Private details', 'Only stewards can see these. They are never on a public page, in search or in a feed.', fields.filter((field) => !field.shown)]
			] as const
		).filter(([, , list]) => list.length)
	);
</script>

{#each groups as [title, note, list] (title)}
	<section class="ledger">
		<div class="margin label">{title}</div>
		<div class="body fields">
			<p class="muted">{note}</p>
			{#each list as field (field.id)}
				<div class="field">
					<label for="own-{field.id}">{field.label}</label>
					<textarea id="own-{field.id}" name="own_{field.id}" rows="1" maxlength="2000">{field.value}</textarea>
					{#if field.help}<span class="hint">{field.help}</span>{/if}
				</div>
			{/each}
		</div>
	</section>
{/each}

<style>
	.fields {
		max-width: 44rem;
	}
	textarea {
		min-height: 2.75rem;
		field-sizing: content;
	}
</style>
