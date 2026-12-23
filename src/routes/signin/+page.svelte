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
		max-width: 28rem;
		margin-inline: auto;
		padding: clamp(3rem, 12vh, 7rem) 1.25rem;
	}
	h1 {
		margin-bottom: 0.75rem;
	}
	.small {
		font-size: 0.95rem;
	}
</style>
