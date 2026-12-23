<script lang="ts">
	/**
	 * An old picture over a new one of the same view. Without JavaScript they are
	 * two pictures, one above the other.
	 */
	import { onMount } from 'svelte';
	import type { StopPicture } from '#lib/server/tours.ts';
	import { failed } from './failed.ts';
	import { pictureUrl } from './files.ts';
	import Shown from './Shown.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { then, now, src = (url) => url }: { then: StopPicture; now: StopPicture; src?: (url: string) => string } = $props();

	const uid = $props.id();
	/** How much of the older picture is showing, from the left, in hundredths. */
	let old = $state(50);
	let live = $state(false);
	let frame = $state<HTMLElement>();
	let missing = $state(false);
	onMount(() => (live = true));

	const before = $derived(then.date || t('Then'));
	const after = $derived(now.date && now.date !== before ? now.date : t('Now'));

	function drag(event: PointerEvent) {
		if (!frame || (event.type === 'pointermove' && !event.buttons)) return;
		if (event.type === 'pointerdown') frame.setPointerCapture(event.pointerId);
		const box = frame.getBoundingClientRect();
		old = Math.round(Math.min(100, Math.max(0, ((event.clientX - box.left) / box.width) * 100)));
	}
</script>

{#if !live || then.note || now.note || missing}
	<Shown picture={then} {src} />
	<Shown picture={now} {src} />
{:else}
	<figure>
		<!-- Dragging is a shortcut. The buttons and the slider under it do the same thing. -->
		<div class="frame" role="presentation" bind:this={frame} onpointerdown={drag} onpointermove={drag} style:aspect-ratio="{then.image.width ?? 4} / {then.image.height ?? 3}">
			<img src={src(pictureUrl(now.image.id))} alt="{after}: {now.image.alt}" style:transform="translate({now.shift_x * 100}%, {now.shift_y * 100}%) scale({now.zoom})" draggable="false" {@attach failed(() => (missing = true))} />
			<img src={src(pictureUrl(then.image.id))} alt="{before}: {then.image.alt}" style:clip-path="inset(0 {100 - old}% 0 0)" draggable="false" {@attach failed(() => (missing = true))} />
			{#if old > 0 && old < 100}<span class="edge" style:left="{old}%"></span>{/if}
		</div>
		<div class="turn">
			<button type="button" onclick={() => (old = 100)} aria-pressed={old === 100}>{before}</button>
			<label class="visually-hidden" for="{uid}-old">{t('How much of the older picture to show')}</label>
			<input id="{uid}-old" type="range" min="0" max="100" bind:value={old} aria-valuetext={t('{old} percent of the older picture', { old })} />
			<button type="button" onclick={() => (old = 0)} aria-pressed={old === 0}>{after}</button>
		</div>
		<figcaption>
			{#each [then, now] as one, i (i)}
				<p>{#if one.caption && !(i ? after : before).includes(one.caption)}<span lang={t.own(one.caption)}>{one.caption}</span>{/if}<strong>{i ? after : before}:</strong> <a lang={t.own(one.title)} href="/i/{one.accession}">{one.title}</a>. <span lang={t.own(one.credit)}>{one.credit}</span></p>
			{/each}
		</figcaption>
	</figure>
{/if}

<style>
	figure {
		margin: 0 0 1.75rem;
	}
	.frame {
		position: relative;
		overflow: hidden;
		max-height: 80vh;
		border-radius: var(--r);
		background: var(--wash);
		cursor: ew-resize;
		/* A finger moving up or down still scrolls the page. */
		touch-action: pan-y;
		user-select: none;
	}
	img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.edge {
		position: absolute;
		inset-block: 0;
		width: 3px;
		margin-left: -1.5px;
		background: #fff;
		box-shadow: 0 0 0 1px rgb(0 0 0 / 35%);
	}
	.turn {
		display: grid;
		grid-template-columns: auto 1fr auto;
		gap: 0.75rem;
		align-items: center;
		margin-top: 0.6rem;
	}
	button {
		min-height: 2.75rem;
		padding: 0.4rem 0.9rem;
		border: 1px solid var(--rule-2);
		border-radius: 999px;
		background: var(--raised);
		color: var(--ink);
		font: inherit;
		cursor: pointer;
	}
	button[aria-pressed='true'] {
		border-color: var(--accent-text);
		background: var(--accent-text);
		color: var(--on-accent);
	}
	input {
		width: 100%;
		min-height: 2.75rem;
		accent-color: var(--accent-text);
	}
	figcaption {
		margin-top: 0.5rem;
		font-size: 0.86rem;
		line-height: 1.45;
		color: var(--ink-2);
	}
	figcaption p {
		margin: 0 0 0.4rem;
	}
	figcaption span {
		display: block;
		font-family: var(--read);
		font-size: 1.05rem;
		color: var(--ink);
	}
</style>
