<script lang="ts">
	/**
	 * A drawn map with no tiles from anywhere else, so looking at it tells no
	 * map company where anyone is or what they are reading about.
	 */
	interface Spot {
		id: string;
		name: string;
		lat: number;
		lng: number;
		approximate: boolean;
		n?: number;
		href?: string;
	}

	let {
		points,
		route = false,
		you = null,
		current = null,
		height = 360,
		label = 'Map'
	}: { points: Spot[]; route?: boolean; you?: { lat: number; lng: number } | null; current?: string | null; height?: number; label?: string } = $props();

	const uid = $props.id();
	const PAD = 46;
	// Rounding to two decimal places leaves a point within about 600 meters.
	const APPROX_METERS = 600;
	const M_PER_DEG = 111320;

	let measured = $state(0);
	const WIDTH = $derived(measured || 800);
	const tall = $derived(Math.round(Math.min(height, Math.max(220, WIDTH * 0.78))));

	const frame = $derived.by(() => {
		if (!points.length && !you) return null;
		const exact = points.filter((p) => !p.approximate);
		// Fit the map to the exact points when there are some. Approximate areas
		// are drawn faintly behind and may run off the edge.
		const fit = [...(exact.length ? exact : points), ...(you ? [you] : [])];
		const midLat = fit.reduce((sum, p) => sum + p.lat, 0) / fit.length;
		const k = Math.cos((midLat * Math.PI) / 180);
		const xs = fit.map((p) => p.lng * k * M_PER_DEG);
		const ys = fit.map((p) => p.lat * M_PER_DEG);
		const extra = exact.length ? 0 : APPROX_METERS;
		const minX0 = Math.min(...xs) - extra;
		const maxX0 = Math.max(...xs) + extra;
		const minY0 = Math.min(...ys) - extra;
		const maxY0 = Math.max(...ys) + extra;
		const innerW = WIDTH - PAD * 2;
		const innerH = tall - PAD * 2;
		const scale = Math.min(innerW / Math.max(maxX0 - minX0, 300), innerH / Math.max(maxY0 - minY0, 300 * (innerH / innerW)));
		const cx = (minX0 + maxX0) / 2;
		const cy = (minY0 + maxY0) / 2;
		const project = (p: { lat: number; lng: number }) => ({
			x: WIDTH / 2 + (p.lng * k * M_PER_DEG - cx) * scale,
			y: tall / 2 - (p.lat * M_PER_DEG - cy) * scale
		});
		const span = innerW / scale;
		const target = span / 4;
		const steps = [25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 50000, 100000];
		const meters = steps.reduce((best, step) => (Math.abs(step - target) < Math.abs(best - target) ? step : best), steps[0]);
		const barLabel = meters >= 1609 ? `${(meters / 1609.34).toFixed(meters >= 16000 ? 0 : 1)} mi` : `${Math.round((meters * 3.28084) / 50) * 50} ft`;
		return { project, scale, bar: meters * scale, barLabel, grid: meters * scale };
	});

	// An approximate area too big for this map's scale says nothing useful on it,
	// so it is left to the list beside the map.
	const placed = $derived(
		frame
			? points
					.map((p) => ({ ...p, ...frame.project(p) }))
					.filter((p) => !p.approximate || APPROX_METERS * frame.scale <= Math.min(WIDTH, tall) * 0.3)
			: []
	);
	// The walking line joins exact stops only, so nobody is routed to a guess.
	const path = $derived.by(() => {
		if (!route) return '';
		const exact = placed.filter((p) => !p.approximate);
		return exact.length > 1 ? exact.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') : '';
	});
	// Names go where they fit. Numbered maps leave names to the list beside them.
	const labels = $derived.by(() => {
		const taken: { x: number; y: number; w: number }[] = [];
		const out = new Set<string>();
		const ordered = [...placed].sort((a, b) => Number(b.id === current) - Number(a.id === current));
		for (const p of ordered) {
			if (!p.name || (p.n && p.id !== current)) continue;
			const w = p.name.length * 7 + 8;
			const box = { x: p.x + 12, y: p.y - 8, w };
			if (box.x + w > WIDTH - 4) box.x = p.x - 12 - w;
			const clash = taken.some((t) => Math.abs(t.y - box.y) < 16 && box.x < t.x + t.w && t.x < box.x + box.w);
			if (!clash) {
				taken.push(box);
				out.add(p.id);
			}
		}
		return out;
	});
	const me = $derived(frame && you ? frame.project(you) : null);
</script>

