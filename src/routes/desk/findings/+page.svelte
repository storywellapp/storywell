<script lang="ts">
	import HelpLink from '#lib/components/HelpLink.svelte';
	import type { PageProps } from './$types';
	import { CERTAINTY } from '#lib/shared/vocab.ts';

	let { data, form }: PageProps = $props();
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
	<button class="btn quiet">Add finding</button>
</form>

<ul class="rows">
	{#each data.findings as finding (finding.id)}
		<li>
			<a class="title" href="/desk/findings/{finding.id}">{finding.statement}</a>
			<p class="label">{label(finding.certainty)} · {finding.status} · {finding.sources} {finding.sources === 1 ? 'source' : 'sources'}</p>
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
		margin-bottom: 2rem;
	}
	.title {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.2rem;
		line-height: 1.25;
		text-decoration: none;
	}
	.rows p {
		margin: 0.15rem 0 0;
	}
</style>
