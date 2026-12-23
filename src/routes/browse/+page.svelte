<script lang="ts">
	import type { PageProps } from './$types';
	import Browse from '#lib/components/Browse.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{t('Browse')} · {data.site.name}</title></svelte:head>

<div class="page">
	<header>
		<h1>{t('Browse')}</h1>
		<p class="muted">{t.n(data.found.total, '{n} item', '{n} items')}</p>
	</header>
	<Browse found={data.found} />
</div>

<style>
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.25rem 1.5rem;
		padding-block: clamp(1.75rem, 4vw, 3.25rem) clamp(1.25rem, 2.6vw, 2rem);
	}
	header p {
		margin: 0;
		font-size: 1.1rem;
	}
</style>
