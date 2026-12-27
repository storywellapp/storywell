<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { formatBytes } from '#lib/shared/dates.ts';
	import { browsersShow } from '#lib/shared/photo.ts';
	import Icon from './Icon.svelte';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	export interface Picture {
		id: string;
		name: string;
		mime: string;
		size: number;
		width: number | null;
		height: number | null;
		web: { width: number; height: number } | null;
		/** The stewards keep the original, so the web copy is all there is to see. */
		held?: boolean;
		/** Which page of the item this is, from 1. */
		page: number;
		alt: string;
	}

	let { pictures, start = 1, path = '' }: { pictures: Picture[]; start?: number; path?: string } = $props();

	/** A steward gets the original from the plain address, so `copy` asks for what visitors get. */
	const address = (file: Picture, query: '' | 'size=web' | 'download') =>
		`/file/${file.id}/${encodeURIComponent(file.name)}${query || file.held ? '?' : ''}${[query, file.held ? 'copy=1' : ''].filter(Boolean).join('&')}`;

	let index = $state(untrack(() => Math.max(0, pictures.findIndex((entry) => entry.page === start))));
	const picture = $derived(pictures[index]);
	const web = $derived(picture.web ? address(picture, 'size=web') : null);
	const original = $derived(picture.held && web ? web : address(picture, ''));
	const drawn = $derived(!picture.held && browsersShow(picture.mime));
	/** The size of the picture on the page before anything loads, so nothing jumps. */
	const shape = $derived(picture.width && picture.height ? { width: picture.width, height: picture.height } : picture.web);

	let root = $state<HTMLElement>();
	let stage = $state<HTMLElement>();
	let img = $state<HTMLImageElement>();
	let ready = $state(false);
	let full = $state(false);
	let native = false;
	let zoom = $state(1);
	let x = $state(0);
	let y = $state(0);
	let turn = $state(0);
	let moving = $state(false);
	let sharp = $state(false);
	let loading = $state(false);
	let failed = $state(false);
	let natural = $state(0);

	const src = $derived(sharp || !web ? original : web);
	const zoomed = $derived(zoom > fitted() * 1.01);
	const percent = $derived(zoom && natural && img ? Math.max(1, Math.round((zoom / actual()) * 100)) : 0);

	onMount(() => {
		ready = true;
		if (img?.complete) settle();
		const observer = new ResizeObserver(() => {
			if (moving) return;
			if (zoomed) hold();
			else fit();
		});
		if (stage) observer.observe(stage);
		return () => {
			observer.disconnect();
			document.documentElement.style.overflow = '';
		};
	});

	/** The picture's width in its own dots, which is what 100% means. */
	function settle() {
		if (!img) return;
		if (img.complete && img.naturalWidth === 0) {
			failed = true;
			return;
		}
		if (picture.width) natural = picture.width;
		else if (!web || sharp) natural = img.naturalWidth;
		else natural = picture.web!.width;
	}

	const sideways = () => turn % 180 !== 0;
	function fitted() {
		// Read so that this is worked out again when the picture turns or the view changes size.
		void full;
		if (!img || !stage || !img.offsetWidth || !sideways()) return 1;
		return Math.min(stage.clientWidth / img.offsetHeight, stage.clientHeight / img.offsetWidth);
	}
	/** The zoom at which one dot of the picture covers one dot of the screen. */
	function actual() {
		return img?.offsetWidth && natural ? natural / (window.devicePixelRatio || 1) / img.offsetWidth : 1;
	}
	const most = () => Math.max(actual() * 2, fitted() * 4);

	/** Keeps the picture from being pushed out of sight. */
	function hold() {
		if (!img || !stage) return;
		const wide = zoom * (sideways() ? img.offsetHeight : img.offsetWidth);
		const tall = zoom * (sideways() ? img.offsetWidth : img.offsetHeight);
		const mostX = Math.max(0, (wide - stage.clientWidth) / 2);
		const mostY = Math.max(0, (tall - stage.clientHeight) / 2);
		x = Math.min(mostX, Math.max(-mostX, x));
		y = Math.min(mostY, Math.max(-mostY, y));
	}

	/**
	 * Listens for the picture arriving. Written as onload it would put a script
	 * into the page's HTML, which the content security policy refuses.
	 */
	function watch(node: HTMLImageElement) {
		const lost = () => (failed = true);
		node.addEventListener('load', settle);
		node.addEventListener('error', lost);
		if (node.complete) untrack(settle);
		return () => {
			node.removeEventListener('load', settle);
			node.removeEventListener('error', lost);
		};
	}

	function fit() {
		zoom = fitted();
		x = 0;
		y = 0;
	}

	/** Zooms while keeping the point under the finger or cursor where it is. */
	function zoomTo(next: number, clientX?: number, clientY?: number) {
		if (!stage) return;
		const box = stage.getBoundingClientRect();
		const atX = clientX === undefined ? 0 : clientX - box.left - box.width / 2;
		const atY = clientY === undefined ? 0 : clientY - box.top - box.height / 2;
		const to = Math.min(most(), Math.max(fitted(), next));
		x = atX - (atX - x) * (to / zoom);
		y = atY - (atY - y) * (to / zoom);
		zoom = to;
		hold();
		sharpen();
	}

	/** Fetches the original only once the web-size copy would look soft. */
	async function sharpen() {
		if (sharp || loading || !web || !drawn || !img || !picture.web) return;
		if (img.offsetWidth * zoom * (window.devicePixelRatio || 1) < picture.web.width * 1.05) return;
		const wanted = picture.id;
		loading = true;
		const next = new Image();
		next.src = original;
		try {
			await next.decode();
			if (picture.id === wanted) sharp = true;
		} catch {
			// The web-size copy stays, which is still the picture.
		}
		if (picture.id === wanted) loading = false;
	}

	function show(number: number) {
		if (number < 0 || number >= pictures.length || number === index) return;
		index = number;
		sharp = false;
		loading = false;
		failed = false;
		turn = 0;
		zoom = 1;
		x = 0;
		y = 0;
		tick().then(() => {
			if (img?.complete) settle();
			root?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		});
	}

	function rotate() {
		const wasFitted = !zoomed;
		turn += 90;
		if (wasFitted) fit();
		else zoomTo(zoom);
	}

	async function toggleFull() {
		if (full) return leaveFull();
		full = true;
		document.documentElement.style.overflow = 'hidden';
		// Phones that cannot give one part of a page the whole screen still get the whole window.
		if (document.fullscreenEnabled && root) {
			try {
				await root.requestFullscreen();
				native = true;
			} catch {
				native = false;
			}
		}
		await tick();
		fit();
		stage?.focus({ preventScroll: true });
	}

	async function leaveFull() {
		full = false;
		document.documentElement.style.overflow = '';
		if (native && document.fullscreenElement) await document.exitFullscreen().catch(() => {});
		native = false;
		await tick();
		fit();
	}

	function onfullscreenchange() {
		if (native && !document.fullscreenElement) leaveFull();
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		if (full && event.key === 'Tab') return keepInside(event);
		if (full && event.key === 'Escape') {
			event.preventDefault();
			leaveFull();
			return;
		}
		if (event.target !== stage) return;
		const step = 80;
		const act: Record<string, () => void> = {
			'+': () => zoomTo(zoom * 1.4),
			'=': () => zoomTo(zoom * 1.4),
			'-': () => zoomTo(zoom / 1.4),
			'0': fit,
			'1': () => zoomTo(actual()),
			r: rotate,
			R: rotate,
			f: toggleFull,
			F: toggleFull
		};
		if (pictures.length > 1) {
			act.PageDown = () => show(index + 1);
			act.PageUp = () => show(index - 1);
		}
		// At its plain size there is nowhere to move to, and the arrows scroll the page as usual.
		if (zoomed) {
			act.ArrowLeft = () => ((x += step), hold());
			act.ArrowRight = () => ((x -= step), hold());
			act.ArrowUp = () => ((y += step), hold());
			act.ArrowDown = () => ((y -= step), hold());
		} else if (full && pictures.length > 1) {
			act.ArrowLeft = () => show(index - 1);
			act.ArrowRight = () => show(index + 1);
		}
		const run = act[event.key];
		if (!run) return;
		event.preventDefault();
		run();
	}

	function keepInside(event: KeyboardEvent) {
		const stops = [...(root?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), [tabindex="0"]') ?? [])];
		const first = stops[0];
		const last = stops[stops.length - 1];
		if (event.shiftKey && document.activeElement === first) {
			event.preventDefault();
			last?.focus();
		} else if (!event.shiftKey && document.activeElement === last) {
			event.preventDefault();
			first?.focus();
		}
	}

	function onwheel(event: WheelEvent) {
		// On the page a plain wheel still scrolls the page. Pinching a trackpad arrives with ctrlKey set.
		if (!full && !event.ctrlKey && !event.metaKey) return;
		event.preventDefault();
		moving = true;
		const lines = event.deltaMode === 1 ? 16 : 1;
		zoomTo(zoom * Math.exp(-event.deltaY * lines * (event.ctrlKey ? 0.01 : 0.002)), event.clientX, event.clientY);
		moving = false;
	}

	const fingers = new Map<number, { x: number; y: number }>();
	let travelled = 0;
	let spread = 0;

	function onpointerdown(event: PointerEvent) {
		if (event.button !== 0 || !stage) return;
		fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
		if (fingers.size === 1) travelled = 0;
		else spread = distance();
		if (zoomed || fingers.size > 1) {
			stage.setPointerCapture(event.pointerId);
			moving = true;
		}
	}

	const distance = () => {
		const [a, b] = [...fingers.values()];
		return Math.hypot(a.x - b.x, a.y - b.y) || 1;
	};

	function onpointermove(event: PointerEvent) {
		const was = fingers.get(event.pointerId);
		if (!was) return;
		const [dx, dy] = [event.clientX - was.x, event.clientY - was.y];
		fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
		travelled += Math.hypot(dx, dy);
		if (fingers.size === 2) {
			const now = distance();
			const [a, b] = [...fingers.values()];
			x += dx / 2;
			y += dy / 2;
			zoomTo(zoom * (now / spread), (a.x + b.x) / 2, (a.y + b.y) / 2);
			spread = now;
		} else if (zoomed) {
			x += dx;
			y += dy;
			hold();
		}
	}

	function onpointerup(event: PointerEvent) {
		if (!fingers.delete(event.pointerId)) return;
		if (fingers.size === 0) moving = false;
	}

	/** A click or tap goes closer at that spot, and another goes back. */
	function onclick(event: MouseEvent) {
		if (!ready || failed) return;
		event.preventDefault();
		if (travelled > 8) return;
		if (zoomed) fit();
		else zoomTo(Math.max(fitted() * 2.5, Math.min(actual(), fitted() * 4)), event.clientX, event.clientY);
	}

	function choose(event: MouseEvent, number: number) {
		if (event.metaKey || event.ctrlKey || event.shiftKey) return;
		event.preventDefault();
		show(number);
	}
</script>

<svelte:document {onfullscreenchange} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class={['zoom', { full }]} bind:this={root} {onkeydown}>
	<div class="view">
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
	<div
		class={['stage', { zoomed, moving }]}
		bind:this={stage}
		role="group"
		aria-label={ready ? t('Picture. Press plus or minus to go closer or further, the arrow keys to move, R to turn it, and F for the full screen.') : undefined}
		tabindex={ready ? 0 : undefined}
		{onwheel}
		{onpointerdown}
		{onpointermove}
		{onpointerup}
		onpointercancel={onpointerup}
		{onclick}
	>
		{#if failed || (!drawn && !web)}
			{#if picture.held && !web}
				<p class="muted">{t('This picture cannot be shown yet. The stewards need to make a copy of it for visitors first.')}</p>
			{:else}
				<p class="muted"><T of="Browsers cannot show this picture. <a>Download it to open it on your computer</a>">{#snippet a(words)}<a href={address(picture, 'download')} onclick={(event) => event.stopPropagation()}>{words}</a>{/snippet}</T></p>
			{/if}
		{:else}
			{#key picture.id}
				<a href={ready ? undefined : original} style={shape ? `--w: ${shape.width}; --h: ${shape.height}` : undefined} class={{ shaped: shape !== null }}>
					<img
						{src}
						alt={picture.alt}
						width={shape?.width}
						height={shape?.height}
						data-shown
						draggable="false"
						decoding="async"
						fetchpriority="high"
						bind:this={img}
						{@attach watch}
						style:transform={ready ? `translate(${x}px, ${y}px) rotate(${turn}deg) scale(${zoom})` : undefined}
					/>
				</a>
			{/key}
		{/if}
	</div>

	{#if ready && !failed && (drawn || web)}
		<div class="tools" role="group" aria-label={t('Size')}>
			<button type="button" aria-label={t('Zoom out')} title={t('Zoom out')} onclick={() => zoomTo(zoom / 1.6)} disabled={!zoomed}><Icon name="minus" /></button>
			<button type="button" class="size" onclick={() => (zoomed ? fit() : zoomTo(actual()))} aria-label={`${percent || 100}%. ${zoomed ? 'Fit the picture to the page' : 'Show it at actual size'}`} title={zoomed ? t('Fit') : t('Actual size')}>{percent || 100}%</button>
			<button type="button" aria-label={t('Zoom in')} title={t('Zoom in')} onclick={() => zoomTo(zoom * 1.6)}><Icon name="plus" /></button>
			<span class="split" aria-hidden="true"></span>
			<button type="button" aria-label={t('Turn')} title={t('Turn')} onclick={rotate}><Icon name="turn" /></button>
			<button type="button" aria-label={full ? t('Close') : t('Full screen')} title={full ? t('Close') : t('Full screen')} onclick={toggleFull}><Icon name={full ? 'close' : 'full'} /></button>
		</div>
		<p class={['busy', { on: loading }]} aria-live="polite">{#if loading}{t('Fetching the full picture')}{/if}</p>
	{/if}
	{#if pictures.length > 1}
		{#if pictures[index - 1]}<a class="round side back" href="{path}?page={pictures[index - 1].page}" onclick={(event) => choose(event, index - 1)} data-sveltekit-noscroll aria-label={t('Previous picture')}><Icon name="left" /></a>{/if}
		{#if pictures[index + 1]}<a class="round side on" href="{path}?page={pictures[index + 1].page}" onclick={(event) => choose(event, index + 1)} data-sveltekit-noscroll aria-label={t('Next picture')}><Icon name="right" /></a>{/if}
	{/if}
	</div>

	{#if pictures.length > 1}
		<p class="count" aria-live="polite">{t('Picture {n} of {total}', { n: index + 1, total: pictures.length })}</p>
		<nav class="strip" aria-label={t('Pictures in this item')}>
			<ol class="plain">
				{#each pictures as other, number (other.id)}
					<li>
						<a href="{path}?page={other.page}" aria-current={number === index ? 'true' : undefined} aria-label={t('Picture {n} of {total}', { n: number + 1, total: pictures.length })} onclick={(event) => choose(event, number)} data-sveltekit-noscroll>
							{#if other.web || (!other.held && browsersShow(other.mime) && other.size < 600_000)}
								<img src={address(other, other.web ? 'size=web' : '')} alt="" width={other.web?.width ?? other.width} height={other.web?.height ?? other.height} loading="lazy" decoding="async" />
							{/if}
							<span class="label">{number + 1}</span>
						</a>
					</li>
				{/each}
			</ol>
		</nav>
	{/if}

	{#if !full}
		<p class="file label">
			{#if !picture.held || web}
				<a href={address(picture, 'download')}>{picture.held ? t('Download this picture') : picture.name}</a> · {#if picture.width && picture.height}{picture.width} × {picture.height} ·&#32;{/if}{formatBytes(picture.size)}
			{/if}
		</p>
	{/if}
</div>

<style>
	.zoom {
		--tall: 66svh;
	}
	.view {
		position: relative;
	}
	.stage {
		display: grid;
		place-items: center;
		overflow: hidden;
		min-height: var(--least, 0);
		padding: clamp(0rem, 1.8vw, 1.5rem);
		background: var(--wash);
		border-radius: var(--r-3);
		touch-action: pan-y;
		cursor: zoom-in;
		user-select: none;
		-webkit-user-select: none;
	}
	.stage > p {
		padding: 3rem 1.5rem;
		margin: 0;
		cursor: auto;
	}
	.stage:focus-visible {
		outline-offset: -2px;
	}
	.stage.zoomed {
		cursor: grab;
		touch-action: none;
	}
	.stage.moving {
		cursor: grabbing;
	}
	.stage a {
		display: grid;
		place-items: center;
		width: 100%;
		min-width: 0;
	}
	.stage img {
		width: auto;
		height: auto;
		max-width: 100%;
		max-height: var(--tall);
		will-change: transform;
		transition: transform 0.2s var(--ease);
	}
	/* The size is known, so the space is there before the picture is. */
	.shaped img {
		width: min(100%, var(--w) * 1px, var(--tall) * var(--w) / var(--h));
		aspect-ratio: var(--w) / var(--h);
		max-height: none;
	}
	.moving img {
		transition: none;
	}
	.tools {
		position: absolute;
		left: 50%;
		bottom: 1rem;
		transform: translateX(-50%);
		display: flex;
		align-items: center;
		padding: 0.25rem;
		color: #fff;
		background: rgb(16 17 24 / 84%);
		border-radius: 99px;
		backdrop-filter: blur(10px);
		box-shadow: var(--lift);
	}
	.tools button {
		display: grid;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
		padding: 0;
		color: inherit;
		background: none;
		border: 0;
		border-radius: 99px;
		cursor: pointer;
	}
	.tools .size {
		width: 3.7rem;
		font: 600 0.9rem/1 var(--sans);
		font-variant-numeric: tabular-nums;
	}
	.tools button:hover:not(:disabled) {
		background: rgb(255 255 255 / 18%);
	}
	.tools button:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.tools :focus-visible {
		outline-color: #fff;
		outline-offset: -3px;
	}
	.split {
		width: 1px;
		height: 1.4rem;
		margin-inline: 0.25rem;
		background: rgb(255 255 255 / 28%);
	}
	.busy {
		position: absolute;
		top: 1rem;
		left: 50%;
		transform: translateX(-50%);
		margin: 0;
		padding: 0.35rem 0.9rem;
		font-size: 0.9rem;
		color: #fff;
		background: rgb(16 17 24 / 84%);
		border-radius: 99px;
	}
	.busy:not(.on) {
		visibility: hidden;
	}
	.side {
		position: absolute;
		top: calc(50% - 1.4rem);
		border-color: transparent;
		box-shadow: var(--lift);
	}
	.side.back {
		left: 0.9rem;
	}
	.side.on {
		right: 0.9rem;
	}
	.count {
		margin: 0.75rem 0 0;
		font-size: 0.95rem;
		color: var(--ink-2);
	}
	.strip ol {
		display: flex;
		gap: 0.5rem;
		overflow-x: auto;
		padding-block: 0.75rem 0.5rem;
	}
	.strip a {
		display: grid;
		justify-items: center;
		align-content: end;
		gap: 0.25rem;
		min-width: 2.75rem;
		min-height: 2.75rem;
		height: 100%;
		text-decoration: none;
		padding: 3px;
		border: 2px solid transparent;
		border-radius: var(--r);
	}
	.strip a[aria-current] {
		border-color: var(--ink);
	}
	.strip a[aria-current] .label {
		color: var(--ink);
	}
	.strip img {
		height: 4rem;
		width: auto;
		max-width: 7rem;
		object-fit: contain;
		border-radius: calc(var(--r) * 0.5);
	}
	.file {
		margin: 0.6rem 0 0;
		overflow-wrap: anywhere;
		max-width: none;
	}
	.full {
		--tall: 100%;
		position: fixed;
		inset: 0;
		z-index: 50;
		display: flex;
		flex-direction: column;
		padding: 0 max(0.75rem, env(safe-area-inset-left)) max(0.25rem, env(safe-area-inset-bottom));
		background: var(--ground);
	}
	.full .view {
		display: flex;
		flex: 1;
		min-height: 0;
		margin-inline: -0.75rem;
	}
	.full .stage {
		flex: 1;
		min-height: 0;
		border-radius: 0;
		padding: 0;
		grid-template: minmax(0, 1fr) / minmax(0, 1fr);
	}
	.full .stage a {
		height: 100%;
		container-type: size;
	}
	.full .stage img {
		max-height: 100%;
	}
	.full .shaped img {
		width: min(100cqw, var(--w) * 1px, 100cqh * var(--w) / var(--h));
	}
	.full .strip {
		order: 3;
	}
	.full .strip img {
		height: 3rem;
	}
	@media (max-width: 40rem) {
		/* On a phone the picture is small, so the buttons stand under it. */
		.zoom:not(.full) .tools {
			position: static;
			transform: none;
			width: fit-content;
			margin: 0.6rem auto 0;
			color: var(--ink);
			background: var(--wash);
			box-shadow: none;
		}
		.zoom:not(.full) .split {
			background: var(--rule-2);
		}
		.zoom:not(.full) .side {
			top: calc(50% - 3rem);
		}
		.file {
			text-align: center;
		}
	}
	@media print {
		.tools,
		.side,
		.count,
		.strip {
			display: none;
		}
	}
</style>
