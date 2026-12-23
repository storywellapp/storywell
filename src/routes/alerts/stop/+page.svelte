<script lang="ts">
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Stop these emails</title><meta name="robots" content="noindex" /></svelte:head>

<div class="page wrap">
	{#if form?.stopped}
		<h1>The emails have stopped</h1>
		<p>You will get no more alerts. To start again, sign in and open your account page.</p>
	{:else if data.works}
		<h1>Stop these emails?</h1>
		<p>You will get no more alerts from this archive. You stay a steward, and everything still waits in the Queue.</p>
		<form method="POST"><button class="btn">Stop the emails</button></form>
	{:else}
		<h1>This link no longer works</h1>
		<p>The address it was for has been changed or removed. If you still get emails, sign in and open <a href="/account#alerts">your account page</a>.</p>
	{/if}
</div>

<style>
	.wrap {
		padding-block: 3rem;
	}
	h1 {
		margin-bottom: 1.25rem;
	}
	p {
		max-width: 38rem;
		margin-bottom: 1.5rem;
	}
</style>
