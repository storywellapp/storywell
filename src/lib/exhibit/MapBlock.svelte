<script lang="ts">
	/** Places on a drawn grid, or on the archive's own street map where it has one. No map company is asked for anything, so none learns who is looking. */
	import { inline, typeset } from '#lib/shared/markdown.ts';
	import Head from './Head.svelte';
	import { drawMap } from './layout.ts';
	import { getSite } from './site.ts';
	import Spans from './Spans.svelte';
	import type { ExhibitBlock } from './types.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { block, level }: { block: Extract<ExhibitBlock, { kind: 'map' }>; level: number } = $props();
	const site = getSite();
	const drawn = $derived(drawMap(block.places, t));
	const uid = $props.id();
	const placeUrl = (id: string) => `${site.base}/p/${encodeURIComponent(id)}`;
</script>

<div class="sw-block sw-places">
	<Head title={block.title} body={block.body} {level} />
	<div class={['sw-places-body', !drawn && 'sw-places-undrawn']}>
		<ol class="sw-place-list">
			{#each block.places as { thing, caption }, index (thing.id)}
				<li class="sw-place" data-place={thing.id}>
					<span class="sw-place-number" aria-hidden="true">{index + 1}</span>
					<p class="sw-label-title"><a href={placeUrl(thing.id)}>{thing.name}</a></p>
					{#if thing.summary}<p lang={t.own(thing.summary)} class="sw-label-made">{typeset(thing.summary)}</p>{/if}
					{#if caption}<p class="sw-label-caption"><Spans nodes={inline(caption)} /></p>{/if}
					{#if !thing.point}
						<p class="sw-label-credit">{t('Not drawn on the map.')}</p>
					{:else if thing.point.approximate}
						<p class="sw-label-credit">{t('Shown as an area. The exact place is not given.')}</p>
					{/if}
				</li>
			{/each}
		</ol>
		{#if site.map && drawn}
			{@render site.map(block.places)}
		{:else if drawn}
			<svg class="sw-map" role="group" aria-label={t.n(drawn.spots.length, 'A drawn map of one place, which is listed beside it', 'A drawn map of {n} places, which are listed beside it')}>
				<defs>
					<pattern id="{uid}-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
						<line x1="0" y1="0" x2="0" y2="6" class="sw-map-hatch" />
					</pattern>
				</defs>
				<g class="sw-map-grid">
					{#each drawn.across as x (x)}<line x1="{x}%" x2="{x}%" y1="0" y2="100%" />{/each}
					{#each drawn.down as y (y)}<line x1="0" x2="100%" y1="{y}%" y2="{y}%" />{/each}
				</g>
				{#each drawn.spots as spot (spot.id)}
					<a class={['sw-spot', spot.approximate && 'sw-spot-area']} href={placeUrl(spot.id)} data-place={spot.id} tabindex="-1">
						<title>{spot.name}</title>
						{#if spot.approximate}
							<circle class="sw-map-area" cx="{spot.x}%" cy="{spot.y}%" r="{spot.r}%" />
							<circle fill="url(#{uid}-hatch)" cx="{spot.x}%" cy="{spot.y}%" r="{spot.r}%" />
							<text class="sw-map-number" x="{spot.x}%" y="{spot.y}%" dy="0.35em" text-anchor="middle">{spot.n}</text>
							{#if spot.showName}<text class="sw-map-name" x="{spot.x}%" y="{spot.y}%" dy="1.75em" text-anchor="middle">{spot.name}</text>{/if}
						{:else}
							<circle class="sw-map-reach" cx="{spot.x}%" cy="{spot.y}%" r="22" />
							<circle class="sw-map-dot" cx="{spot.x}%" cy="{spot.y}%" r="5" />
							<text class="sw-map-number" x="{spot.x}%" y="{spot.y}%" dx={spot.left ? '-0.8em' : '0.8em'} dy="0.35em" text-anchor={spot.left ? 'end' : 'start'}
								>{#if spot.left}{#if spot.showName}<tspan class="sw-map-name">{spot.name}&#160;&#160;</tspan>{/if}{spot.n}{:else}{spot.n}{#if spot.showName}<tspan class="sw-map-name">&#160;&#160;{spot.name}</tspan>{/if}{/if}</text
							>
						{/if}
					</a>
				{/each}
				<g class="sw-map-scale">
					<svg x="3%" y="94%" width="{drawn.bar}%" height="1" overflow="visible">
						<path d="M0-4V4" /><line x1="0" x2="100%" y1="0" y2="0" />
						<svg x="100%" overflow="visible"><path d="M0-4V4" /><text x="0.7em" dy="0.35em">{drawn.barLabel}</text></svg>
					</svg>
					<svg x="97%" y="6%" overflow="visible"><path class="sw-map-north" d="M0-8 4 6 0 3-4 6Z" /><text x="0" y="1.7em" text-anchor="middle">N</text></svg>
				</g>
			</svg>
		{/if}
	</div>
</div>
