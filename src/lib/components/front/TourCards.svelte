<script lang="ts">
	import type { FrontTour } from '#lib/server/front.ts';
	import { fitted } from '#lib/tour/tell.ts';
	import Icon from '../Icon.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { tours, heading = 'h3' }: { tours: Pick<FrontTour, 'collection' | 'slug' | 'title' | 'summary' | 'length_note' | 'stops' | 'picture' | 'points'>[]; heading?: 'h2' | 'h3' } = $props();
</script>

<ul class={['plain tours', { one: tours.length === 1 }]}>
	{#each tours as tour (tour.collection + tour.slug)}
		{const line = $derived(tour.points.length > 1 ? fitted(tour.points) : null)}
		<li class="come">
			<a href="/c/{tour.collection}/tours/{tour.slug}">
				<span class={['art', { bare: !tour.picture }]}>
					{#if tour.picture}<img src="/file/{tour.picture.id}/cover?size=web" alt="" loading="lazy" decoding="async" />{/if}
					{#if line}
						<svg viewBox="0 0 100 100" aria-hidden="true">
							<path d="M{line.map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}" pathLength="1" />
							{#each line as { x, y }, index (index)}<circle cx={x} cy={y} r={index === 0 ? 4.6 : 3.4} class={{ first: index === 0 }} />{/each}
						</svg>
					{/if}
				</span>
				<span class="words">
					<svelte:element this={heading} lang={t.own(tour.title)} class="title">{tour.title}</svelte:element>
					{#if tour.summary}<span lang={t.own(tour.summary)} class="muted">{tour.summary}</span>{/if}
					<span class="facts"><Icon name="walk" size={18} /> {[tour.length_note, t.n(tour.stops, '{n} stop', '{n} stops')].filter(Boolean).join(' · ')}</span>
				</span>
			</a>
		</li>
	{/each}
</ul>

<style>
	.tours {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 25rem), 1fr));
		gap: 1.5rem;
	}
	a {
		display: grid;
		height: 100%;
		overflow: hidden;
		background: var(--raised);
		border: 1px solid var(--rule);
		border-radius: var(--r-3);
		text-decoration: none;
		transition:
			transform 0.3s var(--ease),
			box-shadow 0.3s;
	}
	a:hover {
		transform: translateY(-4px);
		box-shadow: var(--lift-2);
	}
	.one a {
		grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
		align-items: center;
	}
	.art {
		position: relative;
		display: block;
		width: 100%;
		min-height: 15rem;
		aspect-ratio: 16 / 10;
		overflow: hidden;
		background: var(--c4);
	}
	.one .art {
		height: 100%;
		min-height: clamp(15rem, 36vw, 27rem);
		aspect-ratio: auto;
	}
	.art img {
		position: absolute;
		width: 100%;
		height: 100%;
		object-fit: cover;
		transition: transform 0.8s var(--ease);
	}
	a:hover img {
		transform: scale(1.04);
	}
	.art svg {
		position: absolute;
		right: 0.9rem;
		bottom: 0.9rem;
		width: min(9rem, 40%);
		padding: 0.5rem;
		background: color-mix(in oklab, var(--raised) 92%, transparent);
		border-radius: var(--r-2);
	}
	/* With no photograph, the route itself is the picture. */
	.art.bare svg {
		inset: 0;
		width: 100%;
		height: 100%;
		padding: 1.5rem;
		color: var(--on-c4);
		background: none;
	}
	.art.bare path {
		stroke: var(--on-c4);
		stroke-width: 1.6;
	}
	.art.bare circle {
		fill: var(--on-c4);
	}
	.art.bare circle.first {
		fill: var(--on-c4);
		stroke: var(--c4);
		stroke-width: 1.6;
		r: 5.2px;
	}
	.art path {
		fill: none;
		stroke: var(--ink);
		stroke-width: 2.4;
		stroke-linecap: round;
		stroke-linejoin: round;
		stroke-dasharray: 1;
	}
	a:hover path {
		animation: draw 1.4s var(--ease);
	}
	@keyframes draw {
		from {
			stroke-dashoffset: 1;
		}
		to {
			stroke-dashoffset: 0;
		}
	}
	circle {
		fill: var(--ink);
	}
	circle.first {
		fill: var(--accent);
	}
	.words {
		display: grid;
		align-content: start;
		gap: 0.5rem;
		padding: 1.35rem 1.5rem 1.6rem;
	}
	.one .words {
		padding: clamp(1.5rem, 3.4vw, 3rem);
	}
	.title {
		font-size: calc(clamp(1.5rem, 2.4vw, 2.1rem) * var(--title-size));
		line-height: calc(var(--title-lead) + 0.06);
	}
	.facts {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-weight: 600;
		font-size: 0.97rem;
	}
	@media (max-width: 52rem) {
		.one a {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
