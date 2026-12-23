<script lang="ts">
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import Guest from '#lib/components/Guest.svelte';
	import Mark from '#lib/components/Mark.svelte';
	import Part from '#lib/components/Part.svelte';
	import StartingChoice from '#lib/components/StartingChoice.svelte';
	import RecoveryCode from '#lib/components/RecoveryCode.svelte';
	import { createPasskey } from '#lib/client/passkey.ts';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	let key = $derived(data.suggestedKey);
	let name = $state('');
	let archive = $state('');
	let collection = $state('');
	let way = $state<'new' | 'others' | 'back'>('new');
	const forOthers = $derived(way === 'others');
	const bringing = $derived(way === 'back');
	let kind = $state('');
	let review = $state('');
	const examples: Record<string, [string, string]> = {
		community: [t('The Harbor Street Archive'), t('Mill Workers’ Records')],
		museum: [t('The Harbor Street Museum'), t('The Permanent Collection')],
		'oral-history': [t('Harbor Street Voices'), t('Interviews, 2026')],
		artist: [t('Ruth Allen, Photographs'), t('Work since 1978')],
		family: [t('The Allen Family Archive'), t('Grandmother’s Albums')]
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
				forOthers,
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

<svelte:head><title>{t('Set up Storywell')}</title></svelte:head>

{#snippet brand()}<p class="brand"><Mark size={26} /> {t('Storywell')}</p>{/snippet}

{#if recoveryCode}
	<Guest title={t('Your archive is ready')} label={archive} tone={3} alone top={brand}>
		{#snippet words()}<p>{invitation ? t('Two things to do before you go on.') : t('One thing to do before you go in.')}</p>{/snippet}
		{#if invitation}
			<Part n={1} title={t('Send this invitation')}>
				<p class="muted">
					{t('It is for the person who will look after {collection}. It works once, for 14 days. When they have joined, open People in the Desk and make them the owner. If the link is lost, you can make another in Settings.', { collection })}
				</p>
				<CopyLink value={invitation} />
			</Part>
			<RecoveryCode code={recoveryCode} next="/desk/people" />
		{:else}
			<RecoveryCode code={recoveryCode} next={bringing ? '/desk/bring-in' : undefined} />
		{/if}
	</Guest>
{:else if !data.hasKey}
	<Guest title={t('One step is missing')} tone={2} alone top={brand}>
		<p class="lede">{t('This installation has no setup key.')}</p>
		<p><T of="Add a secret called <code>SETUP_KEY</code> in your Cloudflare dashboard, then reload this page.">{#snippet code(words)}<code>{words}</code>{/snippet}</T></p>
	</Guest>
{:else}
	<Guest title={t('Start your archive')} tone={1} alone top={brand}>
		{#snippet words()}
			<p>{t('A few questions to begin with. You can change any of the answers later.')}</p>
		{/snippet}
		<form onsubmit={begin}>
			<Part n={1} title={t('You')}>
				<div class="field">
					<label for="key">{t('Setup key')}</label>
					<input id="key" type="password" bind:value={key} required autocomplete="off" />
					<span class="hint">{t('The one you chose, or were given, when Storywell was installed.')}</span>
				</div>
				<div class="field">
					<label for="name">{t('Your name')}</label>
					<input id="name" type="text" bind:value={name} required autocomplete="name" />
				</div>
			</Part>

			<Part n={2} title={t('What would you like to do?')}>
				<label class="option"><input type="radio" name="way" value="new" bind:group={way} /><span><strong>{t('Start a new archive')}</strong><span class="muted">{t('You will look after it.')}</span></span></label>
				<label class="option"><input type="radio" name="way" value="others" bind:group={way} /><span><strong>{t('Set one up for someone else')}</strong><span class="muted">{t('You own the archive until you hand it over, and you do not see inside the first collection. You get an invitation to send to the person who will look after it.')}</span></span></label>
				<label class="option"><input type="radio" name="way" value="back" bind:group={way} /><span><strong>{t('Bring back an archive from a copy')}</strong><span class="muted">{t('You choose the folder or ZIP in the next step.')}</span></span></label>
			</Part>

			{#if !bringing}
				<Part n={3} title={t('What will it hold?')}>
					<StartingChoice bind:kind bind:review askReview={!forOthers} legend="" />
				</Part>
			{/if}

			<Part n={bringing ? 3 : 4} title={t('What is it called?')}>
				<div class="field">
					<label for="archive">{t('Name of the archive')}</label>
					<input id="archive" type="text" bind:value={archive} required placeholder={example[0]} />
				</div>
				{#if !bringing}<div class="field">
					<label for="collection">{t('First collection')}</label>
					<input id="collection" type="text" bind:value={collection} required placeholder={example[1]} />
					<span class="hint">{t('One archive can hold many collections, each with its own stewards. You can add more later.')}</span>
				</div>{/if}
			</Part>

			<Part n={bringing ? 4 : 5} title={t('Your passkey')}>
				<p class="muted">{t('There is no password. Your device makes a passkey, and from then on you sign in with your face, your fingerprint or your screen lock.')}</p>
				{#if problem}<p class="notice" role="alert">{t(problem)}</p>{/if}
				<button class="btn bright go" disabled={busy || !ready}>{busy ? t('Follow the prompt on your device') : t('Create my passkey')}</button>
				{#if !ready}
					<p class="notice late">
						{t('This page has not finished loading. A new archive can take a minute to be ready everywhere. Wait a minute, then reload the page.')}
					</p>
				{/if}
			</Part>
		</form>
	</Guest>
{/if}

<style>
	.brand {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		margin: 0;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.5rem;
	}
	.go {
		width: 100%;
		min-height: 3.75rem;
		font-size: 1.12rem;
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
