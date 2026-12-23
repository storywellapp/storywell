<script lang="ts">
	import PdfReader from './PdfReader.svelte';
	import { formatBytes } from '#lib/shared/dates.ts';
	import { browsersPlay, browsersShow } from '#lib/shared/photo.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	interface Viewable {
		id: string;
		name: string;
		mime: string;
		size: number;
		width?: number | null;
		height?: number | null;
		view?: 'original' | 'web' | 'none';
		held?: boolean;
	}

	let { file, startPage = 1, alt = '', cover = null }: { file: Viewable; startPage?: number; alt?: string; cover?: string | null } = $props();
	const src = $derived(`/file/${file.id}/${encodeURIComponent(file.name)}`);
	const picture = $derived(file.mime.startsWith('image/') && file.mime !== 'image/svg+xml');
	/** Which films and recordings play differs from one browser to the next, so the player itself is asked. */
	let silent = $state(false);
	let player = $state<HTMLMediaElement>();
	const unplayed = $derived(!browsersPlay(file.mime) || silent);
	$effect(() => {
		// It may have given up before this page was ready to listen.
		if (player?.error) silent = true;
	});

	// A steward gets the original from the plain address, so ask for what visitors get.
	const visitors = $derived(file.held ? '&copy=1' : '');
</script>

{#if file.held && !picture}
	<p class="unseen">{t('The stewards are keeping this file back for now.')}</p>
{:else if file.mime === 'application/pdf'}
	<PdfReader {src} name={file.name} {startPage} {cover} />
{:else if picture && file.view !== 'none'}
	<img src="{src}?size=web{visitors}" {alt} width={file.width} height={file.height} />
{:else if picture && file.held}
	<p class="unseen">{t('This picture cannot be shown yet. The stewards need to make a copy of it for visitors first.')}</p>
{:else if picture}
	<p class="unseen">{t('Browsers cannot show this kind of picture. You can download it instead.')}</p>
{:else if unplayed && /^(audio|video)\//.test(file.mime)}
	<p class="unseen">
		{file.mime.startsWith('audio/')
			? silent ? t('This browser cannot play this kind of recording. You can download it instead.') : t('Browsers cannot play this kind of recording. You can download it instead.')
			: silent ? t('This browser cannot play this kind of film. You can download it instead.') : t('Browsers cannot play this kind of film. You can download it instead.')}
	</p>
{:else if file.mime.startsWith('audio/')}
	<audio bind:this={player} controls preload="metadata" {src} onerror={() => (silent = true)}></audio>
{:else if file.mime.startsWith('video/')}
	<!-- svelte-ignore a11y_media_has_caption -->
	<video bind:this={player} controls preload="metadata" {src} onerror={() => (silent = true)}></video>
{:else}
	<p class="muted">{t('This file cannot be shown in the browser.')}</p>
{/if}
{#if !(file.held && file.view === 'none')}
	<p class="file label">
		{#if picture && file.view === 'web' && !file.held && browsersShow(file.mime)}<a href={src}>{t('See it full size')}</a>{/if}
		<a href="{src}?download{visitors}">{picture && file.held ? t('Download this picture') : file.name}</a>
		<span>{formatBytes(file.size)}</span>
	</p>
{/if}

<style>
	img,
	video,
	audio {
		width: 100%;
	}
	img {
		height: auto;
	}
	.unseen {
		padding: 2rem 1.5rem;
		background: var(--wash);
	}
	.file {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 1.25rem;
		max-width: none;
		margin: 0.2rem 0 0.6rem;
		overflow-wrap: anywhere;
	}
	.file a {
		padding-block: 0.85rem;
	}
</style>
