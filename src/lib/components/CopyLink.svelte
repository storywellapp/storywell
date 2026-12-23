<script lang="ts">
	let { value, hint = 'This link is shown once. Send it by text or email.' }: { value: string; hint?: string } = $props();
	let copied = $state(false);

	async function copy() {
		await navigator.clipboard.writeText(value);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
</script>

<div class="link">
	<input type="text" readonly {value} aria-label="Link" onfocus={(event) => event.currentTarget.select()} />
	<button type="button" class="btn quiet" onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
</div>
{#if hint}<p class="label">{hint}</p>{/if}

<style>
	.link {
		display: flex;
		gap: 0.5rem;
		margin-block: 0.4rem;
	}
	input {
		font-family: var(--mono);
		font-size: 0.85rem;
	}
</style>
