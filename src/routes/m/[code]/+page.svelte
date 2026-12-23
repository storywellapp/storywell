<script lang="ts">
	import type { PageProps } from './$types';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();
	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.site.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page gone">
	<p lang={t.own(data.collection?.title)} class="label">{data.collection?.title ?? data.site.name}</p>
	<h1>{data.retired ? t('This sign is out of date') : data.known ? t('This is not available right now') : t('We could not find this code')}</h1>
	<p class="lede">
		{#if data.retired}{t('The stewards have retired this marker.')}{:else if data.known}{t('What this code opens has been taken down, or is not public. The stewards may have withdrawn it at someone’s request.')}{:else}{t('Check that the whole code was scanned.')}{/if}
	</p>
	<p>{#if data.collection}<a class="btn" href="/c/{data.collection.slug}">{t('Visit {title}', { title: data.collection.title })}</a>{:else}<a class="btn" href="/">{t('Go to the archive')}</a>{/if}</p>
</div>

<style>
	.gone {
		max-width: 40rem;
		padding-block: 4rem;
	}
	h1 {
		margin: 0.5rem 0 1rem;
		font-size: clamp(2rem, 6vw, 3rem);
	}
</style>
