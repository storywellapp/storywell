<script lang="ts">
	import type { PageProps } from './$types';
	import { invited } from '#lib/shared/invited.ts';
	import { goto, invalidateAll } from '$app/navigation';
	import Guest from '#lib/components/Guest.svelte';
	import RecoveryCode from '#lib/components/RecoveryCode.svelte';
	import { createPasskey } from '#lib/client/passkey.ts';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	let name = $state('');
	let busy = $state(false);
	let problem = $state('');
	let recoveryCode = $state('');

	async function join(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		problem = '';
		try {
			const result = await createPasskey<{ recoveryCode: string | null }>('/auth/join', {
				token: data.token,
				name
			});
			await invalidateAll();
			if (result.recoveryCode) recoveryCode = result.recoveryCode;
			else await goto('/account');
		} catch (error) {
			problem = (error as Error).message;
		} finally {
			busy = false;
		}
	}

	async function accept() {
		busy = true;
		problem = '';
		const response = await fetch('/auth/join', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ step: 'accept', token: data.token })
		});
		busy = false;
		if (response.ok) {
			await invalidateAll();
			await goto('/account');
		} else {
			problem = t('That did not work. The link may have expired.');
		}
	}

	const known = $derived(invited(data.label));
</script>

{#snippet why()}{#if known}<T of={known.sentence} values={known.values} both />{:else if data.label}{data.label}{:else}<T of="You have been invited to {name}." values={{ name: data.site.name }} both />{/if}{/snippet}

<svelte:head><title>{t('Join {name}', { name: data.site.name })}</title></svelte:head>

{#if recoveryCode}
	<Guest title={t('You are in, {name}', { name: name.split(/\s+/)[0] })} label={data.site.name} icon="check" tone={3}>
		{#snippet words()}<p><T of="One last thing. It takes a minute, and it matters if you ever lose this device." both /></p>{/snippet}
		<RecoveryCode code={recoveryCode} next="/account" />
	</Guest>
{:else if !data.valid}
	<Guest title={t('This link has ended')} icon="lock" tone={2}>
		<p class="lede"><T of="An invitation works once, and for a few days. Ask the person who sent it for a new one." both /></p>
		<p><a class="btn quiet" href="/">{t('Go to the archive')}</a></p>
	</Guest>
{:else if data.recover}
	<Guest title={t('Make a new passkey')} label={data.site.name} icon="lock">
		{#snippet words()}<p><T of="You will be able to sign in from this device with your face, fingerprint or screen lock." both /></p>{/snippet}
		<form onsubmit={join}>
			{#if problem}<p class="notice" role="alert">{t(problem)}</p>{/if}
			<button class="btn go" disabled={busy}>{busy ? t('Follow the prompt on your device') : t('Create my passkey')}</button>
		</form>
	</Guest>
{:else if data.viewer.signedIn}
	<Guest title={t('Accept this invitation')} label={data.site.name} icon="people">
		{#snippet words()}<p>{@render why()}</p>{/snippet}
		{#if problem}<p class="notice" role="alert">{t(problem)}</p>{/if}
		<button class="btn go" onclick={accept} disabled={busy}>{t('Accept as {name}', { name: data.viewer.name })}</button>
	</Guest>
{:else}
	<Guest title={t('Join {name}', { name: data.site.name })} icon="people">
		{#snippet words()}<p>{@render why()}</p>{/snippet}
		<form onsubmit={join}>
			<div class="field">
				<label for="name">{t('Your name')}</label>
				<input id="name" type="text" bind:value={name} required autocomplete="name" />
				<span class="hint"><T of="The stewards will see this." both /></span>
			</div>
			<p class="muted"><T of="There is no password. Your device will make a passkey: from then on you sign in with your face, your fingerprint or your screen lock." both /></p>
			{#if problem}<p class="notice" role="alert">{t(problem)}</p>{/if}
			<button class="btn go" disabled={busy}>{busy ? t('Follow the prompt on your device') : t('Create my passkey')}</button>
		</form>
	</Guest>
{/if}

<style>
	.go {
		width: 100%;
		min-height: 3.6rem;
		font-size: 1.1rem;
	}
</style>
