<script lang="ts">
	import { kindLabel } from '#lib/shared/vocab.ts';

	let {
		thumb,
		title,
		kind,
		date = '',
		noted = false,
		shape = null
	}: { thumb: string | null; title: string; kind: string; date?: string; noted?: boolean; shape?: number | null } = $props();
</script>

{#if thumb}
	<!-- With its shape known, the picture's place is held, and nothing jumps when it arrives. -->
	<img src="/file/{thumb}/thumb" alt="" loading="lazy" decoding="async" style:width={shape ? `min(100%, ${(15 * shape).toFixed(2)}rem)` : null} style:aspect-ratio={shape ? `auto ${shape.toFixed(4)}` : null} />
{:else}
	<!-- With no image to show, the item stands as a catalog slip. -->
	<div class="slip" aria-hidden="true">
		<span class="label">{noted ? 'Has a note to read first' : kindLabel(kind)}</span>
		<span class="slip-title">{title}</span>
		{#if date}<span class="label">{date}</span>{/if}
	</div>
{/if}

<style>
	img {
		/* The edge follows the picture's own shape, so there is no empty frame beside a narrow one. */
		justify-self: start;
		width: auto;
		max-width: 100%;
		height: auto;
		max-height: 15rem;
		/* Pale pages need an edge to stand off the wall. */
		box-shadow: 0 0 0 1px var(--rule), 0 2px 6px rgb(0 0 0 / 6%);
	}
	.slip {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		aspect-ratio: 4 / 5;
		width: 100%;
		padding: 0.7rem 0.75rem;
		background: var(--raised);
		border: 1px solid var(--rule);
		overflow: hidden;
	}
	.slip-title {
		flex: 1;
		font-family: var(--serif);
		font-size: 1.02rem;
		line-height: 1.16;
		overflow: hidden;
	}
</style>
