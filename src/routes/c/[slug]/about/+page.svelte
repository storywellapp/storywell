<script lang="ts">
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<svelte:head><title>About · {data.collection.title}</title></svelte:head>

<div class="page">
	<header>
		<p class="label"><a href="/c/{data.collection.slug}">{data.collection.title}</a></p>
		<h1>About this collection</h1>
	</header>

	{#if data.collection.statement}
		<section class="ledger">
			<div class="margin label">What this is</div>
			<div class="body prose"><p>{data.collection.statement}</p></div>
		</section>
	{/if}

	{#if data.collection.language_note}
		<section class="ledger">
			<div class="margin label">A note on language</div>
			<div class="body prose"><p>{data.collection.language_note}</p></div>
		</section>
	{/if}

	{#each [['Who the stewards answer to', data.collection.answers_to], ['What we collect', data.collection.collects], ['What we do not collect', data.collection.declines], ['How we decide', data.collection.decides]] as [label, value] (label)}
		{#if value}
			<section class="ledger">
				<div class="margin label">{label}</div>
				<div class="body prose">{#each value.split(/\n{2,}/) as para, n (n)}<p>{para}</p>{/each}</div>
			</section>
		{/if}
	{/each}

	<section class="ledger">
		<div class="margin label">Who looks after it</div>
		<div class="body">
			<p>{data.collection.keepers}</p>
			<p class="muted">
				{#if data.collection.second_review}
					Nothing is published until two stewards have looked at it.
				{:else}
					One person can publish here. Each time, they answer four questions about rights, people, harm and accuracy.
				{/if}
			</p>
		</div>
	</section>

	<section class="ledger">
		<div class="margin label">Look closer</div>
		<div class="body">
			{#if data.guide}<p><a href="/c/{data.collection.slug}/guide">Guide to this collection</a>, with what it holds, series by series.</p>{/if}
			<p>
				The public catalog as a spreadsheet: <a href="/c/{data.collection.slug}/catalog.csv">with plain headings</a>, or
				<a href="/c/{data.collection.slug}/dublin-core.csv">with the headings libraries share</a> <span class="muted">(Dublin Core, which Omeka S can read)</span>.
			</p>
		</div>
	</section>

	<section class="ledger">
		<div class="margin label">Contact the stewards</div>
		<div class="body">
			<p>
				<a href="/ask?collection={data.collection.slug}&kind=correction">Suggest a correction</a> or
				<a href="/ask?collection={data.collection.slug}&kind=removal">ask for something to be removed</a>.
			</p>
		</div>
	</section>
</div>

<style>
	header {
		padding-block: 3rem 2.5rem;
	}
</style>
