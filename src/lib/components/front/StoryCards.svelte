<script lang="ts">
	let { stories, heading = 'h3' }: { stories: { slug: string; title: string; summary: string; collection: string }[]; heading?: 'h2' | 'h3' } = $props();
</script>

<ul class="plain stories">
	{#each stories as story, index (story.collection + story.slug)}
		<li class="come">
			<a href="/c/{story.collection}/stories/{story.slug}" style="--tone: var(--tile-{(index % 4) + 1})">
				<svelte:element this={heading} class="title">{story.title}</svelte:element>
				{#if story.summary}<span>{story.summary}</span>{/if}
				<span class="read">Read the story</span>
			</a>
		</li>
	{/each}
</ul>

<style>
	.stories {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr));
		gap: 1.25rem;
	}
	a {
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
		height: 100%;
		min-height: 15rem;
		padding: 1.6rem 1.6rem 1.4rem;
		background: var(--tone);
		border-radius: var(--r-3);
		text-decoration: none;
		transition: transform 0.3s var(--ease);
	}
	a:hover {
		transform: translateY(-4px);
	}
	.title {
		font-size: calc(clamp(1.5rem, 2.2vw, 1.95rem) * var(--title-size));
	}
	.read {
		margin-top: auto;
		font-weight: 600;
		text-decoration: underline;
		text-decoration-color: currentColor;
		text-underline-offset: 0.2em;
	}
</style>
