<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import Guest from '#lib/components/Guest.svelte';
	import { usePasskey } from '#lib/client/passkey.ts';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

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

<svelte:head><title>{t('Sign in')}</title></svelte:head>

<Guest title={t('Sign in')} icon="lock">
	{#snippet words()}
		<p>{t('This is for the people who look after the archive, and for those they have invited. Visitors do not need an account.')}</p>
	{/snippet}
	{#if problem}<p class="notice" role="alert">{t(problem)}</p>{/if}
	<button class="btn go" onclick={signIn} disabled={busy}>{busy ? t('Follow the prompt on your device') : t('Sign in with your passkey')}</button>
	<p class="muted">{t('Your device will ask for your face, your fingerprint or your screen lock.')}</p>
	<div class="lost">
		<h2>{t('Lost your phone or computer?')}</h2>
		<p><T of="<a>Get back in with a code</a>. A recovery code or the archive’s safe key will do. If you have neither, ask a steward for a new link.">{#snippet a(words)}<a href="/recover">{words}</a>{/snippet}</T></p>
	</div>
</Guest>

<style>
	.go {
		width: 100%;
		min-height: 4rem;
		margin-bottom: 0.9rem;
		font-size: 1.15rem;
	}
	.lost {
		margin-top: clamp(2rem, 6vh, 3.5rem);
		padding: 1.25rem 1.4rem;
		background: var(--wash);
		border-radius: var(--r-2);
	}
	.lost h2 {
		margin-bottom: 0.4rem;
		font-size: calc(1.2rem * var(--title-size));
	}
	.lost p {
		margin: 0;
	}
</style>
