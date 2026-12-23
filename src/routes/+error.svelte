<script lang="ts">
	import { page } from '$app/state';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();
</script>

<svelte:head><title>{page.status === 404 ? t('Not found') : t('Something went wrong')}</title></svelte:head>

<div class="page wrap">
	<p class="label">{page.status}</p>
	<h1>{page.status === 404 ? t('We could not find that.') : t('Something went wrong.')}</h1>
	<p class="lede">
		{#if page.status === 404}
			{t('It may have moved, or you may need to sign in to see it.')}
		{:else}
			{t(page.error?.message ?? '')}
		{/if}
	</p>
	<p class="row"><a class="btn" href="/">{t('Back to the archive')}</a> {#if page.status === 404}<a class="btn quiet" href="/search">{t('Search')}</a>{/if}</p>
</div>

<style>
	.wrap {
		padding-block: clamp(3rem, 12vh, 8rem);
	}
	h1 {
		margin: 0.5rem 0 1rem;
		font-size: calc(clamp(2.6rem, 8vw, 6rem) * var(--title-size));
	}
</style>
