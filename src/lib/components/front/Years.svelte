<script lang="ts">
	import { translator } from '#lib/i18n/context.ts';
	import { decadeWords } from '#lib/shared/dates.ts';

	const t = translator();

	/** One picture for each decade, side by side. Each opens what the archive has from those years. */
	let { years, browse }: { years: { decade: number; n: number; thumb: string | null }[]; browse: string } = $props();
</script>

<ul class="plain years" tabindex="-1">
	{#each years as year, index (year.decade)}
		<li>
			<a href="{browse}?decade={year.decade}" style="--tone: var(--tile-{(index % 4) + 1})">
				{#if year.thumb}<img src="/file/{year.thumb}/thumb" alt="" loading="lazy" decoding="async" />{/if}
				<span class="when">{decadeWords(year.decade, t)}</span>
				<span class="count">{t.n(year.n, '{n} item', '{n} items')}</span>
			</a>
		</li>
	{/each}
</ul>

<style>
	.years {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(11.5rem, 1fr);
		gap: 0.75rem;
		overflow-x: auto;
		scroll-snap-type: x proximity;
		padding-bottom: 0.75rem;
		scrollbar-width: thin;
	}
	li {
		scroll-snap-align: start;
	}
	a {
		position: relative;
		display: grid;
		align-content: end;
		height: 17rem;
		padding: 1rem;
		overflow: hidden;
		background: var(--tone);
		border-radius: var(--r-2);
		text-decoration: none;
		isolation: isolate;
		transition: transform 0.3s var(--ease);
	}
	img {
		position: absolute;
		inset: 0;
		z-index: -2;
		width: 100%;
		height: 100%;
		object-fit: cover;
		transition: transform 0.8s var(--ease);
	}
	a:hover img {
		transform: scale(1.06);
	}
	a:has(img) {
		color: #fff;
	}
	a:has(img)::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		background: linear-gradient(to top, rgb(8 9 14 / 84%), rgb(8 9 14 / 30%) 46%, rgb(8 9 14 / 5%));
	}
	.when {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-stretch: var(--title-width);
		font-size: calc(2.1rem * var(--title-size));
		letter-spacing: var(--title-track);
		line-height: 1;
	}
	.count {
		margin-top: 0.3rem;
		font-size: 0.95rem;
	}
</style>
