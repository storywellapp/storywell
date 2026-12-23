<script lang="ts">
	/**
	 * A recording, or part of one, with its transcript. On its own this is the
	 * browser's player and a list of lines. enhance.js turns it into one instrument.
	 */
	import Head from './Head.svelte';
	import Label from './Label.svelte';
	import { clock } from './layout.ts';
	import Noted from './Noted.svelte';
	import Picture from './Picture.svelte';
	import { getSite, recordUrl } from './site.ts';
	import type { Entry, ExhibitItem } from './types.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let {
		block,
		start,
		end,
		level
	}: { block: { title: string; body: string; item: Entry<ExhibitItem> }; start: number | null; end: number | null; level: number } = $props();

	const site = getSite();
	const item = $derived(block.item.thing);
	const media = $derived(item.media);
	const from = $derived(start ?? 0);
	const source = $derived(
		media ? `${site.base}${site.filePath}${encodeURIComponent(media.id)}${start || end ? `#t=${from}${end ? `,${end}` : ''}` : ''}` : ''
	);
	const captions = $derived(media?.captions ? `${site.base}/i/${encodeURIComponent(item.accession)}/captions/${encodeURIComponent(media.id)}` : '');
	const cors = $derived(site.base ? ('anonymous' as const) : undefined);
	const part = $derived(start !== null && start > 0 ? t('This part begins {start} into the recording.', { start: clock(start) }) : '');
</script>

<div data-set class="sw-block sw-recording">
	<Head title={block.title} body={block.body} {level} />
	<figure class="sw-heard">
		<div class="sw-heard-about">
			{#if item.image && media?.type !== 'video'}<div class="sw-hung"><Picture item={{ ...item, content_note: '' }} /></div>{/if}
			<Label entry={block.item} tag="div" seconds={start} />
		</div>
		{#if media}
			<div class="sw-heard-play">
				<Noted note={item.content_note} what={media.type === 'video' ? 'film' : 'recording'}>
					<div class="sw-player" data-start={from} data-end={end ?? ''} data-name={item.title}>
						{#if media.type === 'video'}
							<!-- svelte-ignore a11y_media_has_caption -->
							<video class="sw-media" src={source} controls preload="metadata" playsinline crossorigin={cors}>
								{#if captions}<track kind="captions" src={captions} srclang="en" label={t('Transcript')} default />{/if}
							</video>
						{:else}
							<audio class="sw-media" src={source} controls preload="metadata" crossorigin={cors} aria-label={item.title}></audio>
						{/if}
						{#if part}<p class="sw-part">{part}</p>{/if}
						{#if media.lines.length}
							<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
							<ol class={['sw-lines', media.lines.length > 14 && 'sw-lines-long']} aria-label={t('Transcript')} tabindex={media.lines.length > 14 ? 0 : undefined}>
								{#each media.lines as line, index (index)}
									<li class="sw-line" data-at={line.at} data-until={line.end}>
										<span class="sw-at">{clock(line.at - from)}</span>
										<p lang={t.own()} class="sw-spoken">
											{#if line.speaker && line.speaker !== media.lines[index - 1]?.speaker}<span class="sw-speaker">{line.speaker}</span>{/if}
											{line.text}
										</p>
									</li>
								{/each}
							</ol>
						{:else}
							<p class="sw-part">{t('There is no transcript for this recording yet.')}</p>
						{/if}
					</div>
				</Noted>
			</div>
		{:else}
			<p class="sw-heard-play sw-part">{t('This recording cannot be played here. Its full record says who may hear it.')}</p>
		{/if}
	</figure>
</div>
