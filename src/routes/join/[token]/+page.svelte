<script lang="ts">
	import type { PageProps } from './$types';
	import { goto, invalidateAll } from '$app/navigation';
	import RecoveryCode from '#lib/components/RecoveryCode.svelte';
	import { createPasskey } from '#lib/client/passkey.ts';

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
			problem = 'That did not work. The link may have expired.';
		}
	}
</script>

<svelte:head><title>Join {data.site.name}</title></svelte:head>

<div class="wrap">
	{#if recoveryCode}
		<RecoveryCode code={recoveryCode} next="/account" />
	{:else if !data.valid}
		<h1>This link has ended</h1>
		<p class="muted">Links work once and expire after a few days. Ask a steward for a new one.</p>
	{:else if data.recover}
		<h1>Make a new passkey</h1>
		<p class="muted">This will let you sign in from this device.</p>
		<form onsubmit={join}>
			{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
			<button class="btn" disabled={busy}>{busy ? 'Follow the prompt on your device' : 'Create my passkey'}</button>
		</form>
	{:else if data.viewer.signedIn}
		<h1>Accept this invitation</h1>
		<p class="muted">{data.label || `You have been invited to ${data.site.name}.`}</p>
		{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
		<button class="btn" onclick={accept} disabled={busy}>Accept as {data.viewer.name}</button>
	{:else}
		<h1>Join {data.site.name}</h1>
		<p class="muted">{data.label || 'You have been invited.'} There is no password. You will make a passkey that uses your face, fingerprint or phone lock.</p>
		<form onsubmit={join}>
			<div class="field">
				<label for="name">Your name</label>
				<input id="name" type="text" bind:value={name} required autocomplete="name" />
				<span class="hint">Stewards will see this.</span>
			</div>
			{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
			<button class="btn" disabled={busy}>{busy ? 'Follow the prompt on your device' : 'Create my passkey'}</button>
		</form>
	{/if}
</div>

<style>
	.wrap {
		max-width: 28rem;
		margin-inline: auto;
		padding: clamp(3rem, 12vh, 7rem) 1.25rem;
	}
	h1 {
		margin-bottom: 0.75rem;
		font-size: clamp(2.25rem, 7vw, 3.25rem);
	}
	form {
		margin-top: 1.5rem;
	}
</style>
