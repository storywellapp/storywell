<script lang="ts">
	import type { FrontStory } from '#lib/server/front.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { stories, heading = 'h3' }: { stories: FrontStory[]; heading?: 'h2' | 'h3' } = $props();
</script>

<ul class={['plain stories', { one: stories.length === 1 }]}>
	{#each stories as story, index (story.collection + story.slug)}
		<li class="come">
			<a class={{ pictured: story.picture }} href="/c/{story.collection}/stories/{story.slug}" style="--tone: var(--tile-{(index % 4) + 1})">
				{#if story.picture}<span class="art"><img src="/file/{story.picture}/cover?size=web" alt="" loading="lazy" decoding="async" /></span>{/if}
				<span class="words">
					{#if story.status !== 'published'}<span class="tag">{story.status === 'review' ? t('Waiting for review') : t('Draft')}</span>{/if}
					<svelte:element this={heading} lang={t.own(story.title)} class="title">{story.title}</svelte:element>
					{#if story.summary}<span lang={t.own(story.summary)}>{story.summary}</span>{/if}
					<span class="read">{t('Read the story')}</span>
				</span>
			</a>
		</li>
	{/each}
</ul>

<style>
	.stories {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 21rem), 1fr));
		gap: 1.25rem;
	}
	a {
		display: grid;
		grid-template-rows: auto 1fr;
		height: 100%;
		min-height: 15rem;
		overflow: hidden;
		background: var(--tone);
		border-radius: var(--r-3);
		text-decoration: none;
		transition: transform 0.3s var(--ease);
	}
	a:hover {
		transform: translateY(-4px);
	}
	.words {
		display: flex;
		grid-row: -2;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.7rem;
		padding: 1.6rem 1.6rem 1.4rem;
	}
	.title {
		font-size: calc(clamp(1.5rem, 2.2vw, 1.95rem) * var(--title-size));
	}
	.art {
		display: block;
		aspect-ratio: 16 / 10;
		overflow: hidden;
	}
	.art img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		object-position: 50% 25%;
		transition: transform 0.8s var(--ease);
	}
	a:hover img {
		transform: scale(1.04);
	}
	.read {
		margin-top: auto;
		padding-top: 0.6rem;
		font-weight: 600;
		text-decoration: underline;
		text-decoration-color: currentColor;
		text-underline-offset: 0.2em;
	}
	@media (min-width: 52rem) {
		.one a {
			min-height: 24rem;
		}
		.one .pictured {
			grid-template: none / minmax(0, 1fr) minmax(0, 1.25fr);
		}
		.one .words {
			grid-row: auto;
			gap: 1rem;
			padding: clamp(1.75rem, 3.5vw, 3.25rem);
			font-size: 1.15rem;
		}
		.one .title {
			font-size: calc(clamp(2.2rem, 4.6vw, 4rem) * var(--title-size));
			line-height: var(--title-lead);
		}
		.one .art {
			order: 1;
			aspect-ratio: auto;
			min-height: 26rem;
		}
		.one .art img {
			position: absolute;
		}
		.one .art {
			position: relative;
		}
	}
</style>
