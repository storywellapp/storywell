<script lang="ts">
	import { LAYOUT_NAME } from '#lib/exhibit/parts.ts';
	import { LAYOUTS, type ExhibitBlockKind } from '#lib/exhibit/types.ts';
	import LayoutPicture from './LayoutPicture.svelte';

	let { kind, value = $bindable(), name }: { kind: ExhibitBlockKind; value: string; name: string } = $props();
	const names = $derived(LAYOUT_NAME[kind] as Record<string, string>);
</script>

{#if LAYOUTS[kind].length > 1}
	<fieldset>
		<legend class="field-label">How it is laid out</legend>
		<div class="choices">
			{#each LAYOUTS[kind] as layout (layout)}
				<label>
					<input class="visually-hidden" type="radio" {name} value={layout} bind:group={value} />
					<LayoutPicture shape="{kind}/{layout}" />
					<span>{names[layout]}</span>
				</label>
			{/each}
		</div>
	</fieldset>
{/if}

<style>
	fieldset {
		margin: 0.9rem 0 0;
		padding: 0;
		border: 0;
	}
	legend {
		margin-bottom: 0.4rem;
		font-size: 0.95rem;
		font-weight: 500;
	}
	.choices {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr));
		gap: 0.75rem;
		max-width: 36rem;
	}
	label {
		position: relative;
		display: grid;
		align-content: start;
		gap: 0.35rem;
		padding: 0.35rem;
		border: 1px solid transparent;
		font-size: 0.86rem;
		line-height: 1.3;
		color: var(--ink-2);
		cursor: pointer;
	}
	label:hover {
		border-color: var(--rule-2);
	}
	label:has(:checked) {
		border-color: var(--accent-text);
		box-shadow: inset 0 0 0 1px var(--accent-text);
		color: var(--ink);
	}
	label:has(:focus-visible) {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
	}
</style>
