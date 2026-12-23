<script lang="ts">
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import Mark from '#lib/components/Mark.svelte';
	import StartingChoice from '#lib/components/StartingChoice.svelte';
	import RecoveryCode from '#lib/components/RecoveryCode.svelte';
	import { createPasskey } from '#lib/client/passkey.ts';

	let { data }: PageProps = $props();
	let key = $derived(data.suggestedKey);
	let name = $state('');
	let archive = $state('');
	let collection = $state('');
	let forOthers = $state(false);
	let bringing = $state(false);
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
	// A new address can take a minute to reach all of Cloudflare's network. Until
	// then the page may arrive without its scripts, and the button would only
	// empty the form.
	let ready = $state(false);
	onMount(() => {
		ready = true;
	});
	let problem = $state('');
	let recoveryCode = $state('');
	let invitation = $state('');

	async function begin(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		problem = '';
		try {
			const result = await createPasskey<{ recoveryCode: string; invitation?: string }>('/auth/setup', {
				key,
				name,
				archive,
				collection,
				kind,
				review,
				forOthers: forOthers && !bringing,
				bringing,
				// So that dates in the Desk are the dates where you are.
				timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
			});
			invitation = result.invitation ?? '';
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
		{#if invitation}
			<h2>Send this invitation</h2>
			<p class="muted">
				It is for the person who will look after {collection}. It works once, for 14 days. When they have joined, open
				People in the Desk and make them the owner. If the link is lost, you can make another in Settings.
			</p>
			<CopyLink value={invitation} />
			<div class="own">
				<RecoveryCode code={recoveryCode} next="/desk/people" />
			</div>
		{:else}
			<RecoveryCode code={recoveryCode} next={bringing ? '/desk/bring-in' : undefined} />
		{/if}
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
				<span class="hint">The one you chose, or were given, when Storywell was installed.</span>
			</div>
			<div class="field">
				<label for="name">Your name</label>
				<input id="name" type="text" bind:value={name} required autocomplete="name" />
			</div>
			<label class="check">
				<input type="checkbox" bind:checked={bringing} />
				<span>I have a copy of an archive, and want to bring it back here. You will choose it in the next step.</span>
			</label>
			{#if !bringing}
			<label class="check">
				<input type="checkbox" bind:checked={forOthers} />
				<span>I am setting this up for someone else. You will own the archive until you hand it over, and you will not see inside the first collection. You will get an invitation to send to its first steward.</span>
			</label>
			<StartingChoice bind:kind bind:review askReview={!forOthers} />
			{/if}
			<div class="field">
				<label for="archive">Name of the archive</label>
				<input id="archive" type="text" bind:value={archive} required placeholder={example[0]} />
			</div>
			{#if !bringing}<div class="field">
				<label for="collection">First collection</label>
				<input id="collection" type="text" bind:value={collection} required placeholder={example[1]} />
				<span class="hint">One archive can hold many collections, each with its own stewards. You can add more later.</span>
			</div>{/if}
			{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
			<button class="btn" disabled={busy || !ready}>{busy ? 'Follow the prompt on your device' : 'Create my passkey'}</button>
			{#if !ready}
				<p class="notice late">
					This page has not finished loading. A new archive can take a minute to be ready everywhere. Wait a
					minute, then reload the page.
				</p>
			{/if}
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
		font-family: var(--title);
		font-weight: var(--title-weight);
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
	form .check {
		margin-bottom: 1.25rem;
	}
	.own {
		margin-top: 2.5rem;
	}
	/* Shown only if the scripts are still missing after five seconds. */
	.late {
		margin-top: 1.25rem;
		/* A delay, not a movement, so it also holds when motion is turned down. */
		animation: late 0s 5s both !important;
	}
	@keyframes late {
		from {
			visibility: hidden;
		}
		to {
			visibility: visible;
		}
	}
</style>
