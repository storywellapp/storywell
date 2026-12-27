<script lang="ts">
	/**
	 * An exhibit as rooms to walk through. The picture on the left is for looking
	 * at. Everything it says is in the panel beside it, as ordinary words and links,
	 * and that panel works the same with a keyboard or a screen reader.
	 */
	import { forWalking } from './scenery.ts';
	import { onMount, tick } from 'svelte';
	import { goto, replaceState } from '$app/navigation';
	import { enhance } from '#lib/exhibit/enhance.js';
	import '#lib/exhibit/exhibit.css';
	import Recording from '#lib/exhibit/Recording.svelte';
	import { imageUrl, recordUrl, setSite } from '#lib/exhibit/site.ts';
	import type { ShownExhibit } from '#lib/exhibit/types.ts';
	import Words from '#lib/exhibit/Words.svelte';
	import { typeset } from '#lib/shared/markdown.ts';
	import { hang, type Thing } from './hang.ts';
	import { saySize, sayShown } from './size.ts';
	import type { Walk } from './scene/walk.ts';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { exhibit, page, filePath = '/file/', preview = '' }: { exhibit: ShownExhibit; page: string; filePath?: string; preview?: string } = $props();

	const site = { base: '', get filePath() { return filePath; } };
	setSite(site);

	const hall = $derived(hang(exhibit, t));
	let at = $state(0);
	const thing = $derived(hall.things[at]);
	const room = $derived(hall.rooms[thing.room]);
	const item = $derived(thing.entry?.thing ?? null);

	/** Things with a content note stay covered until somebody asks to see them. */
	let uncovered = $state<number[]>([]);
	const needsAsking = (one: Thing) => Boolean(one.entry?.thing.content_note) && one.kind !== 'recording' && one.kind !== 'quote';
	const covered = $derived(needsAsking(thing) && !uncovered.includes(at));

	const NAMES: Record<Exclude<Thing['kind'], 'picture' | 'room'>, string> = { text: t('Words on the wall'), quote: t('A quote'), slip: t('No picture'), recording: t('A recording'), object: t('An object'), pointer: '' };
	const place = $derived.by(() => {
		if (thing.kind === 'picture') return t('Picture {n} of {total}', { n: thing.number, total: hall.pictures });
		if (thing.kind === 'room') return thing.room ? t('Room {n} of {total}', { n: thing.room, total: hall.rooms.length - 1 }) : t('The entrance');
		if (thing.kind === 'pointer') return thing.block?.kind === 'map' ? t('A map') : t('A timeline');
		return NAMES[thing.kind];
	});
	/** What a screen reader says on arriving: where this is in the walk, then what there is to see. */
	const heard = $derived.by(() => {
		if (thing.kind === 'room') return `${place}. ${room.title}. ${thing.room ? holds : ''}`.trim();
		if (covered) return t('{place}, covered. {title}. {content_note}', { place, title: item!.title, content_note: item!.content_note });
		return [place, item?.title ?? thing.title, thing.kind === 'picture' || thing.kind === 'object' ? item?.image?.alt : ''].filter(Boolean).join('. ');
	});

	/** "In this room: 6 pictures, a recording and an object." */
	const holds = $derived.by(() => {
		const count = (kind: Thing['kind']) => room.things.filter((other) => other.kind === kind).length;
		const said = (n: number, words: string) => (n ? [words] : []);
		const n = { picture: count('picture'), object: count('object'), recording: count('recording'), quote: count('quote'), slip: count('slip'), pointer: count('pointer') };
		const parts = [
			...said(n.picture, t.n(n.picture, 'a picture', '{n} pictures')),
			...said(n.object, t.n(n.object, 'an object', '{n} objects')),
			...said(n.recording, t.n(n.recording, 'a recording', '{n} recordings')),
			...said(n.quote, t.n(n.quote, 'a quote', '{n} quotes')),
			...said(n.slip, t.n(n.slip, 'a record with no picture', '{n} records with no picture')),
			...said(n.pointer, t.n(n.pointer, 'a map or timeline', '{n} maps and timelines'))
		];
		if (!parts.length) return '';
		return parts.length > 1 ? t('In this room: {things} and {last}.', { things: parts.slice(0, -1).join(', '), last: parts.at(-1) }) : t('In this room: {things}.', { things: parts[0] });
	});

	let canvas: HTMLCanvasElement;
	let panel: HTMLElement;
	let walk = $state<Walk | null>(null);
	let started = $state(false);
	let listening = $state(false);
	let touch = $state(false);
	let dialog = $state<HTMLDialogElement>();
	let holder = $state<HTMLElement>();

	const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
	/** Nobody is left at an empty screen: the exhibit's own page has everything. */
	const giveUp = () => goto(`${page}?room=no`, { replaceState: true });

	onMount(() => {
		let gone = false;
		touch = matchMedia('(pointer: coarse)').matches;
		const asked = Number(location.hash.slice(1));
		if (Number.isInteger(asked) && asked > 0 && asked < hall.things.length) at = asked;
		(async () => {
			try {
				if (!document.createElement('canvas').getContext('webgl2')) throw new Error('no 3D');
				const { startWalk } = await forWalking();
				const made = await startWalk({
					canvas,
					hall,
					look: exhibit.look,
					t,
					src: (one) => imageUrl(site, one.entry!.thing.image!),
					scan: (one) => `${filePath}${encodeURIComponent(one.entry!.thing.model!.id)}/scan.glb?copy=1`,
					still,
					covered: (one) => needsAsking(one) && !uncovered.includes(one.at),
					onpick: (to) => (to === at && covered ? uncover() : go(to)),
					onlost: giveUp
				});
				if (gone) return made.dispose();
				walk = made;
				if (at) await made.go(at, true);
				started = true;
			} catch {
				if (!gone) giveUp();
			}
		})();
		return () => {
			gone = true;
			walk?.dispose();
		};
	});

	async function go(to: number, jump = false) {
		if (to < 0 || to >= hall.things.length || to === at) return;
		at = to;
		panel.scrollTop = 0;
		replaceState(to ? `#${to}` : location.pathname + location.search, {});
		await walk?.go(to, jump);
	}
	function uncover() {
		uncovered = [...uncovered, at];
		walk?.cover(at, false);
	}
	function cover() {
		uncovered = uncovered.filter((one) => one !== at);
		walk?.cover(at, true);
	}

	async function listen() {
		listening = true;
		await tick();
		dialog?.showModal();
	}
	// The same player as on the exhibit's page, set up the same way.
	$effect(() => (listening && holder ? enhance(holder, t) : undefined));

	function keys(event: KeyboardEvent) {
		if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented || listening) return;
		if ((event.target as Element).closest?.('input, textarea, select, audio, video, summary, [role="slider"]')) return;
		const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
		if (!by) return;
		event.preventDefault();
		go(at + by);
	}
