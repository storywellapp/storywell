<script lang="ts">
	/** One picture at a stop, with its words, and with anything to read first in front of it. */
	import type { StopPicture } from '#lib/server/tours.ts';
	import { failed } from './failed.ts';
	import { pictureUrl } from './files.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { picture, src = (url) => url, small = false }: { picture: StopPicture; src?: (url: string) => string; small?: boolean } = $props();
	let missing = $state(false);
</script>

{#snippet itself()}
	{#if missing}
		<p class="missing">{t('This picture could not be loaded. {alt}', { alt: picture.image.alt })}</p>
	{:else}
		<img src={src(pictureUrl(picture.image.id))} alt={picture.image.alt} width={picture.image.width} height={picture.image.height} decoding={small ? 'sync' : 'async'} {@attach failed(() => (missing = true))} />
	{/if}
{/snippet}

<figure class={{ small }}>
	{#if picture.note}
		<details>
			<summary><strong>{t('Before you look:')}</strong> <span lang={t.own(picture.note)}>{picture.note}</span> <span class="show">{t('Show the picture')}</span></summary>
			{@render itself()}
		</details>
	{:else}{@render itself()}{/if}
	<figcaption>
		{#if picture.caption}<span lang={t.own(picture.caption)}>{picture.caption}</span>{/if}
		<a lang={t.own(picture.title)} href="/i/{picture.accession}">{picture.title}</a>{picture.date ? `, ${picture.date}` : ''}. <span lang={t.own(picture.credit)}>{picture.credit}</span>
	</figcaption>
</figure>

<style>
	figure {
		margin: 0 0 1.75rem;
	}
	img {
		display: block;
		width: auto;
		max-width: 100%;
		height: auto;
		max-height: 80vh;
		border-radius: var(--r);
	}
	.small img {
		max-height: 3in;
	}
	figcaption {
		margin-top: 0.5rem;
		font-size: 0.86rem;
		line-height: 1.45;
		color: var(--ink-2);
	}
	figcaption span {
		display: block;
		font-family: var(--read);
		font-size: 1.05rem;
		color: var(--ink);
	}
	details,
	.missing {
		margin: 0;
		padding: 1rem;
		border: 1px solid var(--rule);
		border-radius: var(--r);
		background: var(--raised);
	}
	summary {
		cursor: pointer;
	}
	.show {
		display: block;
		margin-top: 0.4rem;
		color: var(--accent-text);
		text-decoration: underline;
	}
	details[open] .show {
		display: none;
	}
	details img {
		margin-top: 1rem;
	}
</style>
