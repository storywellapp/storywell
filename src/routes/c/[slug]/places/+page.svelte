<script lang="ts">
	import type { PageProps } from './$types';
	import Explore from '#lib/map/Explore.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{t('Places')} · {data.collection.title}</title></svelte:head>

<Explore {data} heading={t('Places')} />
