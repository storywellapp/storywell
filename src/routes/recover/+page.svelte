<script lang="ts">
	import type { PageProps } from './$types';
	import Guest from '#lib/components/Guest.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { form }: PageProps = $props();
</script>

<svelte:head><title>{t('Get back in')}</title></svelte:head>

<Guest title={t('Get back in')} icon="lock" tone={2}>
	{#snippet words()}<p>{t('Type your code. After that you make a new passkey on this device, and sign in with it from then on.')}</p>{/snippet}
	<form method="POST">
		<div class="field">
			<label for="code">{t('Code')}</label>
			<input id="code" class="code" name="code" type="text" required autocomplete="off" autocapitalize="characters" spellcheck="false" />
		</div>
		{#if form?.problem}<p class="notice" role="alert">{t(form.problem)}</p>{/if}
		<button class="btn go">{t('Continue')}</button>
	</form>
	<h2>{t('Which code do I have?')}</h2>
	<div class="kinds">
		<div><h3>{t('A recovery code')}</h3><p>{t('It belongs to one person, who was shown it when they made their account. It lets them in at once.')}</p></div>
		<div><h3>{t('A safe key')}</h3><p>{t('It begins with SAFE and belongs to the organization. With it, a new person can take over when the people before them have gone. That takes three days, so that a steward who is still here can say no.')}</p></div>
	</div>
</Guest>

<style>
	.code {
		min-height: 3.6rem;
		font: 600 1.2rem var(--mono);
		letter-spacing: 0.03em;
	}
	.go {
		width: 100%;
		min-height: 3.6rem;
		font-size: 1.1rem;
	}
	h2 {
		margin: clamp(2rem, 6vh, 3.25rem) 0 1rem;
		font-size: calc(1.4rem * var(--title-size));
	}
	h3 {
		margin-bottom: 0.35rem;
		font-size: 1.05rem;
	}
	.kinds {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
		gap: 0.75rem;
	}
	.kinds > div {
		padding: 1.25rem 1.4rem;
		background: var(--wash);
		border-radius: var(--r-2);
	}
	.kinds p {
		margin: 0;
	}
</style>
