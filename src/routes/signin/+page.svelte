<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { usePasskey } from '#lib/client/passkey.ts';

	let busy = $state(false);
	let problem = $state('');

	async function signIn() {
		busy = true;
		problem = '';
		try {
			await usePasskey('signin');
			await invalidateAll();
			const next = page.url.searchParams.get('next');
			await goto(next?.startsWith('/') && !next.startsWith('//') ? next : '/desk');
		} catch (error) {
			problem = (error as Error).message;
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Sign in</title></svelte:head>

<div class="wrap">
	<h1>Sign in</h1>
	<p class="muted">Visitors do not need an account. This is for stewards, contributors and people in a circle.</p>
	{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
	<p><button class="btn" onclick={signIn} disabled={busy}>{busy ? 'Follow the prompt on your device' : 'Sign in with your passkey'}</button></p>
	<p class="muted small">
		Lost your device, or holding the archive’s safe key? <a href="/recover">Get back in</a> with a code, or ask a steward for a new link.
	</p>
</div>

<style>
	.wrap {
		max-width: 32rem;
		margin: clamp(1.5rem, 9vh, 6rem) auto clamp(3rem, 10vh, 7rem);
		padding: clamp(1.75rem, 5vw, 3.25rem);
		background: var(--wash);
		border-radius: var(--r-3);
	}
	h1 {
		margin-bottom: 1rem;
	}
	.btn {
		width: 100%;
		min-height: 3.6rem;
		margin-top: 0.5rem;
		font-size: 1.1rem;
	}
	.small {
		margin-bottom: 0;
		font-size: 0.97rem;
	}
	@media (max-width: 34rem) {
		.wrap {
			margin-inline: 1rem;
		}
	}
</style>
