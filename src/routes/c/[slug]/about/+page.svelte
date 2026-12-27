<script lang="ts">
	import type { PageProps } from './$types';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();
	let { data }: PageProps = $props();
</script>

<svelte:head><title>{t('About')} · {data.collection.title}</title></svelte:head>

<div class="page cards">
	<header>
		<h1>{t('About this collection')}</h1>
	</header>

	{#if data.collection.statement}
		<section class="ledger">
			<div class="margin label">{t('What this is')}</div>
			<div class="body prose"><p lang={t.own(data.collection.statement)}>{data.collection.statement}</p></div>
		</section>
	{/if}

	{#if data.collection.language_note}
		<section class="ledger">
			<div class="margin label">{t('A note on language')}</div>
			<div class="body prose"><p lang={t.own(data.collection.language_note)}>{data.collection.language_note}</p></div>
		</section>
	{/if}

	{#each [[t('Who the stewards answer to'), data.collection.answers_to], [t('What we collect'), data.collection.collects], [t('What we do not collect'), data.collection.declines], [t('How we decide'), data.collection.decides]] as [label, value] (label)}
		{#if value}
			<section class="ledger">
				<div class="margin label">{label}</div>
				<div class="body prose">{#each value.split(/\n{2,}/) as para, n (n)}<p lang={t.own(para)}>{para}</p>{/each}</div>
			</section>
		{/if}
	{/each}

	<section class="ledger">
		<div class="margin label">{t('Who looks after it')}</div>
		<div class="body">
			<p lang={t.own(data.collection.keepers)}>{data.collection.keepers}</p>
			<p class="muted">
				{#if data.collection.second_review}
					{t('Nothing is published until two stewards have looked at it.')}
				{:else}
					{t('One person can publish here. Each time, they answer four questions about rights, people, harm and accuracy.')}
				{/if}
			</p>
		</div>
	</section>

	<section class="ledger">
		<div class="margin label">{t('Look closer')}</div>
		<div class="body">
			<p><T of="<a>Using what is here</a>: what you can do without asking, and how to ask for the rest.">{#snippet a(words)}<a href="/c/{data.collection.slug}/using">{words}</a>{/snippet}</T></p>
			{#if data.guide}<p><T of="<a>Guide to this collection</a>, with what it holds, series by series.">{#snippet a(words)}<a href="/c/{data.collection.slug}/guide">{words}</a>{/snippet}</T></p>{/if}
			<p>
				<T of="The public catalog as a spreadsheet: <a>with plain headings</a>, or <a2>with the headings libraries share</a2> (Dublin Core, which Omeka S can read).">{#snippet a(words)}<a href="/c/{data.collection.slug}/catalog.csv">{words}</a>{/snippet}{#snippet a2(words)}<a href="/c/{data.collection.slug}/dublin-core.csv">{words}</a>{/snippet}</T>
			</p>
		</div>
	</section>

	<section class="ledger">
		<div class="margin label">{t('Contact the stewards')}</div>
		<div class="body">
			<p>
				<T of="<a>Suggest a correction</a> or <a2>ask for something to be removed</a2>.">{#snippet a(words)}<a href="/ask?collection={data.collection.slug}&kind=correction">{words}</a>{/snippet}{#snippet a2(words)}<a href="/ask?collection={data.collection.slug}&kind=removal">{words}</a>{/snippet}</T>
			</p>
		</div>
	</section>
</div>

<style>
	header {
		padding-block: clamp(1.75rem, 4vw, 3rem) clamp(1.5rem, 3vw, 2.25rem);
	}
</style>
