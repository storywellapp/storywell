<script lang="ts">
	import { onMount } from 'svelte';
	import type { ExhibitItem } from '#lib/exhibit/types.ts';
	import type { Opening } from '#lib/shared/front.ts';
	import Icon from '../Icon.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { kind, name, line, pictures, browse }: { kind: Opening; name: string; line: string; pictures: ExhibitItem[]; browse: string } = $props();
	const shape = $derived(pictures.length ? (kind === 'wall' && pictures.length < 6 ? 'slides' : kind) : 'words');

	let at = $state(0);
	/** It starts still, and moves only once the page is ready and the reader has not asked for less motion. */
	let moving = $state(false);
	const current = $derived(pictures[at]);
	const src = (item: ExhibitItem) => `/file/${item.image!.id}/cover?size=web`;
	/** Faces are more often in the upper half, so a picture that is cut keeps its top. */
	const from = (item: ExhibitItem) => ((item.image!.width ?? 1) >= (item.image!.height ?? 1) ? '50% 25%' : '50% 15%');

	onMount(() => {
		moving = pictures.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
	});
	$effect(() => {
		if (!moving || shape !== 'slides') return;
		void at;
		const timer = setTimeout(() => (at = (at + 1) % pictures.length), 7000);
		return () => clearTimeout(timer);
	});
	const go = (by: number) => {
		moving = false;
		at = (at + by + pictures.length) % pictures.length;
	};
	/** The title gets smaller when its longest word would not fit on a line. */
	const longest = $derived(Math.max(...name.split(/[\s-]+/).map((word) => word.length)));
	const rows = $derived([0, 1, 2].map((row) => pictures.filter((_, index) => index % 3 === row)));
</script>

