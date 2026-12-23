<script lang="ts">
	import { citations, plainText, type Citable } from '#lib/shared/cite.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { item }: { item: Citable } = $props();
	const list = $derived(citations(item));
	let copied = $state('');

	async function copy(style: string, text: string) {
		try {
			await navigator.clipboard.writeText(text);
			copied = style;
			setTimeout(() => (copied = copied === style ? '' : copied), 2500);
		} catch {
			copied = '';
		}
	}
</script>

<dl>
	{#each list as { style, runs } (style)}
		<dt class="label">{style}</dt>
		<dd>
			<p>{#each runs as run}{#if run.italic}<i lang={t.own(run.text)}>{run.text}</i>{:else}{run.text}{/if}{/each}</p>
			<button type="button" class="link-btn" onclick={() => copy(style, plainText(runs))} aria-label={style === 'Link' ? t('Copy the link') : t('Copy the {style} citation', { style })}>{copied === style ? t('Copied') : t('Copy')}</button>
		</dd>
	{/each}
</dl>
<p class="muted note">
	{#if !item.date_text}{t('The record has no date, so the citations have none.')} {/if}{t('Names are written as they are in the record, so you may need to put a family name first.')}
</p>

<style>
	dl {
		margin: 0;
	}
	dt {
		padding-top: 0.7rem;
	}
	dt:first-of-type {
		padding-top: 0;
	}
	dd {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0 1.5rem;
		margin: 0;
		padding-bottom: 0.5rem;
		border-bottom: 1px solid var(--rule);
	}
	dd p {
		margin: 0;
		font-family: var(--read);
		font-size: 1.05rem;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}
	button {
		flex: none;
		min-width: 3.5rem;
		min-height: 2.75rem;
		text-align: right;
	}
	.note {
		margin: 0.8rem 0 0;
		font-size: 0.95rem;
	}
</style>
