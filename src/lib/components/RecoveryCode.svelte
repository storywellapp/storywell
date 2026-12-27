<script lang="ts">
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();
	let { code, next = '/desk' }: { code: string; next?: string } = $props();
	let saved = $state(false);
</script>

<h2>{t('Keep this recovery code')}</h2>
<p class="muted">
	{t('If you lose your phone or computer, this code is the way back in. It is shown once. Print it or keep it somewhere safe, away from your devices.')}
</p>
<p class="code">{code}</p>
<label class="check">
	<input type="checkbox" bind:checked={saved} />
	<span>{t('I have put this somewhere safe')}</span>
</label>
<!-- A fresh page, because this one still thinks nobody is signed in and the archive has no name. -->
<p><a class={['btn', { off: !saved }]} href={saved ? next : undefined} aria-disabled={!saved} data-sveltekit-reload>{t('Continue')}</a></p>

<style>
	h2 {
		margin-bottom: 0.6rem;
	}
	.check {
		margin-bottom: 1.25rem;
	}
	.code {
		padding: 1.4rem 1.25rem;
		font: 600 clamp(1.1rem, 3.6vw, 1.5rem) / 1.4 var(--mono);
		letter-spacing: 0.04em;
		text-align: center;
		max-width: none;
		overflow-wrap: anywhere;
		background: var(--tile-3);
		border-radius: var(--r-2);
	}
	.off {
		opacity: 0.45;
		pointer-events: none;
	}
</style>
