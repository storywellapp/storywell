<script lang="ts">
	import type { PageProps } from './$types';
	import { goto, invalidateAll } from '$app/navigation';
	import Guest from '#lib/components/Guest.svelte';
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

{#if recoveryCode}
	<Guest title="You are in, {name.split(/\s+/)[0]}" label={data.site.name} icon="check" tone={3}>
		{#snippet words()}<p>One last thing. It takes a minute, and it matters if you ever lose this device.</p>{/snippet}
		<RecoveryCode code={recoveryCode} next="/account" />
	</Guest>
{:else if !data.valid}
	<Guest title="This link has ended" icon="lock" tone={2}>
		<p class="lede">An invitation works once, and for a few days. Ask the person who sent it for a new one.</p>
		<p><a class="btn quiet" href="/">Go to the archive</a></p>
	</Guest>
{:else if data.recover}
	<Guest title="Make a new passkey" label={data.site.name} icon="lock">
		{#snippet words()}<p>You will be able to sign in from this device with your face, fingerprint or screen lock.</p>{/snippet}
		<form onsubmit={join}>
			{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
			<button class="btn go" disabled={busy}>{busy ? 'Follow the prompt on your device' : 'Create my passkey'}</button>
		</form>
	</Guest>
{:else if data.viewer.signedIn}
	<Guest title="Accept this invitation" label={data.site.name} icon="people">
		{#snippet words()}<p>{data.label || `You have been invited to ${data.site.name}.`}</p>{/snippet}
		{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
		<button class="btn go" onclick={accept} disabled={busy}>Accept as {data.viewer.name}</button>
	</Guest>
{:else}
	<Guest title="Join {data.site.name}" icon="people">
		{#snippet words()}<p>{data.label || 'You have been invited.'}</p>{/snippet}
		<form onsubmit={join}>
			<div class="field">
				<label for="name">Your name</label>
				<input id="name" type="text" bind:value={name} required autocomplete="name" />
				<span class="hint">The stewards will see this.</span>
			</div>
			<p class="muted">There is no password. Your device will make a passkey: from then on you sign in with your face, your fingerprint or your screen lock.</p>
			{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
			<button class="btn go" disabled={busy}>{busy ? 'Follow the prompt on your device' : 'Create my passkey'}</button>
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