<div class="wrap" bind:clientWidth={measured}>
{#if frame}
	<svg class="map" viewBox="0 0 {WIDTH} {tall}" role={points.some((p) => p.href) ? 'group' : 'img'} aria-label="{label}: {points.map((p) => p.name).join(', ')}">
		<defs>
			<pattern id="grid-{uid}" width={frame.grid} height={frame.grid} patternUnits="userSpaceOnUse">
				<path d="M {frame.grid} 0 L 0 0 0 {frame.grid}" class="grid" />
			</pattern>
			<pattern id="hatch-{uid}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
				<line x1="0" y1="0" x2="0" y2="6" class="hatch" />
			</pattern>
		</defs>
		<rect width={WIDTH} height={tall} class="ground" />
		<rect width={WIDTH} height={tall} fill="url(#grid-{uid})" />

		{#if path}<path d={path} class="route" />{/if}

		{#each placed as p (p.id)}
			<a href={p.href} class="spot" class:current={p.id === current} class:approx={p.approximate} aria-label={p.n ? `${p.n}. ${p.name}` : p.name}>
				<title>{p.name}{p.approximate ? ' (approximate)' : ''}</title>
				{#if p.approximate}
					<circle cx={p.x} cy={p.y} r={Math.max(16, APPROX_METERS * frame.scale)} class="area" />
					<circle cx={p.x} cy={p.y} r={Math.max(16, APPROX_METERS * frame.scale)} fill="url(#hatch-{uid})" />
				{:else}
					<circle cx={p.x} cy={p.y} r="13" class="halo" />
					<circle cx={p.x} cy={p.y} r={p.n ? 11 : 6} class="dot" />
				{/if}
				{#if p.n && !p.approximate}
					<text x={p.x} y={p.y + 4} class="num">{p.n}</text>
				{:else if p.n}
					<text x={p.x} y={p.y + 4} class="num approx-num">{p.n}</text>
				{/if}
				{#if labels.has(p.id)}
					{@const right = p.x + 12 + p.name.length * 7 + 8 <= WIDTH - 4}
					<text x={right ? p.x + (p.n ? 17 : 12) : p.x - (p.n ? 17 : 12)} y={p.y - (p.n ? 10 : 8)} class="name" text-anchor={right ? 'start' : 'end'}>{p.name}</text>
				{/if}
			</a>
		{/each}

		{#if me}
			<circle cx={me.x} cy={me.y} r="14" class="you-halo" />
			<circle cx={me.x} cy={me.y} r="6" class="you" />
			<text x={me.x + 12} y={me.y + 18} class="you-label">You</text>
		{/if}

		<g transform="translate(20, {tall - 20})" class="scale">
			<line x1="0" y1="0" x2={frame.bar} y2="0" />
			<line x1="0" y1="-4" x2="0" y2="4" />
			<line x1={frame.bar} y1="-4" x2={frame.bar} y2="4" />
			<text x={frame.bar + 8} y="4">{frame.barLabel}</text>
		</g>
		<g transform="translate({WIDTH - 26}, 30)" class="north">
			<path d="M0,-14 L6,6 L0,2 L-6,6 Z" />
			<text x="0" y="22">N</text>
		</g>
	</svg>
{/if}
</div>

<style>
	.wrap {
		width: 100%;
	}
	.map {
		display: block;
		width: 100%;
		height: auto;
		border: 1px solid var(--rule);
		border-radius: 6px;
		font-family: var(--sans);
	}
	.ground {
		fill: var(--raised);
	}
	.grid {
		fill: none;
		stroke: var(--rule);
		stroke-width: 1;
	}
	.hatch {
		stroke: var(--accent-text);
		stroke-width: 1;
		opacity: 0.18;
	}
	.route {
		fill: none;
		stroke: var(--accent-text);
		stroke-width: 2;
		stroke-dasharray: 2 7;
		stroke-linecap: round;
		opacity: 0.8;
	}
	.area {
		fill: color-mix(in srgb, var(--accent-text) 7%, transparent);
		stroke: var(--accent-text);
		stroke-width: 1;
		stroke-dasharray: 3 4;
		opacity: 0.8;
	}
	.halo {
		fill: color-mix(in srgb, var(--accent-text) 12%, transparent);
		opacity: 0;
		transition: opacity 0.2s;
	}
	.dot {
		fill: var(--accent-text);
		stroke: var(--raised);
		stroke-width: 2.5;
	}
	.spot:hover .halo,
	.spot:focus .halo,
	.current .halo {
		opacity: 1;
	}
	.current .dot {
		fill: var(--ink);
	}
	.approx-num {
		fill: var(--accent-text) !important;
	}
	.num {
		/* The dots turn pale in the dark, so the number on them turns dark. */
		fill: var(--raised);
		font-size: 11px;
		font-weight: 600;
		text-anchor: middle;
		pointer-events: none;
	}
	.name {
		fill: var(--ink);
		font-size: 13px;
		paint-order: stroke;
		stroke: var(--raised);
		stroke-width: 4px;
		stroke-linejoin: round;
	}
	.spot {
		cursor: pointer;
	}
	.spot:hover .name {
		fill: var(--accent-text);
	}
	.you {
		fill: #2f6fd6;
		stroke: #fff;
		stroke-width: 2.5;
	}
	.you-halo {
		fill: rgb(47 111 214 / 18%);
	}
	.you-label {
		fill: #2f6fd6;
		font-size: 12px;
		font-weight: 600;
	}
	.scale line {
		stroke: var(--ink-2);
		stroke-width: 1.5;
	}
	.scale text,
	.north text {
		fill: var(--ink-2);
		font-size: 11px;
		font-family: var(--mono);
	}
	.north path {
		fill: var(--ink-2);
	}
	.north text {
		text-anchor: middle;
	}
</style>
