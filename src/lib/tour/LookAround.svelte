<script lang="ts">
	/**
	 * A wide picture to look around in. The words come first, and the picture is
	 * there as a flat one for a browser that cannot do this.
	 */
	import { onDestroy } from 'svelte';
	import type { StopPicture } from '#lib/server/tours.ts';
	import type { View } from '#lib/shared/walk.ts';
	import { pictureUrl } from './files.ts';
	import Shown from './Shown.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { picture, src = (url) => url }: { picture: StopPicture & { view: View }; src?: (url: string) => string } = $props();

	let box = $state<HTMLElement>();
	let stage = $state<'flat' | 'opening' | 'open' | 'failed'>('flat');
	let viewer: PannellumViewer | null = null;
	const full = $derived(picture.view.h >= 359);

	/** The program that turns the picture is part of this site, and is fetched only when somebody asks to look around. */
	function fetchViewer(): Promise<void> {
		if (window.pannellum) return Promise.resolve();
		const style = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/vendor/pannellum/pannellum.css' });
		const script = Object.assign(document.createElement('script'), { src: '/vendor/pannellum/pannellum.js' });
		document.head.appendChild(style);
		document.head.appendChild(script);
		return new Promise((resolve, reject) => {
			script.onload = () => resolve();
			script.onerror = () => (script.remove(), reject(new Error(t('not loaded'))));
		});
	}

	/** Every phone can hold a picture this wide. */
	async function draw(): Promise<HTMLCanvasElement> {
		const image = new Image();
		image.src = src(pictureUrl(picture.image.id));
		await image.decode();
		const scale = Math.min(1, 4096 / Math.max(image.naturalWidth, image.naturalHeight));
		const canvas = document.createElement('canvas');
		canvas.width = Math.round(image.naturalWidth * scale);
		canvas.height = Math.round(image.naturalHeight * scale);
		canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
		return canvas;
	}

	async function open() {
		stage = 'opening';
		try {
			const [canvas] = await Promise.all([draw(), fetchViewer()]);
			stage = 'open';
			await new Promise(requestAnimationFrame);
			if (!box) return;
			const { h, v, facing } = picture.view;
			// Close enough that the top and bottom edges of a phone's panorama stay out of sight.
			const shape = box.clientWidth / box.clientHeight;
			const fit = (2 * Math.atan(Math.tan(((Math.min(v, 100) - 4) * Math.PI) / 360) * shape) * 180) / Math.PI;
			viewer = window.pannellum!.viewer(box, {
				type: 'equirectangular',
				panorama: canvas,
				// A picture that is handed over, not an address to fetch. It is drawn on every frame until told otherwise.
				dynamic: true,
				dynamicUpdate: true,
				autoLoad: true,
				haov: h,
				vaov: v,
				yaw: full ? facing : Math.max(-h / 2, Math.min(h / 2, facing)),
				...(full ? {} : { minYaw: -h / 2, maxYaw: h / 2 }),
				...(v >= 179 ? {} : { minPitch: -v / 2, maxPitch: v / 2 }),
				hfov: Math.min(100, fit),
				maxHfov: Math.min(110, Math.max(50, fit)),
				minHfov: 30,
				showControls: false,
				mouseZoom: false,
				keyboardZoom: false,
				disableKeyboardCtrl: true,
				friction: 0.4
			});
			const made = viewer;
			made.on('load', () => setTimeout(() => made.setUpdate(false), 100));
			viewer.on('error', () => (stage = 'failed'));
			box.focus();
		} catch {
			stage = 'failed';
		}
	}

	const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
	function turn(degrees: number) {
		if (!viewer) return;
		const edge = picture.view.h / 2;
		const to = viewer.getYaw() + degrees;
		viewer.setYaw(full ? to : Math.max(-edge, Math.min(edge, to)), still() ? false : 400);
	}
	const closer = (degrees: number) => viewer?.setHfov(viewer.getHfov() - degrees, still() ? false : 300);

	function key(event: KeyboardEvent) {
		const act = { ArrowLeft: () => turn(-20), ArrowRight: () => turn(20), '+': () => closer(12), '=': () => closer(12), '-': () => closer(-12) }[event.key];
		if (!act) return;
		event.preventDefault();
		act();
	}
	onDestroy(() => viewer?.destroy());
</script>

<section class="around" aria-label={t('A picture to look around in')}>
	{#if stage === 'open'}
		{#if picture.caption}<p lang={t.own(picture.caption)} class="says">{picture.caption}</p>{/if}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
		<div class="box" bind:this={box} tabindex="0" role="application" aria-label={t('{alt}. Use the left and right arrow keys to turn, and plus and minus to look closer.', { alt: picture.image.alt })} onkeydown={key}></div>
		<div class="buttons">
			<button type="button" onclick={() => turn(-30)}>{t('← Turn left')}</button>
			<button type="button" onclick={() => turn(30)}>{t('Turn right →')}</button>
			<button type="button" onclick={() => closer(15)}>{t('Closer')}</button>
			<button type="button" onclick={() => closer(-15)}>{t('Wider')}</button>
		</div>
		<p class="muted small"><a lang={t.own(picture.title)} href="/i/{picture.accession}">{picture.title}</a>. <span lang={t.own(picture.credit)}>{picture.credit}</span></p>
	{:else}
		<Shown {picture} {src} />
		{#if stage === 'failed'}<p class="muted small" role="status">{t('This browser cannot turn the picture. The whole of it is shown above.')}</p>
		{:else}<p class="ask"><button type="button" class="open" onclick={open} disabled={stage === 'opening'}>{stage === 'opening' ? t('Opening…') : t('Look around in this picture')}</button></p>{/if}
	{/if}
</section>

<style>
	.around {
		margin: 0 0 1.75rem;
	}
	.around :global(figure) {
		margin-bottom: 0.6rem;
	}
	.says {
		margin: 0 0 0.6rem;
		font-family: var(--read);
		font-size: 1.1rem;
	}
	.box {
		width: 100%;
		height: min(60vh, 26rem);
		border-radius: var(--r);
		overflow: hidden;
		background: var(--wash);
	}
	/* A finger moving up or down still scrolls the page. */
	.box :global(.pnlm-dragfix) {
		touch-action: pan-y;
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin: 0.6rem 0;
	}
	button {
		min-height: 2.75rem;
		padding: 0.4rem 1rem;
		border: 1px solid var(--rule-2);
		border-radius: 999px;
		background: var(--raised);
		color: var(--ink);
		font: inherit;
		cursor: pointer;
	}
	button:hover {
		border-color: var(--accent-text);
		color: var(--accent-text);
	}
	p {
		margin: 0.4rem 0 0;
	}
</style>
