<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { IconName } from './Icon.svelte';
	import Icon from './Icon.svelte';

	/**
	 * A page for one thing to do: give something, join, sign in, read your own
	 * interview. The colored side names it and explains it, and stays in view.
	 */
	let {
		title,
		label = '',
		icon,
		tone = 1,
		wide = false,
		alone = false,
		top,
		words,
		children
	}: {
		title: string;
		label?: string;
		icon?: IconName;
		tone?: 1 | 2 | 3 | 4;
		/** More room for the work than for the words. */
		wide?: boolean;
		/** The page has no header of its own above it. */
		alone?: boolean;
		top?: Snippet;
		/** What it is and what happens next. */
		words?: Snippet;
		children: Snippet;
	} = $props();
</script>

<div class="guest" class:wide class:alone>
	<header style:--tone="var(--tile-{tone})">
		<div class="first">
			{@render top?.()}
			{#if icon}<span class="badge"><Icon name={icon} size={26} /></span>{/if}
		</div>
		<div>
			{#if label}<p class="label">{label}</p>{/if}
			<h1>{title}</h1>
			{#if words}<div class="words">{@render words()}</div>{/if}
		</div>
	</header>
	<div class="work">{@render children()}</div>
</div>

<style>
	.guest {
		display: grid;
		gap: 1.5rem;
		max-width: var(--page);
		margin: 0 auto;
		padding: 0.5rem var(--gutter) 4rem;
	}
	header {
		position: relative;
		overflow: hidden;
		display: grid;
		gap: clamp(1.5rem, 6vw, 3rem);
		padding: clamp(1.4rem, 5vw, 2.75rem);
		color: var(--ink);
		background: var(--tone);
		border-radius: var(--r-3);
		isolation: isolate;
	}
	/* Rings, as in a well. They widen once, when the page opens. */
	header::before {
		content: '';
		position: absolute;
		z-index: -1;
		right: -14rem;
		top: -14rem;
		width: 34rem;
		aspect-ratio: 1;
		border-radius: 50%;
		--ring: color-mix(in oklab, var(--ink) 9%, transparent);
		background: repeating-radial-gradient(circle, transparent 0 2.6rem, var(--ring) 2.62rem 2.75rem, transparent 2.77rem 3rem);
		mask: radial-gradient(circle, #000 60%, transparent 70%);
	}
	@media (prefers-reduced-motion: no-preference) {
		header::before {
			animation: widen 1.4s var(--ease) both;
		}
		.work {
			animation: rise 0.6s 0.1s var(--ease) both;
		}
	}
	@keyframes widen {
		from {
			opacity: 0;
			transform: scale(0.55);
		}
	}
	.first {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
	}
	.first:empty {
		display: none;
	}
	.badge {
		display: grid;
		place-items: center;
		width: 3.5rem;
		height: 3.5rem;
		color: var(--ground);
		background: var(--ink);
		border-radius: 50%;
	}
	.label {
		margin-bottom: 0.6rem;
		color: var(--ink-2);
	}
	h1 {
		margin: 0;
		font-size: calc(clamp(2.3rem, 5.2vw, 4.25rem) * var(--title-size));
		text-wrap: balance;
	}
	.words {
		max-width: 36rem;
		margin-top: 1.1rem;
		font-size: clamp(1.05rem, 1.4vw, 1.2rem);
		line-height: 1.5;
	}
	.words :global(p:last-child) {
		margin-bottom: 0;
	}
	.work {
		min-width: 0;
	}
	@media (min-width: 62rem) {
		.guest {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			gap: clamp(2rem, 5vw, 5rem);
			align-items: start;
			padding-bottom: 6rem;
		}
		.guest.wide {
			grid-template-columns: minmax(0, 5fr) minmax(0, 8fr);
		}
		header {
			--from: calc(var(--head) + 0.5rem);
			position: sticky;
			top: var(--from);
			min-height: min(44rem, calc(100svh - var(--from) - 1rem));
			align-content: space-between;
		}
		.wide h1 {
			font-size: calc(clamp(2.3rem, 3.9vw, 3.6rem) * var(--title-size));
		}
		.work {
			max-width: 42rem;
			padding-block: clamp(1rem, 4vh, 2.5rem);
		}
		.wide .work {
			max-width: none;
		}
		.alone {
			padding-top: 1rem;
		}
		.alone header {
			--from: 1rem;
			min-height: calc(100svh - 2rem);
		}
	}
</style>
