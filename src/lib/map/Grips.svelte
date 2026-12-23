<script lang="ts" module>
	import type { Spot } from '#lib/shared/route.ts';

	export interface Grip {
		id: string;
		spot: Spot;
		look: 'bend' | 'add' | 'corner' | 'middle' | 'pair';
		label: string;
		text?: string;
	}
</script>

<script lang="ts">
	/** Handles on the map that a steward can drag, or move with the arrow keys. */
	import type { Map as GLMap } from 'maplibre-gl';

	let { map, grips, onmove, onremove }: { map: GLMap; grips: Grip[]; onmove: (id: string, spot: Spot, done: boolean) => void; onremove?: (id: string) => void } = $props();

	let layer = $state.raw<HTMLDivElement>();
	let held: { id: string; dx: number; dy: number; x: number; y: number; moved: boolean } | null = null;
	/** The last press that moved nothing. Two on the same handle take it away. Phones have no double click of their own. */
	let pressed = { id: '', when: 0 };
	/** A finger is never quite still. Less than this is a press. */
	const STILL = 6;

	/** Each handle is 44 pixels across, so the middle of one that is this far off is not under another. */
	const CLOSE = 28;

	function settle() {
		const taken: { x: number; y: number }[] = [];
		const all = [...((layer?.children ?? []) as HTMLCollectionOf<HTMLElement>)].map((el) => ({ el, extra: el.dataset.look === 'add', ...map.project([Number(el.dataset.lng), Number(el.dataset.lat)]) }));
		// What a steward has placed comes first. The others wait until the map is close enough for them.
		for (const { el, extra, x, y } of all.sort((p, q) => Number(p.extra) - Number(q.extra))) {
			el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
			const crowded = extra && el.dataset.grip !== held?.id && taken.some((other) => Math.max(Math.abs(other.x - x), Math.abs(other.y - y)) < CLOSE);
			el.toggleAttribute('data-crowded', crowded);
			if (!crowded) taken.push({ x, y });
		}
	}
	$effect(() => {
		if (!layer) return;
		const mine = layer;
		map.getCanvasContainer().appendChild(mine);
		map.on('render', settle);
		// Heard here, on the way up, so that the map underneath never hears of a press on a handle.
		// Svelte's own handlers listen at the top of the page, which is too late for that.
		const grip = (event: Event) => grips.find(({ id }) => id === (event.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id);
		const hear: { [name: string]: (event: never) => void } = {
			pointerdown: (event: PointerEvent) => down(event, grip(event)),
			pointermove: move,
			pointerup: up,
			pointercancel: () => (held = null),
			keydown: (event: KeyboardEvent) => key(event, grip(event))
		};
		const names = [...Object.keys(hear), 'mousedown', 'touchstart', 'click', 'dblclick'];
		const listen = (event: Event) => {
			event.stopPropagation();
			hear[event.type]?.(event as never);
		};
		for (const name of names) mine.addEventListener(name, listen, { passive: name === 'touchstart' });
		return () => {
			for (const name of names) mine.removeEventListener(name, listen);
			map.off('render', settle);
			mine.remove();
		};
	});
	$effect(() => {
		void grips;
		settle();
	});

	const under = (event: PointerEvent): Spot => {
		const frame = map.getCanvasContainer().getBoundingClientRect();
		const { lng, lat } = map.unproject([event.clientX - frame.left - held!.dx, event.clientY - frame.top - held!.dy]);
		return [lng, lat];
	};
	function down(event: PointerEvent, grip: Grip | undefined) {
		if (event.button || !grip) return;
		const frame = map.getCanvasContainer().getBoundingClientRect();
		const at = map.project(grip.spot);
		held = { id: grip.id, dx: event.clientX - frame.left - at.x, dy: event.clientY - frame.top - at.y, x: event.clientX, y: event.clientY, moved: false };
		(event.target as HTMLElement).closest('button')?.setPointerCapture(event.pointerId);
	}
	function move(event: PointerEvent) {
		if (!held || (!held.moved && Math.hypot(event.clientX - held.x, event.clientY - held.y) < STILL)) return;
		held.moved = true;
		onmove(held.id, under(event), false);
	}
	function up(event: PointerEvent) {
		if (!held) return;
		const { id, moved } = held;
		const spot = under(event);
		held = null;
		if (moved) return onmove(id, spot, true);
		const twice = pressed.id === id && event.timeStamp - pressed.when < 450;
		pressed = { id: twice ? '' : id, when: event.timeStamp };
		if (twice) onremove?.(id);
	}
	const STEPS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
	function key(event: KeyboardEvent, grip: Grip | undefined) {
		if (!grip) return;
		if (onremove && (event.key === 'Delete' || event.key === 'Backspace')) {
			event.preventDefault();
			onremove(grip.id);
		}
		const step = STEPS[event.key];
		if (!step) return;
		event.preventDefault();
		const far = event.shiftKey ? 40 : 8;
		const at = map.project(grip.spot);
		const { lng, lat } = map.unproject([at.x + step[0] * far, at.y + step[1] * far]);
		onmove(grip.id, [lng, lat], true);
	}
</script>

<div class="grips" bind:this={layer}>
	{#each grips as grip (grip.id)}
		<div class="at" data-lng={grip.spot[0]} data-lat={grip.spot[1]} data-look={grip.look} data-grip={grip.id}>
			<button type="button" class={grip.look} data-id={grip.id} aria-label={grip.label} title={grip.label}><span>{grip.text ?? ''}</span></button>
		</div>
	{/each}
</div>

<style>
	.grips {
		position: absolute;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
		z-index: 3;
	}
	.at {
		position: absolute;
		width: 0;
		height: 0;
	}
	.at:not([data-look='add']) {
		z-index: 1;
	}
	.at:global([data-crowded]) {
		visibility: hidden;
	}
	button {
		position: absolute;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		margin: -22px 0 0 -22px;
		padding: 0;
		border: 0;
		background: none;
		cursor: grab;
		pointer-events: auto;
		touch-action: none;
	}
	button:active {
		cursor: grabbing;
	}
	span {
		display: grid;
		place-items: center;
		width: 16px;
		height: 16px;
		border: 3px solid var(--accent-text);
		border-radius: 50%;
		background: var(--raised);
		color: var(--raised);
		font: 700 0.75rem/1 var(--sans);
		box-shadow: 0 1px 4px rgb(20 22 26 / 35%);
		transition: transform 120ms ease-out;
	}
	button:hover span,
	button:focus-visible span {
		transform: scale(1.25);
	}
	.add span {
		width: 11px;
		height: 11px;
		border-width: 2px;
	}
	.corner span {
		border-radius: 4px;
	}
	.middle span,
	.pair span {
		width: 24px;
		height: 24px;
		border: 2px solid var(--raised);
		background: var(--accent-text);
	}
	@media (prefers-reduced-motion: reduce) {
		span {
			transition: none;
		}
	}
</style>
