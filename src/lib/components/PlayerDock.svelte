<script lang="ts">
	import { dock } from '#lib/client/dock.svelte.ts';
	import { formatTime } from '#lib/shared/transcript.ts';
	import Icon from './Icon.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	const long = $derived(dock.length >= 3600);
</script>

<div hidden {@attach (node) => dock.hold(node as HTMLElement)}></div>
{#if dock.now}
	<section class="dock" aria-label={t('Now playing')}>
		<button class="play" type="button" onclick={() => dock.toggle()} aria-label={dock.playing ? t('Pause') : t('Play')}><Icon name={dock.playing ? 'pause' : 'play'} /></button>
		<a href={dock.now.href}>
			<strong lang={t.own(dock.now.title)}>{dock.now.title}</strong>
			<span lang={t.own(dock.now.line)}>{dock.now.line}</span>
		</a>
		<span class="time">{formatTime(dock.seconds * 1000, long)}</span>
		<button class="round" type="button" onclick={() => dock.seek(dock.seconds - 10)} aria-label={t('Back ten seconds')}><Icon name="back" /></button>
		<button class="round" type="button" onclick={() => dock.close()} aria-label={t('Close the player')}><Icon name="close" /></button>
		<input type="range" min="0" max={dock.length || 1} step="0.5" value={dock.seconds} style="--at: {dock.length ? (dock.seconds / dock.length) * 100 : 0}%" aria-label={t('Position in the recording')} aria-valuetext={formatTime(dock.seconds * 1000, long)} oninput={(event) => dock.seek(Number(event.currentTarget.value))} />
	</section>
{/if}

<style>
	.dock {
		position: fixed;
		z-index: 40;
		left: 50%;
		bottom: max(1rem, env(safe-area-inset-bottom));
		transform: translateX(-50%);
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto auto auto;
		align-items: center;
		gap: 0.75rem;
		width: min(40rem, calc(100vw - 1.5rem));
		padding: 0.6rem 0.75rem 0.7rem 0.6rem;
		color: var(--ground);
		background: var(--ink);
		border-radius: calc(var(--r-2) + 4px);
		box-shadow: var(--lift-2);
		animation: up 0.35s var(--ease) both;
		view-transition-name: dock;
	}
	@keyframes up {
		from {
			opacity: 0;
			transform: translate(-50%, 1.5rem);
		}
	}
	.play {
		display: grid;
		place-items: center;
		width: 2.9rem;
		height: 2.9rem;
		padding: 0;
		color: var(--on-accent);
		background: var(--accent);
		border: 0;
		border-radius: 50%;
		cursor: pointer;
	}
	a {
		display: grid;
		color: inherit;
		text-decoration: none;
		line-height: 1.3;
	}
	a > * {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	a span {
		font-size: 0.88rem;
		opacity: 0.75;
	}
	.time {
		font-size: 0.88rem;
		font-variant-numeric: tabular-nums;
		opacity: 0.75;
	}
	.round {
		width: 2.4rem;
		height: 2.4rem;
		color: inherit;
		background: transparent;
		border-color: color-mix(in oklab, var(--ground) 28%, transparent);
	}
	.round:hover {
		color: var(--ink);
		background: var(--ground);
	}
	input {
		grid-column: 1 / -1;
		appearance: none;
		width: 100%;
		height: 1rem;
		margin: -0.15rem 0 -0.35rem;
		background: linear-gradient(var(--accent), var(--accent)) no-repeat 0 50% / var(--at) 4px, linear-gradient(color-mix(in oklab, var(--ground) 25%, transparent), color-mix(in oklab, var(--ground) 25%, transparent)) no-repeat 0 50% / 100% 4px;
		cursor: pointer;
	}
	input::-webkit-slider-thumb {
		appearance: none;
		width: 0.95rem;
		height: 0.95rem;
		background: var(--ground);
		border-radius: 50%;
	}
	@media (max-width: 34rem) {
		.time {
			display: none;
		}
		.dock {
			grid-template-columns: auto minmax(0, 1fr) auto auto;
		}
	}
</style>
