<script lang="ts">
	import type { PageProps } from './$types';
	import { CERTAINTY } from '#lib/shared/vocab.ts';

	let { data }: PageProps = $props();
	const groups = $derived(
		CERTAINTY.map(([key, label, meaning]) => ({
			key,
			label,
			meaning,
			findings: data.findings.filter((finding) => finding.certainty === key)
		})).filter((group) => group.findings.length)
	);
</script>

<svelte:head><title>Findings · {data.collection.title}</title></svelte:head>

<div class="page">
	<header>
		<p class="label"><a href="/c/{data.collection.slug}">{data.collection.title}</a></p>
		<h1>Findings</h1>
		<p class="lede">What the stewards believe these records show, and how sure they are. Every finding links to its evidence.</p>
	</header>

	{#each groups as group (group.key)}
		<section class="ledger">
			<div class="margin">
				<h2 class="h3">{group.label}</h2>
				<p class="label">{group.meaning}</p>
			</div>
			<ul class="body plain">
				{#each group.findings as finding (finding.id)}
					<li>
						<a href="/f/{finding.id}">{finding.statement}</a>
						<span class="label">{finding.sources} {finding.sources === 1 ? 'source' : 'sources'}</span>
					</li>
				{/each}
			</ul>
		</section>
	{:else}
		<p class="muted">No findings have been published yet.</p>
	{/each}
</div>

<style>
	header {
		padding-block: 3rem 2.5rem;
	}
	.lede {
		margin-top: 1rem;
	}
	li {
		padding-block: 0.5rem;
	}
	li a {
		font-family: var(--serif);
		font-size: 1.3rem;
		line-height: 1.26;
		text-decoration: none;
		display: block;
		max-width: 56ch;
	}
	li a:hover {
		text-decoration: underline;
		text-decoration-color: var(--accent-text);
		text-decoration-thickness: 1px;
	}
	.margin .label {
		margin-top: 0.3rem;
	}
</style>
