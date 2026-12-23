<script lang="ts" module>
	export interface Fit {
		zoom: number;
		shift_x: number;
		shift_y: number;
	}
</script>

<script lang="ts">
	/** Lays today's picture under the old one, half seen through, until the two agree. */
	import { pictureUrl } from '#lib/tour/files.ts';

	interface Side {
		id: string;
		width: number | null;
		height: number | null;
	}
	let dialog: HTMLDialogElement;
	let then = $state<Side | null>(null);
	let now = $state<Side | null>(null);
	let fit = $state<Fit>({ zoom: 1, shift_x: 0, shift_y: 0 });
	let see = $state(50);
	let answer: ((fit: Fit | null) => void) | null = null;
	let frame = $state<HTMLElement>();

	export function lineUp(old: Side, today: Side, from: Fit): Promise<Fit | null> {
		[then, now, fit, see] = [old, today, { zoom: from.zoom, shift_x: from.shift_x, shift_y: from.shift_y }, 50];
		dialog.showModal();
		return new Promise((resolve) => (answer = resolve));
	}
	function finish(result: Fit | null) {
		answer?.(result);
		answer = null;
		dialog.close();
	}
	const round = (value: number) => Math.round(Math.min(1, Math.max(-1, value)) * 1000) / 1000;
	function nudge(event: KeyboardEvent) {
		const step = event.shiftKey ? 0.02 : 0.003;
		const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
		if (by) {
			event.preventDefault();
			fit.shift_x = round(fit.shift_x + by[0]);
			fit.shift_y = round(fit.shift_y + by[1]);
		}
	}
	function drag(event: PointerEvent) {
		if (!frame) return;
		if (event.type === 'pointerdown') return frame.setPointerCapture(event.pointerId);
		if (!event.buttons) return;
		fit.shift_x = round(fit.shift_x + event.movementX / frame.clientWidth);
		fit.shift_y = round(fit.shift_y + event.movementY / frame.clientHeight);
	}
</script>

<dialog bind:this={dialog} aria-labelledby="lineup-title" onclose={() => finish(null)}>
	<h2 id="lineup-title">Line up the two pictures</h2>
	<p class="muted">Pick one thing that has not moved, such as a corner of a roof. Move today’s picture until that corner sits under the old one, then make it larger or smaller until the rest agrees.</p>
	{#if then && now}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
		<div class="frame" bind:this={frame} tabindex="0" role="application" aria-label="Today’s picture under the old one. The arrow keys move it. Hold Shift for larger steps." onkeydown={nudge} onpointerdown={drag} onpointermove={drag} style:aspect-ratio="{then.width ?? 4} / {then.height ?? 3}">
			<img src={pictureUrl(now.id)} alt="" draggable="false" style:transform="translate({fit.shift_x * 100}%, {fit.shift_y * 100}%) scale({fit.zoom})" />
			<img src={pictureUrl(then.id)} alt="" draggable="false" style:opacity={see / 100} />
		</div>
	{/if}
	<div class="sliders">
		<label>See through the old picture <input type="range" min="0" max="100" bind:value={see} /></label>
		<label>Size of today’s picture <input type="range" min="0.5" max="3" step="0.005" bind:value={fit.zoom} /></label>
		<label>Left and right <input type="range" min="-0.6" max="0.6" step="0.001" bind:value={fit.shift_x} /></label>
		<label>Up and down <input type="range" min="-0.6" max="0.6" step="0.001" bind:value={fit.shift_y} /></label>
	</div>
	<div class="row">
		<button type="button" class="btn" onclick={() => finish({ ...fit })}>Keep it like this</button>
		<button type="button" class="btn quiet" onclick={() => (fit = { zoom: 1, shift_x: 0, shift_y: 0 })}>Start over</button>
		<button type="button" class="btn quiet" onclick={() => finish(null)}>Cancel</button>
	</div>
</dialog>

<style>
	dialog {
		width: min(100vw - 1.5rem, 56rem);
		padding: 1.25rem;
		border: 1px solid var(--rule);
		border-radius: var(--r-2);
		background: var(--ground);
		color: var(--ink);
	}
	h2 {
		margin: 0 0 0.4rem;
		font-size: 1.5rem;
	}
	.frame {
		position: relative;
		max-height: 58vh;
		margin: 0.75rem auto;
		overflow: hidden;
		border-radius: var(--r);
		background: var(--wash);
		cursor: move;
		touch-action: none;
	}
	img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.sliders {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: 0.5rem 1.5rem;
		margin-bottom: 1rem;
	}
	.sliders input {
		display: block;
		width: 100%;
		min-height: 2rem;
		accent-color: var(--accent-text);
	}
</style>
