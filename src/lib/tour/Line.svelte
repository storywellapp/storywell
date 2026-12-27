<script lang="ts">
	import type { Spot } from '#lib/shared/route.ts';
	import { fitted } from './tell.ts';

	/** The way, drawn as a line with its stops. It stands in for the map where there is none, and small in a corner where there is one. */
	let { stops, route = null, at = -1, walked = 0 }: { stops: { lat: number; lng: number; n: number }[]; route?: Spot[] | null; at?: number; walked?: number } = $props();
	const way = $derived(route && route.length > 1 ? route.map(([lng, lat]) => ({ lat, lng })) : stops);
	const all = $derived(fitted([...way, ...stops], 12));
	const path = $derived(all.slice(0, way.length));
	const dots = $derived(all.slice(way.length));
	const d = $derived(path.length > 1 ? `M${path.map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}` : '');
</script>

<svg viewBox="0 0 100 100" aria-hidden="true">
	{#if d}<path class="way" {d} /><path class="walked" {d} pathLength="1" stroke-dasharray="1" stroke-dashoffset={1 - walked} />{/if}
	{#each dots as { x, y }, i (stops[i].n)}<circle cx={x} cy={y} r={stops[i].n === at ? 5.6 : 3.4} class={{ here: stops[i].n === at }} />{/each}
</svg>

<style>
	svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	path {
		fill: none;
		stroke-linecap: round;
		stroke-linejoin: round;
		vector-effect: non-scaling-stroke;
	}
	.way {
		stroke: rgb(255 255 255 / 40%);
		stroke-width: 2.5px;
	}
	.walked {
		stroke: var(--accent);
		stroke-width: 4px;
	}
	circle {
		fill: #fff;
		transition: r 0.4s var(--spring);
	}
	.here {
		fill: var(--accent);
		stroke: #fff;
		stroke-width: 2px;
		vector-effect: non-scaling-stroke;
	}
</style>