</script>

<svelte:window onkeydown={keys} />

<div class="walk" data-look={exhibit.look}>
	<div class={['view', { started }]}>
		<canvas bind:this={canvas} aria-hidden="true"></canvas>
		{#if !started}
			<p class="opening">
				<span role="status">{t('Opening the room…')}</span>
				<noscript><T of="The room needs JavaScript. <a>See the exhibit as a page</a> instead.">{#snippet a(words)}<a href={page}>{words}</a>{/snippet}</T></noscript>
			</p>
		{/if}
	</div>

	<section class="panel" aria-label={t('What you are looking at')} bind:this={panel}>
		<header>
			{#if preview}<p class="small"><T of="<strong>Preview.</strong> Anything visitors may not see is left out. <a>Back to editing</a>">{#snippet strong(words)}<strong>{words}</strong>{/snippet}{#snippet a(words)}<a href={preview}>{words}</a>{/snippet}</T></p>{/if}
			<h1><a lang={t.own(exhibit.title)} href={page}>{typeset(exhibit.title)}</a></h1>
		</header>

		<p class="visually-hidden" aria-live="polite">{started ? heard : ''}</p>

		<div class="label">
			<p class="where">{place}{#if thing.room && thing.kind !== 'room'}{' · '}{room.title}{/if}</p>

			{#if thing.kind === 'room'}
				<h2 lang={t.own(room.title)}>{typeset(room.title)}</h2>
				{#if !thing.room}
					{#if exhibit.subtitle}<p lang={t.own(exhibit.subtitle)} class="second">{typeset(exhibit.subtitle)}</p>{/if}
					{#if exhibit.summary}<p lang={t.own(exhibit.summary)}>{typeset(exhibit.summary)}</p>{/if}
					<p class="small">{touch ? t('Tap Next to walk through, or tap a picture to go up to it. Drag to look around.') : t('Press Next, or the right arrow key, to walk through. Choose a picture to go up to it. Drag to look around.')}</p>
				{:else if holds}<p>{holds}</p>{/if}
			{:else if item && thing.kind !== 'quote'}
				<h2><a lang={t.own(item.title)} href={recordUrl(site, item, thing.block?.kind === 'recording' ? thing.block.start : null)}>{typeset(item.title)}</a></h2>
				{#if item.creator || item.date_text}<p class="second">{[item.creator, item.date_text].filter(Boolean).join(', ')}</p>{/if}
				{#if covered}
					<div class="asks">
						<p><strong>{t('Before you look.')}</strong> <span lang={t.own(item.content_note)}>{item.content_note}</span></p>
						<button type="button" class="btn" onclick={uncover}>{t('Take off the cover')}</button>
					</div>
				{:else}
					{#if thing.title}<p lang={t.own(thing.title)} class="lead">{typeset(thing.title)}</p>{/if}
					{#if thing.body}<div class="words"><Words source={thing.body} level={3} /></div>{/if}
					{#if thing.entry?.caption}<p lang={t.own(thing.entry.caption)}>{typeset(thing.entry.caption)}</p>{/if}
					{#if thing.kind === 'recording'}
						<p><button type="button" class="btn" onclick={listen}>{item.media?.type === 'video' ? t('Watch, with the transcript') : t('Listen, with the transcript')}</button></p>
					{:else if thing.kind === 'object'}
						<div class="turn">
							<button type="button" class="btn quiet" onclick={() => walk?.turn(at, -45)}>{t('Turn left')}</button>
							<button type="button" class="btn quiet" onclick={() => walk?.turn(at, 45)}>{t('Turn right')}</button>
						</div>
					{:else if thing.kind === 'slip'}
						<p class="small">{t('There is no picture of this to show. Its record says more.')}</p>
					{/if}
					{#if needsAsking(thing)}<p><button type="button" class="link-btn" onclick={cover}>{t('Cover it again')}</button></p>{/if}
				{/if}
				<p class="small">
					{#if thing.shown}{sayShown(thing.shown, t)}{#if item.size}{' '}{t('It is {size}.', { size: saySize(item.size) })}{/if}<br />{/if}
					<span lang={t.own(item.credit)}>{item.credit}</span>
				</p>
			{:else if thing.kind === 'quote'}
				<blockquote><p lang={t.own(thing.body)}>{typeset(thing.body)}</p></blockquote>
				{#if thing.attribution}<p lang={t.own(thing.attribution)} class="second">{thing.attribution}</p>{/if}
				{#if item}<p class="small"><T of={'From <a>{title}</a>. {credit}'} values={{ title: typeset(item.title), credit: item.credit }}>{#snippet a(words)}<a href={recordUrl(site, item, thing.block?.kind === 'quote' ? thing.block.start : null)}>{words}</a>{/snippet}</T></p>{/if}
			{:else}
				{#if thing.title}<h2 lang={t.own(thing.title)}>{typeset(thing.title)}</h2>{/if}
				{#if thing.body}<div class="words"><Words source={thing.body} level={3} /></div>{/if}
				{#if thing.kind === 'pointer'}<p><a class="btn quiet" href="{page}{thing.anchor ? `#${thing.anchor}` : ''}">{thing.block?.kind === 'map' ? t('See the map') : t('See the timeline')}</a></p>{/if}
			{/if}
		</div>

		<nav aria-label={t('Rooms')}>
			<details>
				<summary>{t('All the rooms')}</summary>
				<ol>
					{#each hall.rooms as one (one.index)}
						<li><button type="button" class="link-btn" aria-current={one.index === thing.room ? 'true' : undefined} onclick={() => go(one.things[0].at)}>{one.index ? typeset(one.title) : t('The entrance')}</button></li>
					{/each}
				</ol>
			</details>
			<a href={page}>{t('See it as a page')}</a>
		</nav>
	</section>

	<div class="steps">
		<button type="button" class="btn quiet" onclick={() => go(at - 1)} disabled={at === 0}>{t('Previous')}</button>
		{#if at < hall.things.length - 1}<button type="button" class="btn" onclick={() => go(at + 1)}>{t('Next')}</button>
		{:else}<a class="btn" href={page}>{t('Leave the room')}</a>{/if}
	</div>
</div>

{#if listening && thing.block?.kind === 'recording'}
	<dialog bind:this={dialog} onclose={() => (listening = false)} aria-label={item?.title}>
		<form method="dialog"><button class="btn quiet">{t('Close')}</button></form>
		<div class="sw-exhibit" data-look={exhibit.look} bind:this={holder}><div class="sw-in"><Recording block={thing.block} start={thing.block.start} end={thing.block.end} level={2} /></div></div>
	</dialog>
{/if}

<style>
	.walk {
		--panel: 23rem;
		display: grid;
		grid-template-columns: minmax(0, 1fr) var(--panel);
		grid-template-rows: minmax(0, 1fr) auto;
		height: calc(100dvh - 3.8rem);
		min-height: 30rem;
	}
	.view {
		position: relative;
		grid-row: 1 / 3;
		overflow: hidden;
		background: #c9c6bf;
	}
	[data-look='paper'] .view {
		background: #b5ad9b;
	}
	[data-look='dark'] .view {
		background: #25282a;
		color: #edebe5;
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
		cursor: grab;
		opacity: 0;
		/* A finger moving up or down still scrolls the page. */
		touch-action: pan-y;
		transition: opacity 0.6s var(--ease);
	}
	.started canvas {
		opacity: 1;
	}
	.opening {
		position: absolute;
		inset: 0;
		display: grid;
		place-content: center;
		margin: 0;
		text-align: center;
	}
	.panel {
		padding: 1.25rem 1.5rem 1.5rem;
		overflow-y: auto;
		border-left: 1px solid var(--rule);
	}
	.panel p {
		margin: 0 0 0.75rem;
	}
	h1 {
		margin: 0 0 1.5rem;
		font-family: var(--sans);
		font-size: 0.92rem;
		font-weight: 500;
		line-height: 1.35;
	}
	h1 a {
		color: var(--ink-2);
	}
	.panel .label {
		font: inherit;
		letter-spacing: normal;
		text-transform: none;
		color: inherit;
	}
	.panel .where {
		margin-bottom: 0.4rem;
		font-size: 0.88rem;
		color: var(--ink-3);
	}
	h2 {
		margin: 0 0 0.4rem;
		font-size: 1.6rem;
		line-height: 1.18;
		text-wrap: balance;
	}
	h2 a {
		color: inherit;
		text-decoration-color: var(--rule-2);
	}
	.second {
		color: var(--ink-2);
	}
	.lead {
		font-family: var(--read);
		font-size: 1.15rem;
	}
	.words {
		font-family: var(--read);
		font-size: 1.08rem;
		line-height: 1.55;
	}
	blockquote {
		margin: 0;
		font-family: var(--read);
		font-size: 1.3rem;
		line-height: 1.4;
	}
	.small {
		font-size: 0.88rem;
		line-height: 1.5;
		color: var(--ink-2);
	}
	.asks {
		margin: 0.75rem 0 1rem;
		padding: 0.9rem 0 1rem;
		border-block: 1px solid var(--rule-2);
	}
	.turn {
		display: flex;
		gap: 0.6rem;
		margin-bottom: 0.9rem;
	}
	nav {
		display: grid;
		gap: 0.6rem;
		margin-top: 1.75rem;
		padding-top: 0.9rem;
		border-top: 1px solid var(--rule);
		font-size: 0.93rem;
	}
	nav ol {
		margin: 0.4rem 0 0;
		padding: 0;
		list-style: none;
	}
	nav li button {
		min-height: 2.4rem;
		text-align: left;
	}
	nav [aria-current] {
		font-weight: 600;
		color: var(--ink);
	}
	.steps {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.6rem;
		padding: 0.8rem 1.5rem;
		border-top: 1px solid var(--rule);
		border-left: 1px solid var(--rule);
	}
	.steps .btn {
		min-height: 3rem;
		justify-content: center;
		text-align: center;
	}
	dialog {
		width: min(64rem, calc(100vw - 2rem));
		max-height: calc(100dvh - 2rem);
		padding: 0;
		border: 1px solid var(--rule-2);
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 0.55);
	}
	dialog form {
		position: sticky;
		top: 0;
		z-index: 2;
		display: flex;
		justify-content: flex-end;
		padding: 0.75rem;
	}
	dialog :global(.sw-exhibit) {
		margin-top: -4.5rem;
	}
	@media (max-width: 56rem) {
		.walk {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: 54svh auto auto;
			height: auto;
			min-height: calc(100svh - 3.8rem);
		}
		.view {
			grid-row: 1;
		}
		.panel {
			order: 3;
			padding: 1rem var(--gutter) 2rem;
			border: 0;
		}
		h1 {
			margin-bottom: 0.9rem;
		}
		.steps {
			order: 2;
			position: sticky;
			top: 0;
			z-index: 2;
			padding: 0.6rem var(--gutter);
			border: 0;
			border-bottom: 1px solid var(--rule);
			background: var(--ground);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		canvas {
			transition: none;
		}
	}
</style>
