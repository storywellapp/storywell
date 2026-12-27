<script lang="ts">
	import type { PageProps } from './$types';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import Guest from '#lib/components/Guest.svelte';
	import Part from '#lib/components/Part.svelte';
	import { formatDay } from '#lib/shared/dates.ts';
	import { noteWords, WIDEST_WORDS } from '#lib/shared/gatherings.ts';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	const mine = $derived(data.mine);
	const itemState = (item: { status: string; record_access: string }) =>
		item.status === 'published' ? (item.record_access === 'public' ? t('Anyone can see it') : t('Your group can see it')) : item.status === 'review' ? t('Being reviewed') : item.status === 'withdrawn' ? t('Hidden') : t('Only stewards can see it');
	const noteState = (note: { status: string; access: string }) => (note.status !== 'kept' || note.access === 'stewards' ? t('Only stewards can see it') : note.access === 'group' ? t('Kept for your group') : t('Kept with the page of the gathering'));
</script>

<svelte:head>
	<title>{t('What you sent')} · {data.site.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<Guest title={mine.taken_back_at ? t('You took this back') : mine.name ? t('Thank you, {depositor_name}', { depositor_name: mine.name }) : t('Thank you')} label={t('Received {date}', { date: formatDay(mine.created_at, t.lang) })} icon="check" tone={4}>
	{#snippet words()}
		<p class="for" lang={t.own(mine.title)}>{mine.title}</p>
		{#if mine.taken_back_at}<p><T of="Your words are deleted. What had not been shown to anyone is deleted too. Anything that had been shown is hidden, and the stewards have been asked to delete it." both /></p>
		{:else}<p>{mine.read_at ? t('The stewards have read it.') : t('The stewards have it, and will read it.')} <T of="You said it may be seen by:" both /> <strong><T of={WIDEST_WORDS[mine.widest]} both /></strong></p>{/if}
	{/snippet}

	{#if !mine.taken_back_at}
		<Part title={t('Keep the address of this page')}>
			<p class="muted"><T of="It is the only way back here, because nobody wrote down who you are. Open it again to see what became of what you sent, or to take it back. Anyone who has it can do the same, so keep it to yourself." both /></p>
			<CopyLink value={data.url} hint="" />
		</Part>
	{/if}

	{#if data.notes.length || data.items.length}
		<Part title={t('What you sent')}>
			<ul class="plain">
				{#each data.notes as note (note.id)}<li><span class="label">{t(noteWords(note.kind).title)}</span><p lang={t.own(note.body)}>{note.body}</p><span class="label">{noteState(note)}</span></li>{/each}
				{#each data.items as item (item.accession)}<li><p>{#if item.status === 'published' && item.record_access === 'public'}<a href="/i/{item.accession}">{item.title}</a>{:else}{item.title}{/if}</p><span class="label">{item.accession} · {itemState(item)}</span></li>{/each}
			</ul>
		</Part>
	{/if}

	{#if !mine.taken_back_at || data.unfinished}
		<Part title={t('Changed your mind?')}>
			<p class="muted"><T of="You can take back everything you sent, at any time and without a reason. Copies that other people made while it was public cannot be called back." both /></p>
			<form method="POST" action="?/takeBack"><button class="btn danger"><T of="Take back what I sent" both /></button></form>
		</Part>
	{/if}
</Guest>

<style>
	.for {
		font-weight: 600;
	}
	li {
		padding: 0.95rem 1.1rem;
		background: var(--wash);
		border-radius: var(--r);
	}
	li + li {
		margin-top: 0.4rem;
	}
	li p {
		margin: 0.15rem 0;
		white-space: pre-line;
		overflow-wrap: anywhere;
	}
	li .label {
		margin: 0;
	}
</style>
