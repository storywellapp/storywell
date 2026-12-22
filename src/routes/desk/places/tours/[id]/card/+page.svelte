<script lang="ts">
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<svelte:head><title>Field card: {data.tour.title} · Desk</title></svelte:head>

<div class="screen-only spread head">
	<div>
		<h1>Field card</h1>
		<p class="muted">What to photograph and record at each stop. Print it and take it along. The code beside a stop opens it on your phone, if you are signed in there.</p>
	</div>
	<div class="row"><a class="btn quiet" href="/desk/places/tours/{data.tour.id}">Back</a><button class="btn" onclick={() => print()}>Print</button></div>
</div>

<h2 class="tour">{data.tour.title}</h2>
{#snippet job(done: boolean, what: string)}<li><span class="tick" aria-hidden="true">{done ? '✓' : ''}</span><span>{#if done}<span class="visually-hidden">Done: </span>{/if}{what}</span></li>{/snippet}
{#each data.stops as stop (stop.n)}
	<article>
		<div>
			<h3><span class="number">{stop.n}</span> {stop.title}</h3>
			<p class="where">{#if stop.title !== stop.place}{stop.place}. {/if}{#if stop.point}{stop.point}{:else if stop.hidden}This place is kept off maps. Do not photograph anything that shows where it is.{/if}</p>
			<ul>
				{@render job(stop.pictures > 0, 'One plain picture of the spot, from where a visitor will stand.')}
				{@render job(stop.now, stop.then ? `The same view as the old picture (${stop.then.accession}). Stand where the photographer stood, and line up one corner that is still there.` : 'If there is an old picture of this view, the same view today.')}
				{@render job(stop.around, 'A panorama, turning slowly from left to right, with the phone held upright.')}
				{@render job(stop.voice !== '', stop.voice ? `The voice: ${stop.voice}.` : 'A voice, a minute or less. Get out of the wind, and ask the speaker to say that they agree.')}
				{@render job(stop.landmark !== '', stop.landmark ? `Still there? ${stop.landmark}` : 'Something a visitor can look for that will not move:')}
				{#if stop.n < data.stops.length}{@render job(stop.onward !== '', stop.onward ? `Walk it and check: ${stop.onward}` : `How to get to stop ${stop.n + 1}:`)}{/if}
			</ul>
			<p class="line"></p>
			<p class="line"></p>
		</div>
		<div class="side">
			<svg viewBox="-2 -2 {stop.qr.size + 4} {stop.qr.size + 4}" role="img" aria-label="QR code that opens stop {stop.n} for editing" shape-rendering="crispEdges">
				<rect x="-2" y="-2" width={stop.qr.size + 4} height={stop.qr.size + 4} fill="#fff" />
				<path d={stop.qr.d} fill="#111" />
			</svg>
			{#if stop.then?.thumb}<img src="/file/{stop.then.thumb}/thumb" alt="The old view: {stop.then.title}" />{/if}
		</div>
	</article>
{:else}
	<p class="muted">Add stops to the tour first.</p>
{/each}

<style>
	.head {
		align-items: flex-start;
		flex-wrap: wrap;
		gap: 1rem;
		margin-bottom: 1.5rem;
	}
	.tour {
		margin: 0 0 1rem;
		font-size: 1.6rem;
	}
	article {
		display: grid;
		grid-template-columns: 1fr 7.5rem;
		gap: 1.5rem;
		padding: 1rem 0;
		border-top: 1px solid var(--rule-2);
		break-inside: avoid;
	}
	h3 {
		margin: 0;
		font-size: 1.3rem;
	}
	h3 .number {
		margin-right: 0.4rem;
		color: var(--accent-text);
	}
	.where {
		margin: 0.2rem 0 0.6rem;
		font-size: 0.9rem;
		color: var(--ink-2);
	}
	ul {
		display: grid;
		gap: 0.4rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: grid;
		grid-template-columns: 1.1rem 1fr;
		gap: 0.7rem;
		line-height: 1.4;
	}
	.tick {
		display: grid;
		place-items: center;
		width: 1.1rem;
		height: 1.1rem;
		margin-top: 0.15rem;
		border: 1.5px solid currentColor;
		border-radius: 2px;
		font-size: 0.8rem;
	}
	.line {
		height: 1.7rem;
		margin: 0;
		border-bottom: 1px solid var(--rule-2);
	}
	.side img {
		width: 100%;
		margin-top: 0.75rem;
	}
	@media print {
		:global(header.site),
		:global(footer.site),
		:global(.deskbar),
		.screen-only {
			display: none !important;
		}
		:global(.work) {
			padding: 0 !important;
		}
	}
</style>
