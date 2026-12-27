<script lang="ts">
	import guide from '../../../../docs/stewards-guide.md?raw';
	import Markdown from '#lib/components/Markdown.svelte';
	import { renderMarkdown, sections } from '#lib/shared/markdown.ts';

	const blocks = renderMarkdown(guide);
	const intro = blocks.slice(1, blocks.findIndex((block) => block.type === 'heading'));
	const parts = sections(blocks);
	const contents = blocks.flatMap((block) =>
		block.type === 'heading' && block.level <= 3 ? [{ id: block.id, level: block.level, title: block.c.map((n) => ('v' in n ? n.v : '')).join('') }] : []
	);
</script>

<svelte:head><title>Guide · Desk</title></svelte:head>

<div class="guide">
	<header>
		<p class="label">For stewards</p>
		<h1>Guide</h1>
		<div class="lede"><Markdown blocks={intro} /></div>
	</header>

	<nav aria-label="In this guide" class="contents">
		<p class="label">In this guide</p>
		<ol>
			{#each contents as entry (entry.id)}
				<li class={{ sub: entry.level === 3 }}><a href="#{entry.id}">{entry.title}</a></li>
			{/each}
		</ol>
	</nav>

	<div class="text prose">
		{#each parts as part (part.id)}
			<section aria-labelledby={part.id}>
				<h2 id={part.id}>{part.title}</h2>
				<Markdown blocks={part.blocks} />
			</section>
		{/each}
		<p class="muted end">This guide is part of Storywell and lives in the code as <code>docs/stewards-guide.md</code>. If something here is unclear, that is worth fixing.</p>
	</div>
</div>

<style>
	.guide {
		display: grid;
		grid-template-columns: 1fr;
		gap: 0 clamp(2rem, 5vw, 4.5rem);
	}
	header {
		grid-column: 1 / -1;
		max-width: 44rem;
		padding-bottom: 1.5rem;
	}
	.lede :global(p) {
		margin: 0;
	}
	.contents ol {
		margin: 0.5rem 0 2rem;
		padding: 0;
		list-style: none;
		columns: 2 12rem;
	}
	.contents li {
		break-inside: avoid;
		padding: 0.2rem 0;
		font-size: 0.93rem;
	}
	.contents li.sub {
		padding-left: 0.9rem;
		font-size: 0.86rem;
	}
	.contents a {
		color: var(--ink-2);
		text-decoration: none;
	}
	.contents a:hover {
		color: var(--ink);
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	.text {
		max-width: 40rem;
	}
	section {
		padding-top: 0.5rem;
		scroll-margin-top: 1.5rem;
	}
	section + section {
		margin-top: 2.25rem;
		border-top: 1px solid var(--rule);
	}
	.text :global(h2) {
		font-size: 1.65rem;
		margin: 1.25rem 0 0.75rem;
		scroll-margin-top: 1.5rem;
	}
	.text :global(h3) {
		font-family: var(--sans);
		font-size: 1rem;
		font-weight: 600;
		margin: 1.75rem 0 0.5rem;
		scroll-margin-top: 1.5rem;
	}
	.text :global(:target) {
		color: var(--accent-text);
	}
	.text :global(li) {
		margin: 0.3rem 0;
	}
	.text :global(code) {
		font-family: var(--mono);
		font-size: 0.86em;
		padding: 0.05rem 0.3rem;
		background: var(--wash);
		border-radius: var(--r);
	}
	.end {
		margin-top: 3rem;
		padding-top: 1rem;
		border-top: 1px solid var(--rule);
		font-size: 0.9rem;
	}
	@media (min-width: 60rem) {
		.guide {
			grid-template-columns: 15rem minmax(0, 1fr);
		}
		.contents {
			position: sticky;
			top: 1.5rem;
			align-self: start;
			max-height: calc(100vh - 3rem);
			overflow-y: auto;
		}
		.contents ol {
			columns: auto;
		}
	}
</style>
