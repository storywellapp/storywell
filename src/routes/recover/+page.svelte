<script lang="ts">
	import type { PageProps } from './$types';
	let { form }: PageProps = $props();
</script>

<svelte:head><title>Get back in</title></svelte:head>

<div class="wrap">
	<h1>Get back in</h1>
	<p class="muted">Enter your own recovery code, or the code on the archive’s safe key sheet. You will then make a passkey on this device.</p>
	<form method="POST">
		<div class="field">
			<label for="code">Code</label>
			<input id="code" name="code" type="text" required autocomplete="off" />
		</div>
		{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}
		<button class="btn">Continue</button>
	</form>
	<h2>Which code do I have?</h2>
	<p>A <strong>recovery code</strong> belongs to one person. They got it when they made their account, and it lets them in at once.</p>
	<p>A <strong>safe key</strong> begins with SAFE and belongs to the organization. It lets a new person look after the archive when the people before them have gone. It takes three days, so that a steward who is still here can say no.</p>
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
	h2 {
		font-size: 1.2rem;
		margin-top: 2.5rem;
	}
</style>
