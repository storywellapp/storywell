<script lang="ts">
	import type { Snippet } from 'svelte';

	/** One part of a longer form, with its number. */
	let { n, title, children }: { n?: number; title: string; children: Snippet } = $props();
</script>

<fieldset>
	<legend>{#if n}<span class="n" aria-hidden="true">{n}</span>{/if}<h2>{title}</h2></legend>
	{@render children()}
</fieldset>

<style>
	fieldset {
		min-width: 0;
		margin: 0 0 clamp(2rem, 5vh, 3.25rem);
		padding: 0;
		border: 0;
	}
	legend {
		display: flex;
		align-items: center;
		gap: 0.85rem;
		width: 100%;
		margin-bottom: 1.1rem;
		padding: 0;
	}
	h2 {
		margin: 0;
		font-size: calc(clamp(1.4rem, 2.4vw, 1.75rem) * var(--title-size));
	}
	.n {
		display: grid;
		flex: none;
		place-items: center;
		width: 2.2rem;
		height: 2.2rem;
		font: 700 1.05rem/1 var(--sans);
		color: var(--ground);
		background: var(--ink);
		border-radius: 50%;
	}
</style>
