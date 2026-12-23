<script lang="ts">
	import HelpLink from '#lib/components/HelpLink.svelte';
	import type { PageProps } from './$types';
	import { CERTAINTY } from '#lib/shared/vocab.ts';

	let { data, form }: PageProps = $props();
	const STATUS: Record<string, string> = { draft: 'Draft', review: 'Waiting for review', published: 'Published' };
	const label = (key: string) => CERTAINTY.find(([value]) => value === key)?.[1] ?? key;
</script>

<svelte:head><title>Findings · Desk</title></svelte:head>

<div class="page-head"><h1>Findings</h1><HelpLink topic="findings" /></div>
<p class="lede">Statements the archive makes, each tied to its evidence.</p>

<form method="POST" class="new">
	<input type="hidden" name="collection" value={data.active?.id} />
	<div class="field">
		<label for="statement">New finding</label>
		<textarea id="statement" name="statement" rows="2" required placeholder="State one thing the records show."></textarea>
	</div>
	{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}
	<button class="btn">Add finding</button>
</form>

<ul class="plain findings">
	{#each data.findings as finding (finding.id)}
		<li>
			<a href="/desk/findings/{finding.id}">
				<span class="title">{finding.statement}</span>
				<span class="foot"><span class="tag">{label(finding.certainty)}</span><span>{STATUS[finding.status] ?? finding.status}</span><span>{finding.sources} {finding.sources === 1 ? 'source' : 'sources'}</span></span>
			</a>
		</li>
	{:else}
		<li class="muted">No findings yet.</li>
	{/each}
</ul>

<style>
	.lede {
		margin-bottom: 1.5rem;
	}
	.new {
		max-width: 44rem;
		margin-bottom: 2.25rem;
	}
	.findings {
		display: grid;
		gap: 0.75rem;
	}
	.findings a {
		display: grid;
		gap: 0.6rem;
		padding: 1.15rem 1.3rem;
		color: inherit;
		background: var(--raised);
		border: 1px solid var(--rule);
		border-radius: var(--r-2);
		text-decoration: none;
		transition:
			transform 0.25s var(--ease),
			box-shadow 0.25s var(--ease);
	}
	.findings a:hover {
		transform: translateY(-2px);
		box-shadow: var(--lift);
	}
	.title {
		max-width: 46rem;
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: calc(1.2rem * var(--title-size));
		line-height: 1.3;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 0.9rem;
		align-items: center;
		font-size: 0.95rem;
		color: var(--ink-3);
	}
</style>
