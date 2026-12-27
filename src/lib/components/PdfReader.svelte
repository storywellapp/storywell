<script lang="ts">
	import { onMount } from 'svelte';
	import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
	import Icon from './Icon.svelte';
	import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { src, name, startPage = 1, cover = null }: { src: string; name: string; startPage?: number; cover?: string | null } = $props();

	let canvas = $state<HTMLCanvasElement>();
	let frame = $state<HTMLDivElement>();
	let pdf = $state.raw<PDFDocumentProxy | null>(null);
	let pageNumber = $state(1);
	let pageCount = $state(0);
	let failed = $state(false);
	let drawn = $state(false);
	let renderTask: RenderTask | null = null;
	let turn = 0;
	let width = 0;

	onMount(() => {
		let cancelled = false;
		let task: PDFDocumentLoadingTask | undefined;
		pageNumber = startPage;
		(async () => {
			try {
				const pdfjs = await import('pdfjs-dist');
				pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
				task = pdfjs.getDocument({ url: src });
				const document = await task.promise;
				if (cancelled) return;
				pdf = document;
				pageCount = document.numPages;
				pageNumber = Math.min(pageNumber, pageCount);
				await render();
			} catch {
				failed = true;
			}
		})();
		// Drawing a page changes the height of the frame. Only a new width calls for drawing it again.
		const observer = new ResizeObserver(() => pdf && frame && frame.clientWidth !== width && render());
		if (frame) observer.observe(frame);
		return () => {
			cancelled = true;
			observer.disconnect();
			task?.destroy();
		};
	});

	async function render() {
		if (!pdf || !canvas || !frame) return;
		renderTask?.cancel();
		const mine = ++turn;
		width = frame.clientWidth;
		const pageView = await pdf.getPage(pageNumber);
		// Another page or another size was asked for in the meantime, and two drawings cannot share one canvas.
		if (mine !== turn || !canvas || !frame) return;
		const base = pageView.getViewport({ scale: 1 });
		const scale = frame.clientWidth / base.width;
		const ratio = Math.min(window.devicePixelRatio || 1, 2);
		const viewport = pageView.getViewport({ scale: scale * ratio });
		canvas.width = viewport.width;
		canvas.height = viewport.height;
		canvas.style.width = `${viewport.width / ratio}px`;
		canvas.style.height = `${viewport.height / ratio}px`;
		renderTask = pageView.render({ canvas, viewport });
		await renderTask.promise.then(
			() => (drawn = true),
			() => {}
		);
	}

	function go(number: number) {
		pageNumber = Math.max(1, Math.min(pageCount, number));
		render();
	}
</script>

{#if failed}
	<p class="muted"><T of="This file could not be shown here. <a>Open it</a>">{#snippet a(words)}<a href={src}>{words}</a>{/snippet}</T></p>
{:else}
	<div class="frame" bind:this={frame}>
		{#if cover && !drawn && startPage === 1}<img class="cover" src={cover} alt="" />{/if}
		<canvas bind:this={canvas} class={{ waiting: cover && !drawn && startPage === 1 }} aria-label={t('Page {pageNumber} of {name}', { pageNumber, name })}></canvas>
		{#if !pdf}<p class="label loading">{t('Opening…')}</p>{/if}
	</div>
	{#if pageCount > 1}
		<div class="pages">
			<button class="btn quiet" type="button" onclick={() => go(pageNumber - 1)} disabled={pageNumber <= 1}><Icon name="left" size={18} /> {t('Previous page')}</button>
			<span class="label" aria-live="polite">{t('Page {pageNumber} of {pageCount}', { pageNumber, pageCount })}</span>
			<button class="btn quiet" type="button" onclick={() => go(pageNumber + 1)} disabled={pageNumber >= pageCount}>{t('Next page')} <Icon name="right" size={18} /></button>
		</div>
	{/if}
{/if}

<style>
	.frame {
		position: relative;
		min-height: 20rem;
		overflow: hidden;
		background: var(--raised);
		border-radius: var(--r-2);
		box-shadow: 0 0 0 1px var(--rule), var(--lift);
	}
	canvas {
		display: block;
		transition: opacity 0.3s;
	}
	/* The small picture of the first page stands in until the page itself is drawn. */
	.cover {
		position: absolute;
		inset: 0;
		width: 100%;
		filter: blur(2px);
	}
	.waiting {
		opacity: 0;
	}
	.loading {
		position: absolute;
		inset: 1rem;
	}
	.pages {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		padding-top: 0.75rem;
		font-size: 0.95rem;
	}
</style>
