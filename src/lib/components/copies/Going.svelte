<script lang="ts">
	/** How far a long piece of work is. It keeps the screen awake, because a sleeping computer stops. */
	import { onMount } from 'svelte';

	let { words, value, max }: { words: string; value: number; max: number } = $props();

	onMount(() => {
		let lock: { release(): Promise<void> } | null = null;
		const hold = () => {
			if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((held) => (lock = held), () => {});
		};
		const stay = (event: BeforeUnloadEvent) => event.preventDefault();
		hold();
		document.addEventListener('visibilitychange', hold);
		window.addEventListener('beforeunload', stay);
		return () => {
			lock?.release().catch(() => {});
			document.removeEventListener('visibilitychange', hold);
			window.removeEventListener('beforeunload', stay);
		};
	});
</script>

<div class="going">
	<progress {value} max={max || 1} aria-label={words}></progress>
	<p class="label" role="status">{words}</p>
	<p class="muted">Keep this page open until it is done. You can use other windows.</p>
</div>

<style>
	.going {
		margin-block: 1rem;
	}
	progress {
		display: block;
		width: min(100%, 28rem);
		height: 0.5rem;
		accent-color: var(--accent);
	}
	.label {
		margin: 0.5rem 0 0.2rem;
	}
</style>
