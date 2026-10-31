<script lang="ts">
	import type { PageProps } from './$types';
	let { form }: PageProps = $props();
</script>

<svelte:head><title>Use a recovery code</title></svelte:head>

<div class="wrap">
	<h1>Get back in</h1>
	<p class="muted">Enter the recovery code you saved. You will then make a new passkey on this device.</p>
	<form method="POST">
		<div class="field">
			<label for="code">Recovery code</label>
			<input id="code" name="code" type="text" required autocomplete="off" />
		</div>
		{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}
		<button class="btn">Continue</button>
	</form>
</div>

<style>
	.wrap {
		max-width: 28rem;
		margin-inline: auto;
		padding: clamp(3rem, 12vh, 7rem) 1.25rem;
	}
	h1 {
		margin-bottom: 0.75rem;
	}
</style>
