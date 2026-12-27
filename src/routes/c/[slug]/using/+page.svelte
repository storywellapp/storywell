<script lang="ts">
	import type { PageProps } from './$types';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();
	let { data }: PageProps = $props();
	const root = $derived(`/ask?collection=${data.collection.slug}`);
</script>

<svelte:head><title>{t('Using what is here')} · {data.collection.title}</title></svelte:head>

<div class="page cards">
	<header>
		<h1>{t('Using what is here')}</h1>
		<p class="lede">{t('For teachers, writers, filmmakers, families, and anyone else who wants to take something from here into their own work.')}</p>
	</header>

	{#if data.collection.use_words}
		<section class="ledger">
			<div class="margin label">{t('From the stewards')}</div>
			<div class="body prose">{#each data.collection.use_words.split(/\n{2,}/) as para, n (n)}<p lang={t.own(para)} class="own">{para}</p>{/each}</div>
		</section>
	{/if}

	<section class="ledger">
		<div class="margin label">{t('Without asking')}</div>
		<div class="body prose">
			<ul>
				<li><T of="Link to any page. The address of an item stays the same for good." both /></li>
				<li><T of="Cite an item. Every item’s page has the citation ready to copy, and as a file for Zotero, EndNote and LaTeX." both /></li>
				<li><T of="Quote a short passage from a page or a transcript, and say where it is from." both /></li>
				{#if data.free}<li><T of={'Use anything whose page says that no copyright is known, or that has an open license. In this collection that is <b>{n} of {total}</b> items.'} values={{ n: data.free, total: data.all }} both>{#snippet b(words)}<strong>{words}</strong>{/snippet}</T></li>{/if}
				{#if data.lets_in}<li><T of="Show an item on your own website, if the stewards have let your site in. The item’s page has a Share button with the line to paste." both /></li>{/if}
			</ul>
		</div>
	</section>

	<section class="ledger">
		<div class="margin label">{t('Ask first')}</div>
		<div class="body prose">
			<p><T of="Ask before you print, film, sell or publish anything else. The question is on every item’s page, under “Use this”. You get a private page where the answer appears, and you do not need an account." both /></p>
			<p><T of="The archive can only give permission for what is its own. If something belongs to somebody else, the stewards can tell you so, and who it is if that person has agreed to be named." both /></p>
			<p><a class="btn quiet" href="{root}&kind=use">{t('Ask to use something')}</a></p>
		</div>
	</section>

	{#if data.credit}
		<section class="ledger">
			<div class="margin label">{t('Give credit')}</div>
			<div class="body prose">
				<p>{t('Print the credit that is on the item’s page, with its number or its address. For example:')}</p>
				<blockquote><p lang={t.own(data.credit)}>{data.credit} {data.address}</p></blockquote>
				<p><T of="Please leave the picture whole, and keep what the page says about it. If the people in a picture are named, name them." both /></p>
			</div>
		</section>
	{/if}

	<section class="ledger">
		<div class="margin label">{t('People come first')}</div>
		<div class="body prose">
			<p><T of="Some of what is here shows living people, or tells about somebody’s family. Something can be free of copyright and still be private. If you are not sure how a family would feel about it, ask the stewards." both /></p>
		</div>
	</section>

	<section class="ledger">
		<div class="margin label">{t('If it is yours')}</div>
		<div class="body prose">
			<p><T of="This archive tries to show only what it may show. If something here belongs to you and you did not agree to it, tell the stewards. They can hide it right away while they look into it." both /></p>
			<p><a class="btn quiet" href="{root}&kind=rights">{t('This is mine')}</a></p>
			{#if data.collection.legal_contact}<p><T of="For a formal notice about rights, write to:" both /><br /><span class="own" lang={t.own(data.collection.legal_contact)}>{data.collection.legal_contact}</span></p>{/if}
		</div>
	</section>

	<section class="ledger">
		<div class="margin label">{t('For websites and libraries')}</div>
		<div class="body prose">
			<p>
				<T of="The public catalog is a spreadsheet: <a>with plain headings</a>, or <a2>with the headings libraries share</a2>. Other archives can collect the records at <a3>this address</a3> (OAI-PMH).">{#snippet a(words)}<a href="/c/{data.collection.slug}/catalog.csv">{words}</a>{/snippet}{#snippet a2(words)}<a href="/c/{data.collection.slug}/dublin-core.csv">{words}</a>{/snippet}{#snippet a3(words)}<a href="/oai?verb=Identify">{words}</a>{/snippet}</T>
			</p>
		</div>
	</section>
</div>

<style>
	header {
		padding-block: clamp(1.75rem, 4vw, 3rem) clamp(1.5rem, 3vw, 2.25rem);
	}
	.own {
		white-space: pre-line;
	}
</style>
