<script lang="ts">
	import { isPage, pictureShape, tile } from '#lib/shared/tile.ts';
	import { kindLabel } from '#lib/shared/vocab.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let {
		thumb,
		title,
		kind,
		noted = false,
		shape = null,
		eager = false
	}: { thumb: string | null; title: string; kind: string; date?: string; noted?: boolean; shape?: number | null; eager?: boolean } = $props();
	const drawn = $derived(tile(kind, title));
	const sound = $derived(drawn.numbers.map((n, i) => 8 + 56 * n * Math.sin((Math.PI * (i + 1)) / 41)));
</script>

<!-- With its shape known, the picture's place is held, and nothing jumps when it arrives. -->
<span class="face" class:pictured={thumb} class:sheet-face={thumb && isPage(kind, title)} style="--s: {(shape ?? pictureShape(kind, title, thumb)).toFixed(3)}; --tone: var(--tile-{drawn.tone})">
	{#if thumb}
		<img src="/file/{thumb}/thumb" alt="" loading={eager ? undefined : 'lazy'} decoding="async" />
	{:else}
		<!-- With no picture to show, a drawing of the sort of thing it is. -->
		<svg viewBox="0 0 200 140" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
			{#if noted}
				<path class="line" d="M60 45h80M60 65h80M60 85h50" />
			{:else if drawn.art === 'sound'}
				{#each sound as tall, i}<rect x={22 + i * 3.95} y={70 - tall / 2} width="2.3" height={tall} rx="1.15" />{/each}
			{:else if drawn.art === 'paper'}
				<g transform="rotate({(drawn.numbers[0] * 7 - 3.5).toFixed(1)} 100 70)">
					<rect class="sheet back" x="66" y="16" width="78" height="104" rx="2" />
					<rect class="sheet" x="58" y="20" width="78" height="104" rx="2" />
					{#each drawn.numbers.slice(0, 9) as n, i}<path class="line thin" d="M67 {34 + i * 9.4}h{i === 0 ? 34 : 38 + n * 20}" />{/each}
				</g>
			{:else if drawn.art === 'film'}
				<rect class="sheet" x="38" y="26" width="124" height="88" rx="6" /><path d="M88 50v40l34-20z" />
			{:else if drawn.art === 'map'}
				{#each [0, 1, 2, 3] as i}<path class="line" d="M20 {38 + i * 22}q35 {-24 + drawn.numbers[i] * 48} 80 0t80 {drawn.numbers[i + 4] * 20 - 10}" />{/each}
				<circle cx={80 + drawn.numbers[9] * 50} cy="66" r="8" />
			{:else if drawn.art === 'picture'}
				<rect class="sheet" x="44" y="22" width="112" height="96" rx="2" /><path d="M54 106l30-36 22 24 14-14 26 26z" /><circle cx="126" cy="48" r="8" />
			{:else}
				<path class="line" d="M84 30h32M88 30v14c0 12-22 18-22 42 0 16 14 28 34 28s34-12 34-28c0-24-22-30-22-42V30M69 78h62" />
			{/if}
		</svg>
		<span class="kind">{noted ? t('Read the note first') : t(kindLabel(kind))}</span>
	{/if}
</span>

<style>
	.face {
		position: relative;
		display: block;
		width: 100%;
		aspect-ratio: var(--s);
		overflow: hidden;
		border-radius: var(--r);
		background: var(--tone);
		color: var(--ink);
	}
	.pictured {
		background: var(--wash);
	}
	/* Pale pages need an edge to stand off the page. */
	.face::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
		box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--ink) 11%, transparent);
	}
	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	/* A page is read from its top. */
	.sheet-face img {
		object-position: top;
	}
	svg {
		position: absolute;
		inset: 10% 8% 16%;
		width: 84%;
		height: 74%;
		fill: currentColor;
	}
	.line {
		fill: none;
		stroke: currentColor;
		stroke-width: 3.2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.thin {
		stroke-width: 2;
		opacity: 0.55;
	}
	.sheet {
		fill: var(--raised);
		stroke: currentColor;
		stroke-width: 1.6;
	}
	.back {
		opacity: 0.6;
	}
	.kind {
		position: absolute;
		left: 0.75rem;
		bottom: 0.55rem;
		font: 600 0.82rem/1.2 var(--sans);
	}
</style>
