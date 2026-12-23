<script lang="ts">
	import { LOOKS, lookStyle, wholeLook, type LookKey } from '#lib/shared/looks.ts';

	/** One look, drawn small: its type, its colors and the way it lays pictures out. */
	let { look, on, choose }: { look: LookKey; on: boolean; choose: () => void } = $props();
	const whole = $derived(wholeLook({ look }));
	const blocks = $derived(
		{ rows: [3, 2, 2.4, 1.8, 2.6, 3], columns: [2, 2, 2, 2, 2, 2], squares: [2, 2, 2, 2, 2, 2] }[whole.pictures]
	);
</script>

<button type="button" class="card" aria-pressed={on} onclick={choose}>
	<span class="look mini" data-tone={whole.tone === 'dark' ? 'dark' : 'light'} style={lookStyle({ look })} aria-hidden="true">
		<span class="band"></span>
		<span class="aa">Aa</span>
		<span class="blocks {whole.pictures}">{#each blocks as wide, n (n)}<i style:flex-grow={wide} style:--tall="{[2.3, 1.5, 1.9, 1.4, 2.4, 1.7][n]}rem" class="t{(n % 4) + 1}"></i>{/each}</span>
	</span>
	<span class="name">{LOOKS[look].name}</span>
	<span class="line">{LOOKS[look].line}</span>
</button>

<style>
	.card {
		display: grid;
		align-content: start;
		gap: 0.15rem;
		padding: 0.4rem 0.4rem 0.8rem;
		font: inherit;
		color: inherit;
		text-align: left;
		background: none;
		border: 2px solid transparent;
		border-radius: calc(var(--r-2) + 0.3rem);
		cursor: pointer;
	}
	.card:hover {
		background: var(--wash);
	}
	.card[aria-pressed='true'] {
		border-color: var(--ink);
	}
	.mini {
		position: relative;
		display: grid;
		grid-template-columns: auto 1fr;
		align-items: center;
		gap: 0.9rem;
		height: 7rem;
		margin-bottom: 0.5rem;
		padding: 0.9rem 0 0 1rem;
		overflow: hidden;
		color: var(--ink);
		background: var(--ground);
		border-radius: 0.6rem;
		box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--ink) 16%, transparent);
	}
	.band {
		position: absolute;
		inset: 0 0 auto;
		height: 0.9rem;
		background: var(--accent);
	}
	.aa {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-stretch: var(--title-width);
		font-size: calc(2.9rem * var(--title-size));
		letter-spacing: var(--title-track);
		line-height: 1;
	}
	.blocks {
		display: flex;
		flex-wrap: wrap;
		align-content: center;
		gap: 4px;
		padding-right: 0.9rem;
	}
	.blocks i {
		flex: 1 1 26%;
		height: 1.8rem;
		border-radius: min(var(--r), 7px);
	}
	.squares i {
		aspect-ratio: 1;
		height: auto;
		flex: 0 1 calc(33% - 3px);
		max-width: 2.1rem;
	}
	.columns {
		align-items: start;
	}
	.columns i {
		height: var(--tall);
	}
	.t1 {
		background: var(--accent);
	}
	.t2 {
		background: var(--c2);
	}
	.t3 {
		background: var(--c3);
	}
	.t4 {
		background: var(--c4);
	}
	.name {
		padding-inline: 0.35rem;
		font-weight: 600;
		font-size: 1.05rem;
	}
	.line {
		padding-inline: 0.35rem;
		font-size: 0.92rem;
		line-height: 1.4;
		color: var(--ink-2);
	}
</style>
