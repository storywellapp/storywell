<script lang="ts">
	import { translator } from '#lib/i18n/context.ts';
	import { CERTAINTY } from '#lib/shared/vocab.ts';

	const t = translator();

	/** How sure the stewards are, in words, with three bars that fill up as they grow surer. */
	let { certainty, meaning = false }: { certainty: string; meaning?: boolean } = $props();
	const found = $derived(CERTAINTY.find(([key]) => key === certainty));
	const full = $derived(({ established: 3, likely: 2, uncertain: 1 } as Record<string, number>)[certainty] ?? 0);
</script>

<span class={['sure', { split: certainty === 'disputed' }]}>
	<span class="bars" aria-hidden="true">{#each [1, 2, 3] as n (n)}<i class={{ on: n <= full }}></i>{/each}</span>
	<strong>{t(found?.[1] ?? '')}</strong>
	{#if meaning}<span class="muted">{t(found?.[2] ?? '')}</span>{/if}
</span>

<style>
	.sure {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem 0.6rem;
	}
	.bars {
		display: inline-flex;
		align-items: flex-end;
		gap: 3px;
	}
	i {
		width: 6px;
		height: 0.6rem;
		border-radius: 2px;
		box-shadow: inset 0 0 0 1.5px var(--accent-text);
	}
	i:nth-child(2) {
		height: 0.85rem;
	}
	i:nth-child(3) {
		height: 1.1rem;
	}
	i.on {
		background: var(--accent-text);
	}
	/* Records that disagree: two bars that pull apart. */
	.split i {
		height: 0.85rem;
		background: var(--accent-text);
	}
	.split i:nth-child(2) {
		opacity: 0;
	}
	strong {
		font-weight: 700;
	}
</style>
