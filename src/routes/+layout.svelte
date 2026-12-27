<script lang="ts">
	import type { LayoutProps } from './$types';
	import '../app.css';
	import { onNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import Mark from '#lib/components/Mark.svelte';
	import PlayerDock from '#lib/components/PlayerDock.svelte';
	import SearchBox from '#lib/components/SearchBox.svelte';
	import LanguageChoice from '#lib/components/LanguageChoice.svelte';
	import { speak } from '#lib/i18n/context.ts';
	import { english } from '#lib/i18n/say.ts';
	import { useTimeZone } from '#lib/shared/dates.ts';
	import { PRODUCT_URL, SOURCE_URL } from '#lib/shared/product.ts';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	let { data, children }: LayoutProps = $props();
	const inEnglish = $derived(/^\/(desk|account)(\/|$)/.test(page.url.pathname));
	const translated = $derived(new Set<string>(inEnglish ? [] : [...(page.data.translated ?? []), ...(page.data.translated_tabs ?? []), ...data.translated_names]));
	speak(() => (inEnglish ? english : data.t), () => translated);
	const t = translator();
	const offered = $derived(inEnglish ? [] : data.speech.offered);
	/** Pages opened from inside the archive keep the document they began in, so its language is set again here. */
	$effect(() => {
		document.documentElement.lang = t.lang;
	});
	// svelte-ignore state_referenced_locally
	useTimeZone(data.site.timeZone);
	const single = $derived(data.collections.length === 1 ? data.collections[0] : null);
	const homeHost = $derived(data.site.homeUrl ? new URL(data.site.homeUrl).host.replace(/^www\./, '') : '');
	const inDesk = $derived(page.url.pathname.startsWith('/desk'));
	const bare = $derived(page.url.pathname.startsWith('/setup'));
	/** A tour fills the window by itself, with its own way back at the top. */
	const filled = $derived(/\/tours\/[^/]+(\/walk)?$/.test(page.url.pathname) && !page.error && !inDesk);
	let search = $state<SearchBox>();

	const links = $derived.by(() => {
		if (inDesk || !data.collections.length) return [];
		const root = single ? `/c/${single.slug}` : '';
		const all: [string, string, boolean][] = [
			[single ? root : '/browse', t('Browse'), true],
			[single ? `${root}/exhibits` : '/exhibits', t('Exhibits'), data.menu.exhibits],
			[single ? `${root}/places` : '/map', t('Map'), data.menu.map],
			['/voices', t('Voices'), data.menu.voices],
			[`${root}/stories`, t('Stories'), data.menu.stories && Boolean(single)],
			[`${root}/gatherings`, t('Gatherings'), data.menu.gatherings && Boolean(single)],
			['/collections', t('Collections'), !single],
			[single ? `${root}/about` : '/principles', t('About'), true]
		];
		return all.filter(([, , shown]) => shown);
	});
	const here = (href: string) => (single && href === `/c/${single.slug}` ? page.url.pathname === href : page.url.pathname.startsWith(href));

	/** The picture that was pressed grows into its place on the next page, and goes back again. */
	onNavigate((navigation) => {
		if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const [from, to] = [navigation.from?.url.pathname ?? '', navigation.to?.url.pathname ?? ''];
		if (from === to) return;
		const face = (path: string) => document.querySelector<HTMLElement>(`[data-item="${CSS.escape(path.replace(/^\/i\//, ''))}"] .face`);
		const stage = () => document.querySelector<HTMLElement>('[data-shown]');
		const mark = (node: HTMLElement | null) => {
			if (!node) return;
			const box = node.getBoundingClientRect();
			// Something off the screen would fly in from nowhere.
			if (box.bottom > 0 && box.top < innerHeight && box.width > 0) node.style.viewTransitionName = 'shown';
		};
		const before = to.startsWith('/i/') ? (face(to) ?? stage()) : stage();
		mark(before);
		return new Promise((resolve) => {
			const change = document.startViewTransition(async () => {
				resolve();
				await navigation.complete.catch(() => {});
				if (before) before.style.viewTransitionName = '';
				mark(to.startsWith('/i/') ? stage() : from.startsWith('/i/') ? face(from) : null);
			});
			change.finished.finally(() => {
				for (const node of document.querySelectorAll<HTMLElement>('.face, [data-shown]')) node.style.viewTransitionName = '';
			});
		});
	});

	function openSearch(event: MouseEvent) {
		if (event.metaKey || event.ctrlKey || event.shiftKey || !search) return;
		event.preventDefault();
		search.open();
	}
</script>

<a class="skip" href="#main">{t('Skip to content')}</a>

{#if !bare && !filled}
	<header class="site">
		<div class="page bar">
			<a class="name" href="/">
				{#if data.site.logo}
					<img class="logo" src="/logo/{data.site.logo.sha256}" alt={data.site.logo.alone ? data.site.name : ''} width={data.site.logo.width} height={data.site.logo.height} />
				{:else}
					<Mark size={24} />
				{/if}
				{#if !data.site.logo?.alone}<span>{data.site.name}</span>{/if}
			</a>
			{#if links.length}
				<nav class="wide" aria-label={t('Main')}>
					{#each links as [href, label] (label)}<a {href} aria-current={here(href) ? 'page' : undefined}>{label}</a>{/each}
				</nav>
			{/if}
			<div class="end">
				{#if data.viewer.hasDesk && !inDesk}<a class="btn quiet small" href="/desk">{t('Desk')}</a>{/if}
				{#if inDesk}<a class="btn quiet small" href="/">{t('See the archive')}</a>{/if}
				<a class="seek" href="/search" onclick={openSearch} aria-label={t('Search')}><Icon name="search" /><span>{t('Search')}</span></a>
				{#if links.length}
					<button class="round burger" type="button" popovertarget="menu" aria-label={t('Menu')}><Icon name="menu" /></button>
				{/if}
			</div>
		</div>
	</header>
	{#if links.length}
		<div id="menu" popover>
			<div class="top"><span class="name">{data.site.name}</span><button class="round" type="button" popovertarget="menu" popovertargetaction="hide" aria-label={t('Close the menu')}><Icon name="close" /></button></div>
			<nav aria-label={t('Menu')}>
				{#each links as [href, label] (label)}<a {href} aria-current={here(href) ? 'page' : undefined} onclick={() => document.getElementById('menu')?.hidePopover()}>{label}</a>{/each}
			</nav>
			<LanguageChoice {offered} />
		</div>
	{/if}
	<SearchBox bind:this={search} />
{/if}

{#snippet unread()}
	<aside class="unread" aria-label={t('Language')}><p class="page"><T of="The menus and buttons here were translated by software. Nobody in the archive has checked them yet." both /></p></aside>
{/snippet}
{#if t.unread && !filled}{@render unread()}{/if}
{#if data.viewer.guest && !bare}
	<aside class="guest" aria-label={t('Guest')}>
		<div class="page"><span><T of={'You are here as a guest: <b>{label}</b>. Some of what you see is for you, and not for everyone.'} values={{ label: data.viewer.guest }} both>{#snippet b(words)}<strong>{words}</strong>{/snippet}</T></span> <a href="/shared">{t('What is shared with you')}</a></div>
	</aside>
{/if}

<main id="main">
	{@render children()}
</main>

<PlayerDock />

{#if bare || filled}
	{#if t.unread && filled}{@render unread()}{/if}
	{#if offered.length > 1}<div class="under"><div class="page"><LanguageChoice {offered} /></div></div>{/if}
{/if}

{#if !bare && !filled}
	<footer class={['site', { quiet: inDesk }]}>
		<div class="page foot">
			{#if !inDesk}
				<div class="who">
					<p class="big">{data.site.name}</p>
					{#if data.site.tagline}<p lang={t.own(data.site.tagline)}>{data.site.tagline}</p>{/if}
				</div>
				<nav aria-label={t('More')}>
					{#each links as [href, label] (label)}<a {href}>{label}</a>{/each}
					<a href="/ask">{t('Ask a question')}</a>
					{#if data.site.homeUrl}<a href={data.site.homeUrl}>{homeHost}</a>{/if}
				</nav>
			{/if}
			{#if offered.length > 1}<div class="tongues"><LanguageChoice {offered} /></div>{/if}
			<p class="fine">
				<span><T of="No visitor records and no trackers. <a>How this archive works</a>">{#snippet a(words)}<a href="/principles">{words}</a>{/snippet}</T></span>
				<span>
					{#if data.viewer.circles && !data.viewer.guest}<a href="/shared">{t('Shared with you')}</a> · {/if}
					{#if data.viewer.signedIn}<a href="/account">{data.viewer.name}</a>{:else}<a href="/signin">{t('Sign in')}</a>{/if}
					· <T of="Built with <a>Storywell</a>">{#snippet a(words)}<a href={PRODUCT_URL} rel="noreferrer">{words}</a>{/snippet}</T> · <a href={SOURCE_URL} rel="noreferrer">{t('Source')}</a>
				</span>
			</p>
		</div>
	</footer>
{/if}

<style>
	.guest {
		padding-block: 0.55rem;
		font-size: 0.95rem;
		color: var(--on-band);
		background: var(--band);
	}
	.guest .page {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.25rem;
		justify-content: space-between;
	}
	.guest a {
		color: var(--band-link);
	}
	header.site {
		position: sticky;
		top: 0;
		z-index: 30;
		background: color-mix(in oklab, var(--ground) 88%, transparent);
		backdrop-filter: blur(14px) saturate(1.3);
		view-transition-name: top;
	}
	.bar {
		display: flex;
		align-items: center;
		gap: 1rem 2rem;
		min-height: var(--head);
	}
	.name {
		display: inline-flex;
		align-items: center;
		gap: 0.6rem;
		min-width: 0;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-stretch: var(--title-width);
		font-size: calc(1.3rem * var(--title-size));
		letter-spacing: calc(var(--title-track) * 0.8);
		line-height: 1.05;
		text-decoration: none;
	}
	.name :global(svg) {
		color: var(--accent-text);
	}
	.name span {
		text-wrap: balance;
	}
	.logo {
		width: auto;
		height: 2.6rem;
		max-width: min(14rem, 50vw);
		object-fit: contain;
		object-position: left center;
	}
	/* Most logos are drawn in dark ink, so they keep a pale ground under them. */
	:global([data-tone='dark']) .logo {
		padding: 0.2rem 0.35rem;
		background: #fbfbf9;
		border-radius: var(--r);
	}
	@media (prefers-color-scheme: dark) {
		:global([data-tone='auto']) .logo {
			padding: 0.2rem 0.35rem;
			background: #fbfbf9;
			border-radius: var(--r);
		}
	}
	.wide {
		display: flex;
		gap: 0.15rem;
		margin-left: auto;
	}
	.wide a {
		padding: 0.5rem 0.85rem;
		font-size: 1rem;
		font-weight: 500;
		color: var(--ink-2);
		text-decoration: none;
		border-radius: var(--r);
		transition: background 0.16s;
	}
	.wide a:hover {
		color: var(--ink);
		background: var(--wash);
	}
	.wide a[aria-current] {
		color: var(--ink);
		box-shadow: inset 0 -2.5px 0 -0.5px var(--accent);
		border-radius: 0;
	}
	.end {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.bar > .name + .end {
		margin-left: auto;
	}
	.small {
		min-height: 2.6rem;
		padding-inline: 1rem;
		white-space: nowrap;
	}
	.seek {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.6rem;
		padding: 0 1.1rem 0 0.9rem;
		font-weight: 600;
		color: var(--ground);
		background: var(--ink);
		border-radius: var(--r);
		text-decoration: none;
		transition: background 0.16s;
	}
	.seek:hover {
		color: var(--on-accent);
		background: var(--accent);
	}
	.burger {
		display: none;
	}
	@media (max-width: 62rem) {
		.wide {
			display: none;
		}
		.burger {
			display: inline-grid;
		}
		.end {
			margin-left: auto;
		}
	}
	@media (max-width: 40rem) {
		:global(:root) {
			--head: 3.9rem;
		}
		.bar {
			gap: 0.75rem;
		}
		.name {
			font-size: calc(1.12rem * var(--title-size));
		}
		.seek {
			width: 2.75rem;
			height: 2.75rem;
			padding: 0;
			justify-content: center;
			border-radius: 50%;
		}
		.seek span {
			position: absolute;
			clip-path: inset(50%);
		}
		.small {
			padding-inline: 0.8rem;
		}
	}
	#menu {
		width: 100%;
		max-width: none;
		height: 100dvh;
		max-height: none;
		margin: 0;
		padding: 0 var(--gutter);
		color: var(--ink);
		background: var(--ground);
		border: 0;
	}
	#menu:popover-open {
		animation: appear 0.2s both;
	}
	#menu .top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: var(--head);
	}
	#menu nav {
		display: grid;
		padding-top: 1rem;
	}
	#menu nav a {
		padding: 0.7rem 0;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-stretch: var(--title-width);
		font-size: calc(2.3rem * var(--title-size));
		letter-spacing: var(--title-track);
		line-height: 1.1;
		text-decoration: none;
		border-bottom: 1px solid var(--rule);
	}
	#menu nav a[aria-current] {
		color: var(--accent-text);
	}
	.unread {
		font-size: 0.92rem;
		color: var(--ink-2);
		background: var(--wash);
	}
	.unread p {
		margin-block: 0;
		padding-block: 0.5rem;
	}
	/* Under a page that fills the screen, which may be dark whatever the archive's colors are. */
	.under {
		color: var(--ink);
		background: var(--ground);
	}
	.tongues {
		grid-column: 1 / -1;
	}
	main {
		min-height: 70vh;
	}
	footer.site {
		margin-top: clamp(4rem, 9vw, 8rem);
		color: var(--on-band);
		background: var(--band);
	}
	footer.quiet {
		margin-top: 4rem;
		color: var(--ink-2);
		background: none;
		border-top: 1px solid var(--rule);
	}
	.foot {
		display: grid;
		grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
		gap: 2rem 3rem;
		padding-block: clamp(2.5rem, 5vw, 4rem) 1.75rem;
	}
	.quiet .foot {
		padding-block: 1.25rem;
	}
	.who p {
		margin: 0;
		max-width: 40ch;
	}
	.who .big {
		margin-bottom: 0.6rem;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-stretch: var(--title-width);
		font-size: calc(clamp(1.8rem, 3.4vw, 2.9rem) * var(--title-size));
		letter-spacing: var(--title-track);
		line-height: var(--title-lead);
		max-width: 16ch;
	}
	.foot nav {
		columns: 2;
		column-gap: 2rem;
	}
	.foot nav a {
		display: block;
		padding: 0.35rem 0;
		font-weight: 500;
		text-decoration: none;
	}
	.foot a:hover {
		text-decoration: underline;
	}
	.foot a {
		text-decoration-color: currentColor;
	}
	.fine {
		grid-column: 1 / -1;
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.25rem 2rem;
		max-width: none;
		margin: 0;
		font-size: 0.92rem;
	}
	@media (max-width: 44rem) {
		.foot {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
