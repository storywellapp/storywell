<script lang="ts">
	import { onMount } from 'svelte';
	import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
	import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

	let { src, name, startPage = 1 }: { src: string; name: string; startPage?: number } = $props();

	let canvas = $state<HTMLCanvasElement>();
	let frame = $state<HTMLDivElement>();
	let pdf = $state.raw<PDFDocumentProxy | null>(null);
	let pageNumber = $state(1);
	let pageCount = $state(0);
	let failed = $state(false);
	let renderTask: RenderTask | null = null;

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
		const observer = new ResizeObserver(() => pdf && render());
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
		const pageView = await pdf.getPage(pageNumber);
		const base = pageView.getViewport({ scale: 1 });
		const scale = frame.clientWidth / base.width;
		const ratio = Math.min(window.devicePixelRatio || 1, 2);
		const viewport = pageView.getViewport({ scale: scale * ratio });
		canvas.width = viewport.width;
		canvas.height = viewport.height;
		canvas.style.width = `${viewport.width / ratio}px`;
		canvas.style.height = `${viewport.height / ratio}px`;
		renderTask = pageView.render({ canvas, viewport });
		await renderTask.promise.catch(() => {});
	}

	function go(number: number) {
		pageNumber = Math.max(1, Math.min(pageCount, number));
		render();
	}
</script>

{#if failed}
	<p class="muted">This file could not be shown here. <a href={src}>Open it</a></p>
{:else}
	<div class="frame" bind:this={frame}>
		<canvas bind:this={canvas} aria-label="Page {pageNumber} of {name}"></canvas>
		{#if !pdf}<p class="label loading">Opening…</p>{/if}
	</div>
	{#if pageCount > 1}
		<div class="pages">
			<button class="link-btn" onclick={() => go(pageNumber - 1)} disabled={pageNumber <= 1}>Previous page</button>
			<span class="label">Page {pageNumber} of {pageCount}</span>
			<button class="link-btn" onclick={() => go(pageNumber + 1)} disabled={pageNumber >= pageCount}>Next page</button>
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
	.loading {
		position: absolute;
		inset: 1rem;
	}
	.pages {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 1rem;
		padding-top: 0.75rem;
		font-size: 0.95rem;
	}
	.pages button {
		min-height: 2.75rem;
	}
	.pages button:disabled {
		color: var(--ink-3);
		text-decoration: none;
		cursor: default;
	}
</style>
