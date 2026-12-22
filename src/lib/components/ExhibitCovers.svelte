<script lang="ts">
	import type { ExhibitItem } from '#lib/exhibit/types.ts';

	/** Exhibits shown by their covers. One with no picture shows its title in the picture's place. */
	let {
		exhibits,
		collection,
		heading = 'h2'
	}: {
		exhibits: { slug: string; title: string; subtitle: string; summary: string; status: string; cover: ExhibitItem | null }[];
		collection: string;
		heading?: 'h2' | 'h3';
	} = $props();
	const STANDING: Record<string, string> = { draft: 'Draft, not public', review: 'Waiting for review, not public' };
</script>

<ul class="plain covers" class:one={exhibits.length === 1}>
	{#each exhibits as exhibit (exhibit.slug)}
		<li>
			<a href="/c/{collection}/exhibits/{exhibit.slug}">
				<span class="art" class:bare={!exhibit.cover?.image || exhibit.cover.content_note}>
					{#if exhibit.cover?.image && !exhibit.cover.content_note}
						<img
							src="/file/{exhibit.cover.image.id}/cover?size=web"
							alt=""
							width={exhibit.cover.image.width}
							height={exhibit.cover.image.height}
							loading="lazy"
							decoding="async"
						/>
					{/if}
				</span>
				<svelte:element this={heading} class="title">{exhibit.title}</svelte:element>
				{#if exhibit.subtitle}<span class="subtitle">{exhibit.subtitle}</span>{/if}
				{#if exhibit.summary}<span class="muted">{exhibit.summary}</span>{/if}
				{#if STANDING[exhibit.status]}<span class="label">{STANDING[exhibit.status]}</span>{/if}
			</a>
		</li>
	{/each}
</ul>

<style>
	.covers {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
		gap: 3rem 2.5rem;
		padding-bottom: 3rem;
	}
	a {
		display: grid;
		align-content: start;
		gap: 0.3rem;
		color: inherit;
		text-decoration: none;
	}
	.art {
		display: block;
		aspect-ratio: 3 / 2;
		margin-bottom: 0.75rem;
		overflow: hidden;
		background: var(--wash);
	}
	/* With no picture, a single rule holds the place where one would hang. */
	.art.bare {
		aspect-ratio: auto;
		height: 0;
		border-top: 2px solid var(--accent-text);
		background: none;
	}
	.art img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		object-position: 50% 25%;
	}
	.one .art:not(.bare) {
		aspect-ratio: 2 / 1;
	}
	.one {
		grid-template-columns: minmax(0, 52rem);
	}
	.title {
		font-size: clamp(1.6rem, 2.6vw, 2.1rem);
		line-height: 1.12;
	}
	.subtitle {
		font-family: var(--serif);
		font-size: 1.15rem;
		line-height: 1.3;
		color: var(--ink-2);
	}
	a:hover .title {
		text-decoration: underline;
		text-decoration-thickness: 1px;
		text-underline-offset: 0.16em;
	}
</style>
