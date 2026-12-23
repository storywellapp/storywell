<script lang="ts">
	import type { PageProps } from './$types';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();
	let { data }: PageProps = $props();

	const principles = [
		[t('The community decides'), t('The people closest to these records decide how they are kept and shown. Stewards answer to them, and the person who runs the software gets no special view.')],
		[t('Private until someone says otherwise'), t('Everything starts hidden. Nothing becomes public by accident or by default.')],
		[t('Ask first'), t('People who give material say how it can be used, and those choices are kept with it. They can change their minds at any time.')],
		[t('Publishing takes two people'), t('A second steward must approve anything before it goes live. Hiding something takes only one, so that protecting someone never has to wait.')],
		[t('Show your work'), t('Every finding links to its evidence and says how sure the stewards are. Doubts stay visible.')],
		[t('Words can do harm'), t('Old records carry the language of their time. Stewards can warn readers, describe things in respectful terms, and keep the original wording for accuracy.')],
		[t('Keep it for the long term'), t('Files are stored by their fingerprint and checked for damage. They stay in plain, open formats that outlast any software.')],
		[t('Free to leave'), t('Stewards can take a full copy of everything at any time, in a standard format, with no permission needed.')],
		[t('No tracking'), t('There are no analytics, advertising or third-party scripts here. We do not keep a record of who visits or what they read.')],
		[t('AI only by consent'), t('Nothing here is used to train AI models, and AI crawlers are turned away unless the stewards decide otherwise.')]
	];
</script>

<svelte:head><title>{t('How this archive works')} · {data.site.name}</title></svelte:head>

<div class="page">
	<header>
		<h1>{t('How this archive works')}</h1>
		<p class="lede">{t('{name} runs on Storywell, which is built around ten promises.', { name: data.site.name })}</p>
	</header>

	<ol class="plain promises">
		{#each principles as [title, text], index (title)}
			<li class="come tone{(index % 4) + 1}">
				<span class="n" aria-hidden="true">{index + 1}</span>
				<h2>{title}</h2>
				<p>{text}</p>
			</li>
		{/each}
	</ol>

	<section class="ledger privacy">
		<div class="margin label">{t('Your privacy')}</div>
		<div class="body">
			<p>{t('You can read everything public without an account. Cookies are used only to keep stewards and circle members signed in, and to remember the language you choose.')}</p>
			<p>{t('If you send a question, your contact details go only to the stewards and are deleted 30 days after they reply.')}</p>
			<p><T of="To ask for something to be corrected or removed, use the link on any item, or <a>write to the stewards</a>.">{#snippet a(words)}<a href="/ask?kind=removal">{words}</a>{/snippet}</T></p>
		</div>
	</section>
</div>

<style>
	header {
		padding-block: clamp(1.75rem, 5vw, 4rem) clamp(1.5rem, 3vw, 2.5rem);
	}
	.lede {
		margin-top: 1rem;
	}
	.promises {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 21rem), 1fr));
		gap: 1rem;
	}
	.promises li {
		padding: 1.4rem 1.6rem 1.7rem;
		border-radius: var(--r-2);
	}
	.tone1 {
		background: var(--tile-1);
	}
	.tone2 {
		background: var(--tile-2);
	}
	.tone3 {
		background: var(--tile-3);
	}
	.tone4 {
		background: var(--tile-4);
	}
	.n {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 2.6rem;
		line-height: 1.1;
	}
	h2 {
		margin: 1.6rem 0 0.5rem;
		font-size: calc(1.5rem * var(--title-size));
	}
	li p {
		margin: 0;
	}
	.privacy {
		margin-top: clamp(2.5rem, 5vw, 4rem);
	}
</style>
