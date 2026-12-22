<script lang="ts">
	import type { PageProps } from './$types';
	import Mark from '#lib/components/Mark.svelte';
	import StartingChoice from '#lib/components/StartingChoice.svelte';
	import RecoveryCode from '#lib/components/RecoveryCode.svelte';
	import { createPasskey } from '#lib/client/passkey.ts';

	let { data }: PageProps = $props();
	let key = $derived(data.suggestedKey);
	let name = $state('');
	let archive = $state('');
	let collection = $state('');
	let kind = $state('');
	let review = $state('');
	const examples: Record<string, [string, string]> = {
		community: ['The Harbor Street Archive', 'Mill Workers’ Records'],
		museum: ['The Harbor Street Museum', 'The Permanent Collection'],
		'oral-history': ['Harbor Street Voices', 'Interviews, 2026'],
		artist: ['Ruth Allen, Photographs', 'Work since 1978'],
		family: ['The Allen Family Archive', 'Grandmother’s Albums']
	};
	const example = $derived(examples[kind] ?? examples.community);
	let busy = $state(false);
	let problem = $state('');
	let recoveryCode = $state('');

	async function begin(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		problem = '';
		try {
			const result = await createPasskey<{ recoveryCode: string }>('/auth/setup', {
				key,
				name,
				archive,
				collection,
				kind,
				review
			});
			recoveryCode = result.recoveryCode;
		} catch (error) {
			problem = (error as Error).message;
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Set up Storywell</title></svelte:head>

<div class="wrap">
	<p class="brand"><Mark size={22} /> Storywell</p>

	{#if recoveryCode}
		<RecoveryCode code={recoveryCode} />
	{:else if !data.hasKey}
		<h1>One step is missing</h1>
		<p class="muted">
			This installation has no setup key. Add a secret called <code>SETUP_KEY</code> in your Cloudflare
			dashboard, then reload this page.
		</p>
	{:else}
		<h1>Start your archive</h1>
		<p class="muted">
			There are no passwords here. You will make a passkey, which uses your face, fingerprint or phone lock,
			and it stays on your device.
		</p>
		<form onsubmit={begin}>
			<div class="field">
				<label for="key">Setup key</label>
				<input id="key" type="password" bind:value={key} required autocomplete="off" />
				<span class="hint">The one you chose when you installed Storywell.</span>
			</div>
			<div class="field">
				<label for="name">Your name</label>
				<input id="name" type="text" bind:value={name} required autocomplete="name" />
			</div>
			<StartingChoice bind:kind bind:review />
			<div class="field">
				<label for="archive">Name of the archive</label>
				<input id="archive" type="text" bind:value={archive} required placeholder={example[0]} />
			</div>
			<div class="field">
				<label for="collection">First collection</label>
				<input id="collection" type="text" bind:value={collection} required placeholder={example[1]} />
				<span class="hint">One archive can hold many collections, each with its own stewards. You can add more later.</span>
			</div>
			{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
			<button class="btn" disabled={busy}>{busy ? 'Follow the prompt on your device' : 'Create my passkey'}</button>
		</form>
	{/if}
</div>

<style>
	.wrap {
		max-width: 34rem;
		margin-inline: auto;
		padding: clamp(2rem, 8vh, 5rem) 1.25rem 4rem;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-family: var(--serif);
		font-size: 1.3rem;
		margin-bottom: 3rem;
	}
	.brand :global(svg) {
		color: var(--accent-text);
	}
	h1 {
		font-size: clamp(2.25rem, 7vw, 3.25rem);
		margin-bottom: 0.75rem;
	}
	form {
		margin-top: 2rem;
	}
</style>
