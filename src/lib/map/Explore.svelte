<script lang="ts">
	/** Places on a map that fills the window, beside a list of them. Pressing either one shows it on the other. */
	import { tick } from 'svelte';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import type { MapPage, PlaceCard } from '#lib/server/map-page.ts';
	import ArchiveMap from './ArchiveMap.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data, heading, maps = [] }: { data: MapPage; heading: string; /** Other collections with a map of their own. */ maps?: { slug: string; title: string; n: number }[] } = $props();

	let map = $state<ArchiveMap>();
	let list = $state<HTMLElement>();
	let chosen = $state<string | null>(null);
	/** The row under the pointer, which only lights its pin. */
	let near = $state<string | null>(null);
	let words = $state('');
	let title = $state<HTMLElement>();
	/** What was pressed to open the card. The keyboard goes back there when it closes. */
	let from: HTMLElement | null = null;

	const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
	const shown = $derived(data.places.filter((place) => !words.trim() || fold(`${place.name} ${place.summary}`).includes(fold(words.trim()))));
	const points = $derived(
		shown
			.filter((place) => place.point)
			.map((place) => ({ id: place.id, name: place.name, ...place.point!, href: `/p/${place.id}`, thumb: place.picture ? `/file/${place.picture.id}/thumb` : null }))
	);
	/** How many places are left, said once the typing stops. */
	let left = $state(0);
	$effect(() => {
		const now = words.trim() ? shown.length : 0;
		const soon = setTimeout(() => (left = now), 700);
		return () => clearTimeout(soon);
	});
	const card = $derived(data.places.find((place) => place.id === chosen) ?? null);
	const unshown = $derived(data.places.filter((place) => !place.point).length);
	const records = (n: number) => (n ? t.n(n, '{n} record', '{n} records') : '');
	const facts = (place: PlaceCard) => [records(place.items), place.point ? (place.point.approximate ? t('shown by area') : '') : t('not shown on the map'), place.status === 'published' ? '' : t('not public yet')].filter(Boolean).join(' · ');

	function choose(id: string, fromMap = false) {
		chosen = id;
		map?.fly(id);
		from = fromMap ? null : (document.activeElement as HTMLElement | null);
		if (fromMap) void tick().then(() => title?.focus({ preventScroll: true }));
		if (fromMap) list?.querySelector(`[data-place="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
	}
	async function close() {
		const id = chosen;
		chosen = null;
		map?.fit();
		await tick();
		if (document.activeElement !== document.body) return;
		if (from?.isConnected) from.focus({ preventScroll: true });
		else if (id && !map?.focusOn(id)) list?.querySelector<HTMLElement>(`[data-place="${id}"] a`)?.focus();
	}
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && chosen && close()} />

<div class={['explore', { bare: !points.length && !words }]}>
	<div class="side" bind:this={list}>
		<header>
			{#if !maps.length}<p class="label"><a lang={t.own(data.collection.title)} href="/c/{data.collection.slug}">{data.collection.title}</a></p>{/if}
			<h1>{heading}</h1>
			{#if maps.length > 1}
				<ul class="plain picks">
					{#each maps as one (one.slug)}<li><a class={['chip', { on: one.slug === data.collection.slug }]} aria-current={one.slug === data.collection.slug ? 'true' : undefined} href="{page.url.pathname}?in={one.slug}">{one.title} <small>{one.n}</small></a></li>{/each}
				</ul>
			{/if}
		</header>

		{#if data.tours.length || data.drafts.length}
			<section aria-labelledby="walks">
				<h2 id="walks" class="label">{t('Tours')}</h2>
				<ul class="plain walks">
					{#each data.tours as tour (tour.slug)}
						<li>
							<a class="walk" href="/c/{tour.collection}/tours/{tour.slug}">
								{#if tour.picture}<img src="/file/{tour.picture.id}/cover?size=web" alt="" loading="lazy" decoding="async" />{/if}
								<span lang={t.own(tour.title)} class="name">{tour.title}</span>
								<span class="facts"><Icon name="walk" size={17} /> {[t.n(tour.stops, '{n} stop', '{n} stops'), tour.length_note].filter(Boolean).join(' · ')}</span>
							</a>
						</li>
					{/each}
					{#each data.drafts as tour (tour.slug)}<li><a lang={t.own(tour.title)} href="/c/{data.collection.slug}/tours/{tour.slug}">{tour.title}</a> <span class="muted">{t('not public yet')}</span></li>{/each}
				</ul>
			</section>
		{/if}

		{#if data.places.length}
			<section aria-labelledby="all">
				<h2 id="all" class="label">{t.n(data.places.length, '{n} place', '{n} places')}</h2>
				{#if data.places.length > 8}
					<label class="find"><Icon name="search" size={18} /><span class="visually-hidden">{t('Find a place in this list')}</span><input type="search" placeholder={t('Find a place')} bind:value={words} /></label>
				{/if}
				<ul class="plain places">
					{#each shown as place (place.id)}
						<li data-place={place.id} class={{ on: place.id === chosen }} onpointerenter={() => (near = place.id)} onpointerleave={() => (near = null)}>
							<span class="face">{#if place.picture}<img src="/file/{place.picture.id}/thumb" alt="" loading="lazy" decoding="async" />{:else}<Icon name="pin" size={22} />{/if}</span>
							<span class="about">
								<a class="name" href="/p/{place.id}">{place.name}</a>
								{#if place.summary}<span lang={t.own(place.summary)} class="muted clip">{place.summary}</span>{/if}
								{#if facts(place)}<span class="facts">{facts(place)}</span>{/if}
							</span>
							{#if place.point}<button type="button" class="round" onclick={() => choose(place.id)} aria-label={t('Show {name} on the map', { name: place.name })} aria-pressed={place.id === chosen}><Icon name="aim" size={18} /></button>{/if}
						</li>
					{/each}
				</ul>
				<p class="visually-hidden" role="status">{left ? t.n(left, '{n} place', '{n} places') : ''}</p>
				<div role="status">{#if !shown.length}<p class="muted">{t('No place here has those words.')}</p>{/if}</div>
				{#if unshown}<p class="muted small">{t('Some places are not shown on the map, out of respect for graves, sacred sites and private homes.')}</p>{/if}
			</section>
		{:else}
			<p class="muted">{t('There are no places here yet.')}</p>
		{/if}
	</div>

	{#if points.length || words}
		<div class="map">
			<ArchiveMap bind:this={map} {points} source={data.map.source} overlays={data.map.overlays} streets={data.streets} current={near ?? chosen} height="100%" inPage={false} label={t('Places in {title}', { title: data.collection.title })} onselect={(id) => choose(id, true)} />
			{#if card}
				<article class="card">
					{#if card.picture}<img src="/file/{card.picture.id}/cover?size=web" alt={card.picture.alt} />{/if}
					<div>
						<h2 tabindex="-1" bind:this={title}>{card.name}</h2>
						{#if card.summary}<p lang={t.own(card.summary)} class="clip">{card.summary}</p>{/if}
						<p class="row"><a class="btn" href="/p/{card.id}">{t('See this place')}</a>{#if card.items}<span class="muted">{records(card.items)}</span>{/if}</p>
					</div>
					<button type="button" class="round shut" onclick={close} aria-label={t('Close, and show every place')}><Icon name="close" size={18} /></button>
				</article>
			{/if}
		</div>
	{/if}
</div>

<style>
	.explore {
		display: grid;
		grid-template-columns: minmax(22rem, max(29rem, calc((100vw - var(--page)) / 2 + 28rem))) minmax(0, 1fr);
		height: calc(100svh - var(--head));
		min-height: 34rem;
	}
	.explore.bare {
		display: block;
		height: auto;
		max-width: 48rem;
		margin: auto;
	}
	.side {
		padding: 1.75rem 1.25rem 2.5rem max(var(--gutter), calc((100vw - var(--page)) / 2 + var(--gutter)));
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
	}
	h1 {
		margin: 0.2rem 0 1rem;
		font-size: calc(clamp(2.2rem, 4vw, 3.2rem) * var(--title-size));
		line-height: 1;
	}
	header a:not(.chip) {
		color: inherit;
	}
	.picks {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin-bottom: 0.5rem;
	}
	small {
		opacity: 0.75;
	}
	section {
		margin-top: 1.5rem;
	}
	section h2 {
		margin: 0 0 0.6rem;
	}
	.walks {
		display: grid;
		gap: 0.6rem;
	}
	.walk {
		position: relative;
		display: grid;
		align-content: end;
		gap: 0.1rem;
		min-height: 8.5rem;
		padding: 0.9rem 1rem;
		overflow: hidden;
		color: #fff;
		text-decoration: none;
		background: var(--band);
		border-radius: var(--r-2);
		isolation: isolate;
	}
	.walk img {
		position: absolute;
		inset: 0;
		z-index: -2;
		width: 100%;
		height: 100%;
		object-fit: cover;
		transition: scale 0.6s var(--ease);
	}
	.walk::after {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		background: linear-gradient(to top, rgb(6 7 14 / 88%), rgb(6 7 14 / 30%));
	}
	.walk:hover img {
		scale: 1.05;
	}
	.walk .name {
		font-size: 1.25rem;
	}
	.walk .facts {
		color: rgb(255 255 255 / 90%);
	}
	.name {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.08rem;
		line-height: 1.25;
	}
	.facts {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		font-size: 0.92rem;
		color: var(--ink-2);
	}
	.find {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-bottom: 0.6rem;
		padding-left: 0.9rem;
		background: var(--wash);
		border-radius: 99px;
	}
	.find input {
		flex: 1;
		min-width: 0;
		min-height: 2.75rem;
		background: none;
		border: 0;
		border-radius: 99px;
	}
	.places li {
		display: grid;
		grid-template-columns: 4rem minmax(0, 1fr) auto;
		gap: 0.85rem;
		align-items: center;
		padding: 0.6rem;
		margin-inline: -0.6rem;
		border-radius: var(--r-2);
		transition: background 0.18s;
	}
	.places li:hover {
		background: var(--wash);
	}
	.places li.on {
		background: var(--tile-1);
	}
	.face {
		display: grid;
		place-items: center;
		width: 4rem;
		height: 4rem;
		overflow: hidden;
		color: var(--ink-2);
		background: var(--wash);
		border-radius: var(--r);
	}
	.face img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.about {
		display: grid;
		gap: 0.1rem;
	}
	.about .name {
		color: inherit;
		text-decoration: none;
	}
	.about .name:hover {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	.clip {
		display: -webkit-box;
		overflow: hidden;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
	}
	.small {
		margin-top: 1rem;
	}
	.map {
		position: relative;
		min-height: 0;
	}
	.map > :global(.frame) {
		height: 100%;
		border-radius: 0;
	}
	.card {
		position: absolute;
		bottom: 1.25rem;
		left: 50%;
		z-index: 6;
		display: grid;
		grid-template-columns: 9.5rem minmax(0, 1fr);
		width: min(34rem, 100% - 2rem);
		overflow: hidden;
		background: var(--raised);
		border-radius: var(--r-2);
		box-shadow: var(--lift);
		translate: -50% 0;
		animation: rise 0.45s var(--ease) both;
	}
	.card:not(:has(img)) {
		grid-template-columns: minmax(0, 1fr);
	}
	.card img {
		width: 100%;
		height: 100%;
		min-height: 9.5rem;
		object-fit: cover;
	}
	.card > div {
		padding: 1rem 3.4rem 1rem 1.1rem;
	}
	.card h2 {
		margin: 0 0 0.3rem;
		font-size: calc(1.35rem * var(--title-size));
	}
	.card p {
		margin: 0 0 0.6rem;
		line-height: 1.45;
	}
	.card .row {
		margin: 0;
	}
	.shut {
		position: absolute;
		top: 0.6rem;
		right: 0.6rem;
	}
	@keyframes rise {
		from {
			opacity: 0;
			translate: -50% 1rem;
		}
	}
	@media (max-width: 56rem) {
		.explore {
			display: flex;
			flex-direction: column;
			height: auto;
		}
		.map {
			order: -1;
			position: sticky;
			top: 0;
			z-index: 5;
			height: 52svh;
		}
		.side {
			padding: 1.25rem var(--gutter) 2.5rem;
			overflow: visible;
		}
		.card {
			grid-template-columns: 6.5rem minmax(0, 1fr);
			bottom: 0.75rem;
			width: calc(100% - 1.25rem);
		}
		.card img {
			min-height: 6.5rem;
		}
		.card .clip {
			-webkit-line-clamp: 1;
			line-clamp: 1;
		}
		.card > div {
			padding: 0.7rem 3.2rem 0.7rem 0.9rem;
		}
	}
</style>
