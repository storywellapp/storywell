<script lang="ts">
	import type { PageProps } from './$types';
	import ExhibitCovers from '#lib/components/ExhibitCovers.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{t('Exhibits')} · {data.site.name}</title></svelte:head>

<div class="page">
	<header><h1>{t('Exhibits')}</h1></header>
	{#if data.exhibits.length}<ExhibitCovers exhibits={data.exhibits} lead />{:else}<p class="muted">{t('There are no exhibits here yet.')}</p>{/if}
</div>

<style>
	header {
		padding-block: clamp(1.75rem, 4vw, 3.25rem) clamp(1.25rem, 2.6vw, 2rem);
	}
</style>
