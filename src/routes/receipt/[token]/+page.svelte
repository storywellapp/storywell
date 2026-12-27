<script lang="ts">
	import type { PageProps } from './$types';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import Guest from '#lib/components/Guest.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Part from '#lib/components/Part.svelte';
	import { formatDay } from '#lib/shared/dates.ts';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();
	const stateWords: Record<string, string> = {
		received: t('The stewards have what you sent, and will read it.'),
		accepted: t('The stewards have accepted what you sent, and are getting it ready.'),
		declined: t('The stewards decided not to add this to the collection.'),
		withdrawn: t('You withdrew this. Nobody outside the stewards can see it.')
	};
	const itemWords: Record<string, string> = {
		draft: t('Private'),
		review: t('Being reviewed'),
		published: t('Published'),
		withdrawn: t('Withdrawn')
	};
	const shown = $derived(data.items.some((item) => item.status === 'published'));
	const status = $derived(data.deposit.status);
	const steps = $derived([
		{ name: t('You sent it'), done: true },
		{ name: t('A steward accepted it'), done: status === 'accepted' || shown },
		{ name: t('It is in the archive'), done: shown }
	]);
</script>

<svelte:head>
	<title>{t('Your receipt')} · {data.site.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<Guest title={t('Thank you, {depositor_name}', { depositor_name: data.deposit.depositor_name })} label={t('Received {date}', { date: formatDay(data.deposit.created_at, t.lang) })} icon="check" tone={4}>
	{#snippet words()}
		<p>{shown && status !== 'withdrawn' ? t('What you sent is in the archive.') : stateWords[status]}</p>
	{/snippet}

	{#if status === 'received' || status === 'accepted'}
		<ol class="steps">
			{#each steps as step (step.name)}
				<li class={{ done: step.done }}><span class="dot">{#if step.done}<Icon name="check" size={16} />{/if}</span>{step.name}<span class="visually-hidden">({step.done ? t('done') : t('not yet')})</span></li>
			{/each}
		</ol>
	{/if}

	<Part title={t('What you sent')}>
		<ul class="sent">
			{#each data.items as item (item.accession)}
				<li>
					<span>{#if item.status === 'published'}<a lang={t.own(item.title)} href="/i/{item.accession}">{item.title}</a>{:else}{item.title}{/if}</span>
					<span class="label">{item.accession} · {itemWords[item.status]}</span>
				</li>
			{/each}
		</ul>
	</Part>

	<Part title={t('Keep the address of this page')}>
		<p class="muted"><T of="Open it again to see how far things have come, or to change your mind. Anyone who has it can withdraw what you sent, so keep it to yourself." both /></p>
		<CopyLink value={data.url} hint="" />
	</Part>

	{#if status !== 'withdrawn'}
		<Part title={t('Changed your mind?')}>
			<p class="muted"><T of="You can withdraw at any time. The archive stops showing what you sent right away." both /></p>
			<form method="POST" action="?/withdraw"><button class="btn danger"><T of="Withdraw what I sent" both /></button></form>
		</Part>
	{/if}
</Guest>

<style>
	.steps {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.75rem;
		margin: 0 0 clamp(2rem, 5vh, 3.25rem);
		padding: 0;
		list-style: none;
	}
	.steps li {
		position: relative;
		display: grid;
		gap: 0.6rem;
		align-content: start;
		font-weight: 600;
		line-height: 1.3;
		color: var(--ink-3);
	}
	/* The line from one step to the next. */
	.steps li:not(:last-child)::before {
		content: '';
		position: absolute;
		left: 2.25rem;
		right: -0.5rem;
		top: calc(1rem - 1px);
		height: 2px;
		background: var(--rule-2);
	}
	.steps .done {
		color: var(--ink);
	}
	.steps .done:has(+ .done)::before {
		background: var(--ink);
	}
	.dot {
		display: grid;
		place-items: center;
		width: 2rem;
		height: 2rem;
		border: 2px solid var(--rule-2);
		border-radius: 50%;
	}
	.done .dot {
		color: var(--ground);
		background: var(--ink);
		border-color: var(--ink);
	}
	.sent {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.sent li {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.5rem;
		align-items: baseline;
		justify-content: space-between;
		padding: 0.95rem 1.1rem;
		background: var(--wash);
		border-radius: var(--r);
	}
	.sent li + li {
		margin-top: 0.4rem;
	}
	.sent .label {
		margin: 0;
	}
</style>
