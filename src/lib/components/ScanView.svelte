<script lang="ts">
	/**
	 * A scanned object to turn around. A still picture comes first, and the 3D part
	 * is fetched only when somebody asks for it. The original can always be downloaded.
	 */
	import { forScans } from '#lib/room/scenery.ts';
	import { onDestroy, tick } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { canvasBlob } from '#lib/client/pictures.ts';
	import { LARGEST_GLB } from '#lib/room/glb.ts';
	import type { Stage } from '#lib/room/scene/scan.ts';
	import { formatBytes } from '#lib/shared/dates.ts';
	import Icon from './Icon.svelte';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { file, facing, still, title, alt = '', steward = false }: { file: { id: string; name: string; size: number; held: boolean }; facing: number; still: string | null; title: string; alt?: string; steward?: boolean } = $props();

	const address = $derived(`/file/${file.id}/${encodeURIComponent(file.name)}`);
	const large = $derived(file.size > LARGEST_GLB);
	let phase = $state<'still' | 'opening' | 'open' | 'failed'>('still');
	let problem = $state('');
	let saying = $state('');
	let canvas = $state<HTMLCanvasElement>();
	let shown: Stage | null = null;
	let watching: ResizeObserver | null = null;
	let bytes: ArrayBuffer | null = null;

	const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

	async function open() {
		phase = 'opening';
		try {
			if (!document.createElement('canvas').getContext('webgl2')) throw new Error(t('This browser cannot show things in 3D.'));
			const [{ openScan, stage }, response] = await Promise.all([forScans(), fetch(address)]);
			if (!response.ok) throw new Error(t('The scan could not be fetched. Please try again.'));
			bytes = await response.arrayBuffer();
			const scan = await openScan(bytes, facing);
			phase = 'open';
			await tick();
			if (!canvas) return scan.dispose();
			shown = stage(canvas, scan);
			watching = new ResizeObserver(() => shown?.resize());
			watching.observe(canvas);
			canvas.focus({ preventScroll: true });
		} catch (error) {
			problem = error instanceof Error && error.message ? error.message : t('This scan could not be opened.');
			phase = 'failed';
		}
	}

	const SIDES: [string, number][] = [[t('Front'), 0], [t('Back'), Math.PI], [t('Left'), -Math.PI / 2], [t('Right'), Math.PI / 2]];
	function side([name, yaw]: [string, number]) {
		shown?.side(yaw, calm());
		saying = t('{name} side.', { name });
	}
	const by = (yaw: number, pitch: number, near = 1) => shown?.by(yaw, pitch, near, calm());

	function key(event: KeyboardEvent) {
		const step = Math.PI / 12;
		const act = {
			ArrowLeft: () => by(-step, 0),
			ArrowRight: () => by(step, 0),
			ArrowUp: () => by(0, step / 2),
			ArrowDown: () => by(0, -step / 2),
			'+': () => by(0, 0, 1.25),
			'=': () => by(0, 0, 1.25),
			'-': () => by(0, 0, 0.8)
		}[event.key];
		if (!act || event.metaKey || event.ctrlKey) return;
		event.preventDefault();
		act();
	}
	let hold: { x: number; y: number } | null = null;
	function drag(event: PointerEvent) {
		if (!hold || !canvas) return;
		// A finger moving up or down scrolls the page, so only a mouse tips the object.
		shown?.by((-(event.clientX - hold.x) / canvas.clientWidth) * 5, event.pointerType === 'mouse' ? ((event.clientY - hold.y) / canvas.clientHeight) * 3 : 0, 1, true);
		hold = { x: event.clientX, y: event.clientY };
	}

	let saving = $state(false);
	/** The side facing the steward becomes the front, and a still of it stands for the object in lists. */
	async function useThis() {
		if (!shown || !bytes) return;
		saving = true;
		saying = '';
		try {
			const [{ stillOf }, { hashBlob, post, uploadBlob }] = await Promise.all([forScans(), import('#lib/client/intake.ts')]);
			const front = (facing + shown.turned) % 360;
			const picture = await stillOf(bytes, front);
			if (!picture) throw new Error(t('A picture could not be made.'));
			const sha256 = await hashBlob(picture);
			await uploadBlob('/desk/api/blob', picture, sha256, picture.type);
			const { movedToReview } = (await post(`/desk/api/files/${file.id}/still`, { facing: front, sha256 })) as { movedToReview?: boolean };
			saying = movedToReview ? t('Saved. The item has gone back for review, and it is hidden until a second steward approves it.') : t('Saved. This is now the front, and the picture people see first.');
			await invalidateAll();
		} catch (error) {
			saying = (error as Error).message;
		}
		saving = false;
	}

	onDestroy(() => {
		watching?.disconnect();
		shown?.dispose();
	});
