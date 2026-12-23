<script lang="ts">
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const KIND: Record<string, string> = { place: 'Place', tour: 'Walking tour', story: 'Story', item: 'From the archive', exhibit: 'Exhibit' };
</script>

<svelte:head><title>Markers to print · Desk</title></svelte:head>

<div class="screen-only spread head">
	<div>
		<h1>Markers to print</h1>
		<p class="muted">{data.cards.length} {data.cards.length === 1 ? 'card' : 'cards'}. Print on card stock, or send to a sign maker. Test each code with a phone before it goes up.</p>
	</div>
	<div class="row">
		<a class="btn quiet" href="/desk/places?tab=markers">Back</a>
		<button class="btn" onclick={() => print()}>Print</button>
	</div>
</div>

<div class="sheet">
	{#each data.cards as card (card.code)}
		<article class="card">
			<svg class="qr" viewBox="-2 -2 {card.qr.size + 4} {card.qr.size + 4}" role="img" aria-label="QR code for {card.address}" shape-rendering="crispEdges">
				<rect x="-2" y="-2" width={card.qr.size + 4} height={card.qr.size + 4} fill="#fff" />
				<path d={card.qr.d} fill="#111" />
			</svg>
			<div class="words">
				<p class="kind">{KIND[card.target_type]}</p>
				<p class="name">{card.name ?? 'Untitled'}</p>
				<p class="from">{data.collection}</p>
				<p class="scan">Scan to hear and read more. No app or sign-in needed.</p>
				<p class="url">{card.address.replace(/^https?:\/\//, '')}</p>
				{#if card.label}<p class="where screen-only">For: {card.label}</p>{/if}
			</div>
		</article>
	{:else}
		<p class="muted">There are no markers in use.</p>
	{/each}
</div>

<style>
	.head {
		align-items: flex-start;
		margin-bottom: 2rem;
		flex-wrap: wrap;
		gap: 1rem;
	}
	.sheet {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
		gap: 1.25rem;
	}
	.card {
		display: grid;
		grid-template-columns: 9.5rem 1fr;
		gap: 1.1rem;
		align-items: center;
		padding: 1.1rem;
		background: #fff;
		color: #111;
		border: 1px solid #d8d8d2;
		border-radius: 6px;
		break-inside: avoid;
	}
	.qr {
		width: 100%;
		height: auto;
	}
	.words p {
		margin: 0;
	}
	.kind {
		font-family: var(--mono);
		font-size: 0.72rem;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: #a63d2f;
	}
	.name {
		margin-top: 0.25rem !important;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.35rem;
		line-height: 1.15;
	}
	.from {
		margin-top: 0.2rem !important;
		font-size: 0.85rem;
		color: #555;
	}
	.scan {
		margin-top: 0.7rem !important;
		font-size: 0.85rem;
	}
	.url {
		margin-top: 0.25rem !important;
		font-family: var(--mono);
		font-size: 0.72rem;
		color: #555;
		word-break: break-all;
	}
	.where {
		margin-top: 0.5rem !important;
		font-size: 0.8rem;
		color: #5f5f5f;
	}
	@media print {
		:global(header.site),
		:global(footer.site),
		:global(.deskbar),
		.screen-only {
			display: none !important;
		}
		:global(body) {
			background: #fff !important;
		}
		:global(.work) {
			padding: 0 !important;
		}
		.sheet {
			grid-template-columns: 1fr 1fr;
			gap: 0.4in;
		}
		.card {
			border-color: #bbb;
		}
	}
</style>
