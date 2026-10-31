<script lang="ts">
	import PdfReader from './PdfReader.svelte';
	import { formatBytes } from '#lib/shared/dates.ts';

	interface Viewable {
		id: string;
		name: string;
		mime: string;
		size: number;
	}

	let { file, startPage = 1, alt = '' }: { file: Viewable; startPage?: number; alt?: string } = $props();
	const src = $derived(`/file/${file.id}/${encodeURIComponent(file.name)}`);
</script>

{#if file.mime === 'application/pdf'}
	<PdfReader {src} name={file.name} {startPage} />
{:else if file.mime.startsWith('image/') && file.mime !== 'image/svg+xml'}
	<img {src} {alt} />
{:else if file.mime.startsWith('audio/')}
	<audio controls preload="metadata" {src}></audio>
{:else if file.mime.startsWith('video/')}
	<!-- svelte-ignore a11y_media_has_caption -->
	<video controls preload="metadata" {src}></video>
{:else}
	<p class="muted">This file cannot be shown in the browser.</p>
{/if}
<p class="file label">
	<a href="{src}?download">{file.name}</a> · {formatBytes(file.size)}
</p>

<style>
	img,
	video,
	audio {
		width: 100%;
	}
	.file {
		margin-top: 0.6rem;
		overflow-wrap: anywhere;
	}
</style>
