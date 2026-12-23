<script lang="ts">
	import type { PageProps } from './$types';
	import Certainty from '#lib/components/Certainty.svelte';
	import { CERTAINTY } from '#lib/shared/vocab.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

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

<svelte:head><title>{t('Findings')} · {data.collection.title}</title></svelte:head>

<div class="page">
	<header>
		<h1>{t('Findings')}</h1>
		<p class="lede">{t('What the stewards believe these records show, and how sure they are. Every finding links to its evidence.')}</p>
	</header>

	{#each groups as group (group.key)}
		<section>
			<h2><Certainty certainty={group.key} meaning /></h2>
			<ul class="plain">
				{#each group.findings as finding (finding.id)}
					<li class="come">
						<a href="/f/{finding.id}">
							<span lang={t.own(finding.statement)} class="statement">{finding.statement}</span>
							<span class="label">{t.n(finding.sources, '{n} source', '{n} sources')}</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{:else}
		<p class="muted">{t('No findings have been published yet.')}</p>
	{/each}
</div>

<style>
	header {
		padding-block: clamp(1.75rem, 4vw, 3rem) clamp(1rem, 2vw, 1.5rem);
	}
	.lede {
		margin-top: 1rem;
	}
	section {
		padding-top: clamp(1.5rem, 3vw, 2.5rem);
	}
	h2 {
		margin-bottom: 1rem;
		font: 500 1.05rem/1.4 var(--sans);
		letter-spacing: 0;
	}
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 24rem), 1fr));
		gap: 1rem;
	}
	a {
		display: grid;
		align-content: space-between;
		gap: 1.5rem;
		height: 100%;
		min-height: 11rem;
		padding: 1.4rem 1.5rem;
		background: var(--wash);
		border-radius: var(--r-2);
		text-decoration: none;
		transition:
			transform 0.3s var(--ease),
			box-shadow 0.3s;
	}
	a:hover {
		transform: translateY(-3px);
		box-shadow: var(--lift);
	}
	.statement {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: calc(1.4rem * var(--title-size));
		letter-spacing: calc(var(--title-track) * 0.6);
		line-height: calc(var(--title-lead) + 0.18);
	}
</style>
