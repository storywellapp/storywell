<script lang="ts">
	import type { PageProps } from './$types';
	import Explore from '#lib/map/Explore.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{t('Map')} · {data.site.name}</title></svelte:head>

{#key data.collection.slug}
	<Explore {data} heading={t('Map')} maps={data.maps} />
{/key}
