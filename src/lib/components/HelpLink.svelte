<script lang="ts">
	let { topic, label = 'How this works' }: { topic: string; label?: string } = $props();
</script>

<a class="help" href="/desk/guide#{topic}"><span aria-hidden="true">?</span> {label}</a>

<style>
	.help {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.86rem;
		color: var(--ink-2);
		text-decoration: none;
		white-space: nowrap;
	}
	.help span {
		display: inline-grid;
		place-items: center;
		width: 1.15rem;
		height: 1.15rem;
		border: 1px solid var(--rule-2);
		border-radius: 50%;
		font-family: var(--mono);
		font-size: 0.7rem;
		line-height: 1;
	}
	.help:hover {
		color: var(--ink);
	}
	.help:hover span {
		border-color: var(--accent-text);
		color: var(--accent-text);
	}
</style>
