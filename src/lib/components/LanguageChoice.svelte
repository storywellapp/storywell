<script lang="ts">
	/** The languages visitors may choose, each in its own name. Plain links, so that they work without JavaScript. */
	import { page } from '$app/state';
	import { translator } from '#lib/i18n/context.ts';
	import { LANGUAGE_NAMES } from '#lib/i18n/languages.ts';

	let { offered }: { offered: string[] } = $props();
	const t = translator();
	const to = (code: string) => {
		const query = new URLSearchParams(page.url.search);
		// A form that was just sent leaves its name in the address.
		for (const key of [...query.keys()]) if (key.startsWith('/')) query.delete(key);
		query.set('lang', code);
		return `?${query}`;
	};
</script>

{#if offered.length > 1}
	<nav class="languages" aria-label={t('Language')}>
		{#each offered as code (code)}
			<a href={to(code)} lang={code} hreflang={code} rel="nofollow" aria-current={code === t.lang ? 'true' : undefined} data-sveltekit-reload>{LANGUAGE_NAMES[code] ?? code}</a>
		{/each}
	</nav>
{/if}

<style>
	.languages {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1.1rem;
	}
	a {
		display: inline-flex;
		align-items: center;
		min-height: 2.75rem;
		font-weight: 500;
	}
	a[aria-current] {
		font-weight: 700;
		text-decoration: none;
	}
</style>