{#snippet words()}
	<div class="words" style:--longest={longest}>
		<h1>{name}</h1>
		{#if line}<p class="line">{line}</p>{/if}
		<p class="row go"><a class="btn bright" href={browse}>{t('Look around')} <Icon name="arrow" size={18} /></a></p>
	</div>
{/snippet}

{#if shape === 'slides'}
	<section class="page slides" aria-roledescription={t('carousel')} aria-label={name}>
		<div class="frame">
			{#each pictures as item, index (item.accession)}
				<img class={{ on: index === at, drift: moving }} src={index === 0 || index === at || index === (at + 1) % pictures.length ? src(item) : undefined} alt={index === at ? item.image!.alt || item.title : ''} aria-hidden={index !== at} fetchpriority={index === 0 ? 'high' : undefined} decoding="async" style:object-position={from(item)} />
			{/each}
			<div class="shade"></div>
			{@render words()}
			<div class="foot">
				<a class="what" href="/i/{current.accession}"><strong lang={t.own(current.title)}>{current.title}</strong> <span>{[current.creator, current.date_text].filter(Boolean).join(', ')}</span></a>
				{#if pictures.length > 1}
					<div class="turn">
						<button type="button" onclick={() => (moving = !moving)} aria-label={moving ? t('Stop changing the picture') : t('Change the picture every few seconds')}><Icon name={moving ? 'pause' : 'play'} size={18} /></button>
						<button type="button" onclick={() => go(-1)} aria-label={t('Previous picture')}><Icon name="left" size={18} /></button>
						<button type="button" onclick={() => go(1)} aria-label={t('Next picture')}><Icon name="right" size={18} /></button>
					</div>
				{/if}
			</div>
		</div>
	</section>
{:else if shape === 'wall'}
	<section class={['drifting', { moving }]}>
		<div class="rows" aria-hidden="true">
			{#each rows as row, index}
				<div class="strip" style="--way: {index % 2 ? 1 : -1}; --long: {46 + index * 9}s">
					{#each [...row, ...row, ...row, ...row] as item, n (n)}<img src="/file/{item.image!.id}/cover?size=web" alt="" style="aspect-ratio: {(item.image!.width ?? 4) / (item.image!.height ?? 3)}" loading={n > 5 ? 'lazy' : undefined} decoding="async" />{/each}
				</div>
			{/each}
		</div>
		<div class="page"><div class="card">{@render words()}</div></div>
		<button class="round stop" type="button" onclick={() => (moving = !moving)} aria-label={moving ? t('Stop the pictures') : t('Let the pictures move')}><Icon name={moving ? 'pause' : 'play'} size={18} /></button>
	</section>
{:else if shape === 'split'}
	<section class="page split">
		{@render words()}
		<a class="one" href="/i/{pictures[0].accession}"><img src={src(pictures[0])} alt={pictures[0].image!.alt || pictures[0].title} width={pictures[0].image!.width} height={pictures[0].image!.height} fetchpriority="high" /><span lang={t.own(pictures[0].title)} class="label">{pictures[0].title}</span></a>
	</section>
{:else}
	<section class="page plain-words">{@render words()}</section>
{/if}

<style>
	h1 {
		font-size: calc(min(clamp(2.7rem, 7.2vw, 6.4rem), var(--wide, 88vw) / (var(--longest) * 0.63)) * var(--title-size));
		max-width: 13ch;
	}
	.line {
		margin: 1.1rem 0 0;
		max-width: 36ch;
		font-family: var(--read);
		font-size: clamp(1.12rem, 1.7vw, 1.4rem);
		line-height: 1.4;
	}
	.go {
		margin: 1.6rem 0 0;
	}
	.go .btn {
		min-height: 3.3rem;
		padding-inline: 1.5rem;
		font-size: 1.08rem;
	}
	.slides {
		padding-top: 0.25rem;
	}
	.frame {
		position: relative;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		min-height: min(46rem, calc(100svh - var(--head) - 2.5rem));
		overflow: hidden;
		color: #fff;
		background: #15161c;
		border-radius: var(--r-3);
		isolation: isolate;
	}
	.frame img {
		position: absolute;
		inset: 0;
		z-index: -2;
		width: 100%;
		height: 100%;
		object-fit: cover;
		opacity: 0;
		transition: opacity 1.4s ease;
	}
	.frame img.on {
		opacity: 1;
	}
	.frame img.on.drift {
		animation: closer 9s linear both;
	}
	@keyframes closer {
		from {
			transform: scale(1);
		}
		to {
			transform: scale(1.07);
		}
	}
	/* Dark enough under the words for them to be read over any picture. */
	.shade {
		position: absolute;
		inset: 0;
		z-index: -1;
		background: linear-gradient(to top, rgb(8 9 14 / 90%), rgb(8 9 14 / 66%) 30%, rgb(8 9 14 / 16%) 58%, rgb(8 9 14 / 0%) 74%);
	}
	/* The words keep to the lowest third, so they do not cover the people in the picture. */
	.frame .words {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: end;
		gap: 0.9rem 2rem;
		padding: 40svh clamp(1.25rem, 3.4vw, 3rem) 0;
		animation: rise 0.7s var(--ease) both;
	}
	.frame h1 {
		grid-column: 1 / -1;
		max-width: 22ch;
		font-size: calc(min(clamp(2.4rem, 6vw, 5.4rem), 82vw / (var(--longest) * 0.63)) * var(--title-size));
	}
	.frame .line,
	.frame .go {
		margin: 0;
	}
	.frame .line {
		max-width: 48ch;
	}
	.foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: clamp(1rem, 2vw, 1.6rem) clamp(1.25rem, 3.4vw, 3rem) clamp(1rem, 1.8vw, 1.5rem);
	}
	.what {
		min-width: 0;
		font-size: 0.95rem;
		line-height: 1.35;
		text-decoration: none;
	}
	.what strong {
		font-weight: 600;
	}
	.what:hover strong {
		text-decoration: underline;
		text-decoration-color: currentColor;
	}
	.what span {
		opacity: 0.8;
	}
	.turn {
		display: flex;
		gap: 0.35rem;
	}
	.turn button {
		display: grid;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
		padding: 0;
		color: #fff;
		background: rgb(255 255 255 / 14%);
		border: 0;
		border-radius: 50%;
		backdrop-filter: blur(8px);
		cursor: pointer;
	}
	.turn button:hover {
		color: #111;
		background: #fff;
	}
	.frame :focus-visible {
		outline-color: #fff;
	}
	.drifting {
		position: relative;
		display: grid;
		align-items: end;
		min-height: min(46rem, calc(100svh - var(--head) - 1rem));
		overflow: hidden;
	}
	.rows {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-rows: repeat(3, minmax(0, 1fr));
		gap: 0.75rem;
	}
	.strip {
		display: flex;
		gap: 0.75rem;
		width: max-content;
		min-height: 0;
		animation: along var(--long) linear infinite paused;
	}
	.moving .strip {
		animation-play-state: running;
	}
	.strip:nth-child(2) {
		animation-direction: reverse;
	}
	@keyframes along {
		to {
			transform: translateX(-50%);
		}
	}
	.strip img {
		height: 100%;
		width: auto;
		object-fit: cover;
		border-radius: var(--r);
	}
	.card {
		position: relative;
		width: fit-content;
		max-width: 100%;
		margin-bottom: clamp(1.25rem, 5vw, 3.5rem);
		padding: clamp(1.5rem, 3.4vw, 3rem);
		background: var(--ground);
		border-radius: var(--r-3);
		box-shadow: var(--lift-2);
	}
	.card h1 {
		font-size: calc(min(clamp(2.4rem, 5.4vw, 4.6rem), 76vw / (var(--longest) * 0.63)) * var(--title-size));
	}
	.stop {
		position: absolute;
		right: var(--gutter);
		bottom: clamp(1.25rem, 5vw, 3.5rem);
	}
	.split {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		align-items: center;
		gap: clamp(1.5rem, 5vw, 5rem);
		padding-block: clamp(1.5rem, 4vw, 3.5rem);
	}
	.split .words {
		--wide: 100cqi;
		container-type: inline-size;
	}
	.one {
		display: grid;
		gap: 0.6rem;
		text-decoration: none;
	}
	.one img {
		width: 100%;
		height: auto;
		max-height: 74svh;
		object-fit: cover;
		border-radius: var(--r-3);
	}
	.plain-words {
		padding-block: clamp(4rem, 13vw, 10rem) clamp(1.5rem, 4vw, 3rem);
	}
	.split .line,
	.plain-words .line,
	.card .line {
		color: var(--ink-2);
	}
	@media (max-width: 48rem) {
		/* The card takes the whole width here, so the button stands above it. */
		.stop {
			top: 1rem;
			bottom: auto;
		}
		.split {
			grid-template-columns: minmax(0, 1fr);
		}
		.foot {
			align-items: end;
		}
		.frame .words {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
