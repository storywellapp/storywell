<script lang="ts">
	import { kindGroups } from '#lib/shared/starting-points.ts';

	/** Every kind of item, with the ones this collection is likeliest to need first. */
	let {
		id,
		name,
		value = $bindable(),
		collectionKind,
		none = ''
	}: { id: string; name?: string; value: string; collectionKind: string | undefined; none?: string } = $props();

	const groups = $derived(kindGroups(collectionKind));
</script>

<select {id} {name} bind:value>
	{#if none}<option value="">{none}</option>{/if}
	{#each groups as group (group.label)}
		<optgroup label={group.label}>
			{#each group.kinds as kind (kind.value)}<option value={kind.value}>{kind.label}</option>{/each}
		</optgroup>
	{/each}
</select>