</script>

<section class="scan" aria-label={t('A 3D scan of this object')}>
	<div class="box">
		{#if phase === 'open'}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions, a11y_no_interactive_element_to_noninteractive_role -->
			<canvas
				bind:this={canvas}
				tabindex="0"
				role="application"
				aria-label={t('{what}. Use the arrow keys to turn it, and plus and minus to look closer.', { what: alt || title })}
				onkeydown={key}
				onpointerdown={(event) => ((hold = { x: event.clientX, y: event.clientY }), canvas?.setPointerCapture(event.pointerId))}
				onpointermove={drag}
				onpointerup={() => (hold = null)}
				onpointercancel={() => (hold = null)}
			></canvas>
		{:else if still}
			<!-- The button on the picture does the same, and it is the one for a keyboard. -->
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
			<img src="/file/{still}/still?size=web" alt={alt || title} onclick={() => !large && phase === 'still' && (!file.held || steward) && open()} />
		{:else}
			<p class="none">{file.held ? t('This scan is not open to everyone.') : t('There is no still picture of this object yet.')}</p>
		{/if}
		{#if (phase === 'still' || phase === 'opening') && !large && (!file.held || steward)}
			<button type="button" class="open" onclick={open} disabled={phase === 'opening'}><Icon name="around" /> {phase === 'opening' ? t('Opening…') : t('Turn it around')}</button>
		{/if}
	</div>

	{#if phase === 'open'}
		<div class="buttons" role="group" aria-label={t('Turn the object')}>
			{#each SIDES as one (one[0])}<button type="button" onclick={() => side(one)}>{one[0]}</button>{/each}
			<button type="button" onclick={() => by(0, 0, 1.3)}>{t('Closer')}</button>
			<button type="button" onclick={() => by(0, 0, 1 / 1.3)}>{t('Farther')}</button>
		</div>
		{#if steward}
			<p class="small"><button type="button" class="link-btn" onclick={useThis} disabled={saving}>{saving ? t('Saving…') : t('Make this side the front, and use it as the still picture')}</button></p>
		{/if}
	{:else if phase === 'failed'}
		<p class="small" role="status">{t(problem)}</p>
	{:else if large}
		<p class="small">{t('This scan is {size}, which is too large to show here. You can download it.', { size: formatBytes(file.size) })}</p>
	{/if}
	<p class="small" aria-live="polite">{saying}</p>
	{#if !file.held || steward}<p class="small"><T of={'<a>Download the scan</a> ({size}, a GLB file)'} values={{ size: formatBytes(file.size) }}>{#snippet a(words)}<a href="{address}?download" download={file.name}>{words}</a>{/snippet}</T></p>{/if}
</section>

<style>
	.scan {
		margin: 0 0 1.75rem;
	}
	.box {
		position: relative;
		display: grid;
		place-items: center;
		height: min(62svh, 34rem);
		overflow: hidden;
		background: #ece8df;
		border-radius: var(--r-3);
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
		cursor: grab;
		touch-action: pan-y;
	}
	canvas:focus-visible {
		outline-offset: -3px;
	}
	img {
		width: 100%;
		height: 100%;
		object-fit: contain;
	}
	.none {
		color: #4f5358;
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin: 0.6rem 0;
	}
	.buttons button {
		min-height: 2.75rem;
		padding: 0.4rem 1rem;
		border: 1px solid var(--rule-2);
		border-radius: 999px;
		background: var(--raised);
		color: var(--ink);
		font: inherit;
		cursor: pointer;
	}
	.buttons button:hover {
		border-color: var(--accent-text);
		color: var(--accent-text);
	}
	/* On the picture itself, where a finger goes first. */
	.open {
		position: absolute;
		bottom: 1.1rem;
		left: 50%;
		translate: -50% 0;
		display: inline-flex;
		align-items: center;
		gap: 0.55rem;
		min-height: 3rem;
		padding: 0.5rem 1.35rem;
		border: 0;
		border-radius: 999px;
		font: 600 1rem/1.2 var(--sans);
		white-space: nowrap;
		color: #fff;
		background: rgb(18 18 34 / 88%);
		cursor: pointer;
		transition: background-color 0.2s;
	}
	.open:hover {
		background: rgb(18 18 34);
	}
	/* On a phone the foot of the picture is below the screen at first. */
	@media (max-width: 44rem) {
		.box {
			height: min(52svh, 34rem);
		}
		.open {
			top: 0.9rem;
			bottom: auto;
			left: 0.9rem;
			translate: none;
		}
	}
	p {
		margin: 0.6rem 0 0;
	}
	.small {
		font-size: 0.9rem;
		color: var(--ink-2);
	}
</style>
