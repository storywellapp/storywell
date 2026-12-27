<script lang="ts">
	/**
	 * A drawn map with no tiles from anywhere else, so looking at it tells no
	 * map company where anyone is or what they are reading about. The streets
	 * under it, when there are some, are kept in the archive itself.
	 */
	import { layStreets, type Streets } from '#lib/shared/streets.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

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
		streets = null,
		height = 360,
		full = false,
		label = t('Map')
	}: { points: Spot[]; route?: boolean; you?: { lat: number; lng: number } | null; current?: string | null; streets?: Streets | null; height?: number; /** As high as asked, however narrow it is. */ full?: boolean; label?: string } = $props();

	const uid = $props.id();
	const PAD = 46;
	// Rounding to two decimal places leaves a point within about 600 meters.
	const APPROX_METERS = 600;
	const M_PER_DEG = 111320;

	let measured = $state(0);
	const WIDTH = $derived(measured || 800);
	const tall = $derived(Math.round(full ? Math.max(height, 220) : Math.min(height, Math.max(220, WIDTH * 0.78))));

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
		// Never less than nothing, for the moment before the page has a width.
		const innerW = Math.max(40, WIDTH - PAD * 2);
		const innerH = Math.max(40, tall - PAD * 2);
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
		const barLabel = meters >= 1609 ? t('{n} mi', { n: (meters / 1609.34).toFixed(meters >= 16000 ? 0 : 1) }) : t('{n} ft', { n: Math.round((meters * 3.28084) / 50) * 50 });
		return { project, scale, bar: meters * scale, barLabel, grid: meters * scale };
	});

	// An approximate area too big for this map's scale says nothing useful on it,
	// so it is left to the list beside the map.
	const placed = $derived(
		frame
			? points
					.map((p) => ({ ...p, ...frame.project(p) }))
					// With nothing exact beside it, the area is all there is to show.
					.filter((p) => !p.approximate || points.every((one) => one.approximate) || APPROX_METERS * frame.scale <= Math.min(WIDTH, tall) * 0.3)
			: []
	);
	// The walking line joins exact stops only, so nobody is routed to a guess.
	const path = $derived.by(() => {
		if (!route) return '';
		const exact = placed.filter((p) => !p.approximate);
		return exact.length > 1 ? exact.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') : '';
	});
	const me = $derived(frame && you ? frame.project(you) : null);
	// Names go where they fit, to the right of the dot or to the left. Numbered maps leave names to the list beside them.
	const labels = $derived.by(() => {
		const taken: { x: number; y: number; w: number }[] = placed.filter((p) => !p.approximate).map((p) => ({ x: p.x - 12, y: p.y - 8, w: 24 }));
		if (me) taken.push({ x: me.x - 14, y: me.y - 8, w: 28 }, { x: me.x + 10, y: me.y + 10, w: 28 });
		const out = new Map<string, 'left' | 'right'>();
		const ordered = [...placed].sort((a, b) => Number(b.id === current) - Number(a.id === current));
		for (const p of ordered) {
			if (!p.name || (p.n && p.id !== current)) continue;
			const w = p.name.length * 7 + 8;
			for (const side of ['right', 'left'] as const) {
				const box = { x: side === 'right' ? p.x + 13 : p.x - 13 - w, y: p.y - 8, w };
				const clash = box.x < 4 || box.x + w > WIDTH - 4 || taken.some((t) => Math.abs(t.y - box.y) < 16 && box.x < t.x + t.w && t.x < box.x + box.w);
				if (clash) continue;
				taken.push(box);
				out.set(p.id, side);
				break;
			}
		}
		return out;
	});
	/** Meters on the ground, then the thinnest and widest it may be drawn. */
	const WIDE = { path: [2, 1, 2], lane: [4, 1.2, 5], street: [8, 1.8, 11], road: [13, 2.8, 17], rail: [2, 1.2, 2.5], river: [6, 2, 12] } as const;
	const across = ([meters, least, most]: readonly [number, number, number]) => Math.min(most, Math.max(least, meters * (frame?.scale ?? 1)));
	const under = $derived.by(() => {
		if (!streets || !frame) return null;
		const taken = placed.flatMap((p) => {
			const dot = { x: p.x, y: p.y, r: p.approximate ? 10 : 15 };
			if (!labels.has(p.id)) return [dot];
			const right = labels.get(p.id) === 'right';
			return [dot, ...Array.from({ length: Math.ceil((p.name.length * 7) / 14) }, (_, i) => ({ x: p.x + (right ? 1 : -1) * (20 + i * 14), y: p.y - 12, r: 10 }))];
		});
		// The scale and the north arrow keep their corners.
		taken.push(...[0, 1, 2, 3].map((i) => ({ x: 20 + (i * (frame.bar + 60)) / 3, y: tall - 20, r: 14 })), { x: WIDTH - 26, y: 32, r: 24 });
		return layStreets(streets, frame.project, WIDTH, tall, taken);
	});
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
		{#if under}
			<g aria-hidden="true">
				<!-- From far off, footpaths are only a tangle. -->
				{#each under.paths.filter(({ kind }) => kind !== 'path' || frame.scale > 0.3) as { kind, area, d } (kind)}
					<path {d} class={kind} stroke-width={area ? 0 : across(WIDE[kind as keyof typeof WIDE])} />
				{/each}
				{#each under.labels as { text, x, y, angle, kind } (text)}
					<text class={['street-name', { wet: kind === 'river' }]} transform="translate({x.toFixed(1)} {y.toFixed(1)}) rotate({angle.toFixed(1)})" dy="3.5">{text}</text>
				{/each}
			</g>
		{:else}
			<rect width={WIDTH} height={tall} fill="url(#grid-{uid})" />
		{/if}

		{#if path}<path d={path} class="route" />{/if}

		{#each placed as p (p.id)}
			<a href={p.href} class={['spot', { current: p.id === current, approx: p.approximate }]}>
				<title>{p.n ? `${p.n}. ` : ''}{p.name}{p.approximate ? t('(approximate)') : ''}</title>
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
					{const right = $derived(labels.get(p.id) === 'right')}
					<text x={right ? p.x + (p.n ? 17 : 12) : p.x - (p.n ? 17 : 12)} y={p.y - (p.n ? 10 : 8)} class="name" text-anchor={right ? 'start' : 'end'}>{p.name}</text>
				{/if}
			</a>
		{/each}

		{#if me}
			<circle cx={me.x} cy={me.y} r="14" class="you-halo" />
			<circle cx={me.x} cy={me.y} r="6" class="you" />
			<text x={me.x + 12} y={me.y + 18} class="you-label">{t('You')}</text>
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
	{#if under}<p class="credit"><a href="https://www.openstreetmap.org/copyright" rel="noreferrer noopener">{t('Streets © OpenStreetMap contributors')}</a></p>{/if}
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
		border-radius: var(--r);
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
	.park,
	.water {
		stroke: none;
		fill: color-mix(in srgb, var(--good) 13%, var(--raised));
	}
	.water {
		fill: color-mix(in srgb, #3f7fa6 24%, var(--raised));
	}
	.path,
	.lane,
	.street,
	.road,
	.rail,
	.river {
		fill: none;
		stroke: color-mix(in srgb, var(--ink) 13%, var(--raised));
		stroke-linejoin: round;
		stroke-linecap: round;
	}
	.path {
		stroke-dasharray: 3 3;
		stroke-linecap: butt;
	}
	.road {
		stroke: color-mix(in srgb, var(--ink) 21%, var(--raised));
	}
	.rail {
		stroke: color-mix(in srgb, var(--ink) 38%, var(--raised));
		stroke-dasharray: 7 4;
		stroke-linecap: butt;
	}
	.river {
		stroke: color-mix(in srgb, #3f7fa6 34%, var(--raised));
	}
	.street-name {
		fill: var(--ink-2);
		font-size: 10.5px;
		text-anchor: middle;
		paint-order: stroke;
		stroke: var(--raised);
		stroke-width: 3px;
		stroke-linejoin: round;
	}
	.street-name.wet {
		fill: color-mix(in srgb, #3f7fa6 75%, var(--ink));
		font-style: italic;
	}
	.credit {
		margin: 0.3rem 0 0;
		font-size: 0.75rem;
		text-align: right;
	}
	.credit a {
		color: var(--ink-3);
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
