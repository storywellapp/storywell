<script lang="ts">
	/**
	 * Tells WordPress and others where to ask when someone pastes this page's
	 * address. Used on public pages of collections that may be shown elsewhere.
	 */
	import { page } from '$app/state';
	let { on }: { on: boolean } = $props();
	const address = $derived(`${page.url.origin}/embed/oembed?url=${encodeURIComponent(page.url.origin + page.url.pathname)}`);
</script>

<svelte:head>
	{#if on}<link rel="alternate" type="application/json+oembed" href={address} />{/if}
</svelte:head>
