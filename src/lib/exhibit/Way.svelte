<script lang="ts">
	/** The stops of a walking tour as a list, beside the way drawn from one to the next. */
	import { translator } from '#lib/i18n/context.ts';
	import { typeset } from '#lib/shared/markdown.ts';
	import type { ExhibitTour } from './types.ts';
	import { drawWay } from './way.ts';

	const t = translator();
	let { tour }: { tour: ExhibitTour } = $props();
	const drawn = $derived(drawWay({ ...tour, streets: tour.streets ?? null }));
	const uid = $props.id();
	const kept = $derived(tour.stops.filter((stop) => !stop.point).length);
</script>

<div class="sw-block sw-way">
	<div class={['sw-way-body', !drawn && 'sw-way-undrawn']}>
		{#if drawn}
			<div class="sw-way-drawing">
				<svg class="sw-map sw-way-map" role="group" aria-label={t('A drawn map of the way. The stops are listed beside it.')} style="--sw-map-shape:{drawn.shape}">
					<defs>
						<pattern id="{uid}-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
							<line x1="0" y1="0" x2="0" y2="6" class="sw-map-hatch" />
						</pattern>
					</defs>
					<svg viewBox="0 0 900 {drawn.high}" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">
						{#each drawn.streets as { kind, d } (kind)}<path class="sw-street sw-street-{kind}" {d} />{/each}
						{#if drawn.route}<path class="sw-way-line" d={drawn.route} />{/if}
					</svg>
					<g class="sw-street-names" aria-hidden="true">
						{#each drawn.names as { text, x, y, angle } (text)}<svg x="{x}%" y="{y}%" overflow="visible"><text transform="rotate({angle})" dy="0.33em" text-anchor="middle">{text}</text></svg>{/each}
					</g>
					{#each drawn.spots as spot (spot.n)}
						<a class="sw-way-spot" href="#stop-{spot.n}" tabindex="-1">
							<title>{spot.n}. {spot.name}</title>
							{#if spot.approximate}
								<circle class="sw-map-area" cx="{spot.x}%" cy="{spot.y}%" r="{spot.r}%" />
								<circle fill="url(#{uid}-hatch)" cx="{spot.x}%" cy="{spot.y}%" r="{spot.r}%" />
								<text class="sw-map-number" x="{spot.x}%" y="{spot.y}%" dy="0.35em" text-anchor="middle">{spot.n}</text>
							{:else}
								{#if spot.lift}<circle class="sw-way-exact" cx="{spot.x}%" cy="{spot.y}%" r="3.5" />{/if}
								<g transform={spot.lift ? `translate(0 ${spot.lift * 15})` : undefined}>
									<circle class="sw-way-dot" cx="{spot.x}%" cy="{spot.y}%" r="11" />
									<text class="sw-way-number" x="{spot.x}%" y="{spot.y}%" dy="0.35em" text-anchor="middle">{spot.n}</text>
								</g>
							{/if}
						</a>
					{/each}
					<g class="sw-map-scale" aria-hidden="true">
						<svg x="3%" y="94%" width="{drawn.bar}%" height="1" overflow="visible">
							<path d="M0-4V4" /><line x1="0" x2="100%" y1="0" y2="0" />
							<svg x="100%" overflow="visible"><path d="M0-4V4" /><text x="0.7em" dy="0.35em">{drawn.barLabel}</text></svg>
						</svg>
						<svg x="97%" y="8%" overflow="visible"><path class="sw-map-north" d="M0-8 4 6 0 3-4 6Z" /><text x="0" y="1.7em" text-anchor="middle">N</text></svg>
					</g>
				</svg>
				{#if tour.from_streets}<p class="sw-credit sw-way-credit"><a href="https://www.openstreetmap.org/copyright" rel="noreferrer noopener">{t('Streets © OpenStreetMap contributors')}</a></p>{/if}
			</div>
		{/if}
		<nav class="sw-rooms" aria-label={t('The stops')}>
			<ol>
				{#each tour.stops as stop (stop.n)}<li><a href="#stop-{stop.n}"><span class="sw-way-n">{stop.n}</span> <span>{typeset(stop.name)}</span></a></li>{/each}
			</ol>
			{#if drawn && kept}<p class="sw-part">{t.n(kept, 'One stop is not drawn on the map, out of respect for the people closest to it.', '{n} stops are not drawn on the map, out of respect for the people closest to them.')}</p>{/if}
		</nav>
	</div>
</div>
