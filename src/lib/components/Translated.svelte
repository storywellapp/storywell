<script lang="ts">
	/** Under a title: these words are a translation, and here is what was written. Plain links, so that they work without JavaScript. */
	import { page } from '$app/state';
	import { translator } from '#lib/i18n/context.ts';
	import { languageName } from '#lib/i18n/languages.ts';

	/** `of` are the words it stands under. `from` is the language of the record, when it has one of its own. */
	let { of, from = '' }: { of: (string | undefined)[]; from?: string } = $props();
	const t = translator();
	const asWritten = $derived(page.url.searchParams.get('words') === 'original');
	const some = $derived(of.some((words) => words && page.data.translated?.includes(words)));
	const written = $derived(from || page.data.site?.languages.own || 'en');
	const to = (original: boolean) => {
		const query = new URLSearchParams(page.url.search);
		if (original) query.set('words', 'original');
		else query.delete('words');
		return `?${query}`;
	};
</script>

{#if asWritten && t.lang !== written}
	<p class="translated"><a href={to(false)} rel="nofollow">{t('See the translation')}</a></p>
{:else if some}
	<p class="translated">{t('Translated by the archive from {language}.', { language: languageName(written, t.lang) })} <a href={to(true)} rel="nofollow">{t('See the original')}</a></p>
{/if}

<style>
	.translated {
		margin-top: 0.75rem;
		font-size: 0.9375rem;
		opacity: 0.85;
	}
	a {
		display: inline-block;
		padding-block: 0.35rem;
	}
</style>
