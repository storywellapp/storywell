<script lang="ts">
	import { tick } from 'svelte';
	import { ADDABLE, PART } from '#lib/exhibit/parts.ts';

	/** The gap between two parts of a room. Opening it offers what can go there. */
	let { onadd, open = $bindable(false), last = false }: { onadd: (kind: (typeof ADDABLE)[number]) => void; open?: boolean; last?: boolean } = $props();
	let button = $state<HTMLButtonElement>();
	let menu = $state<HTMLElement>();

	async function toggle(next: boolean) {
		open = next;
		await tick();
		(next ? menu?.querySelector('button') : button)?.focus();
	}
</script>

<svelte:window onkeydown={(event) => open && event.key === 'Escape' && toggle(false)} />

<div class="gap" class:open class:last>
	{#if open}
		<div class="menu" role="group" aria-label="What to add" bind:this={menu}>
			<div class="spread">
				<p class="label">What goes here?</p>
				<button type="button" class="link-btn" onclick={() => toggle(false)}>Never mind</button>
			</div>
			<ul class="plain">
				{#each ADDABLE as kind (kind)}
					<li>
						<button type="button" onclick={() => { open = false; onadd(kind); }}>
							<strong>{PART[kind].name}</strong>
							<span>{PART[kind].does}</span>
						</button>
					</li>
				{/each}
			</ul>
		</div>
	{:else}
		<button type="button" class="line" bind:this={button} onclick={() => toggle(true)}><span>{last ? 'Add to this room' : 'Add here'}</span></button>
	{/if}
</div>

<style>
	.line {
		display: flex;
		align-items: center;
		gap: 0.9rem;
		width: 100%;
		min-height: 2.75rem;
		padding: 0;
		font: inherit;
		font-size: 0.88rem;
		color: var(--ink-3);
		background: none;
		border: 0;
		cursor: pointer;
	}
	.line::before,
	.line::after {
		content: '';
		flex: 1;
		border-top: 1px dashed var(--rule);
	}
	.line:hover,
	.last .line {
		color: var(--ink);
	}
	.line:hover::before,
	.line:hover::after,
	.last .line::before,
	.last .line::after {
		border-color: var(--rule-2);
	}
	.menu {
		margin: 0.6rem 0;
		padding: 0.9rem 1rem 1rem;
		border: 1px solid var(--rule-2);
		background: var(--wash);
	}
	.menu .label {
		margin: 0;
	}
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr));
		gap: 0 1.25rem;
		margin-top: 0.25rem;
	}
	li button {
		display: grid;
		gap: 0.1rem;
		align-content: center;
		width: 100%;
		height: 100%;
		min-height: 3.6rem;
		padding: 0.6rem 0;
		font: inherit;
		text-align: left;
		color: inherit;
		background: none;
		border: 0;
		border-top: 1px solid var(--rule-2);
		cursor: pointer;
	}
	li button strong {
		font-weight: 500;
	}
	li button span {
		font-size: 0.88rem;
		line-height: 1.35;
		color: var(--ink-2);
	}
	li button:hover strong {
		color: var(--accent-text);
	}
</style>
