<script lang="ts">
	import type { ExhibitItem } from '#lib/exhibit/types.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	/** Exhibits by their covers, like posters for a show. The first is the largest when there are several. */
	let {
		exhibits,
		collection = '',
		heading = 'h2',
		lead = false
	}: {
		exhibits: { slug: string; title: string; subtitle: string; summary: string; status: string; cover: ExhibitItem | null; collection?: string }[];
		collection?: string;
		heading?: 'h2' | 'h3';
		lead?: boolean;
	} = $props();
	const STANDING: Record<string, string> = { draft: t('Draft, not public'), review: t('Waiting for review, not public') };
</script>

<ul class={['plain covers', { lead: lead && exhibits.length > 1, one: exhibits.length === 1 }]}>
	{#each exhibits as exhibit, index ((exhibit.collection ?? '') + exhibit.slug)}
		{const picture = $derived(exhibit.cover?.image && !exhibit.cover.content_note ? exhibit.cover.image : null)}
		<li class="come">
			<a href="/c/{exhibit.collection ?? collection}/exhibits/{exhibit.slug}" class={{ bare: !picture }} style="--tone: var(--c{(index % 3) + 2}); --on: var(--on-c{(index % 3) + 2})">
				{#if picture}<img src="/file/{picture.id}/cover?size=web" alt="" width={picture.width} height={picture.height} loading="lazy" decoding="async" />{/if}
				<span class="words">
					{#if STANDING[exhibit.status]}<span class="standing">{STANDING[exhibit.status]}</span>{/if}
					<svelte:element this={heading} lang={t.own(exhibit.title)} class="title">{exhibit.title}</svelte:element>
					{#if exhibit.subtitle}<span lang={t.own(exhibit.subtitle)} class="subtitle">{exhibit.subtitle}</span>{:else if exhibit.summary}<span lang={t.own(exhibit.summary)} class="subtitle summary">{exhibit.summary}</span>{/if}
				</span>
			</a>
		</li>
	{/each}
</ul>

<style>
	.covers {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 21rem), 1fr));
		gap: 1.25rem;
	}
	a {
		position: relative;
		display: flex;
		align-items: flex-end;
		height: 100%;
		min-height: clamp(21rem, 34vw, 29rem);
		overflow: hidden;
		color: #fff;
		background: #15161c;
		border-radius: var(--r-3);
		text-decoration: none;
		isolation: isolate;
	}
	.bare {
		color: var(--on);
		background: var(--tone);
	}
	img {
		position: absolute;
		inset: 0;
		z-index: -2;
		width: 100%;
		height: 100%;
		object-fit: cover;
		object-position: 50% 25%;
		transition: transform 0.9s var(--ease);
	}
	a:hover img {
		transform: scale(1.05);
	}
	/* Dark enough under the words for them to be read over any picture. */
	a:not(.bare)::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		background: linear-gradient(to top, rgb(8 9 14 / 88%), rgb(8 9 14 / 60%) 34%, rgb(8 9 14 / 0%) 74%);
	}
	.words {
		display: grid;
		gap: 0.45rem;
		padding: clamp(1.25rem, 2.4vw, 2rem);
	}
	.title {
		font-size: calc(clamp(1.75rem, 2.7vw, 2.4rem) * var(--title-size));
	}
	.subtitle {
		max-width: 42ch;
		font-size: 1.02rem;
		line-height: 1.4;
		opacity: 0.9;
	}
	.summary {
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.standing {
		justify-self: start;
		padding: 0.15rem 0.7rem;
		font-size: 0.85rem;
		font-weight: 600;
		color: #17182b;
		background: #ffd66b;
		border-radius: 99px;
	}
	a:focus-visible {
		border-radius: var(--r-3);
	}
	.one a {
		min-height: clamp(24rem, 46vw, 38rem);
	}
	.one {
		grid-template-columns: minmax(0, 1fr);
	}
	.one .title {
		font-size: calc(clamp(2.1rem, 4.6vw, 4rem) * var(--title-size));
		max-width: 16ch;
	}
	@media (min-width: 62rem) {
		.lead {
			grid-template-columns: repeat(6, minmax(0, 1fr));
		}
		.lead li {
			grid-column: span 2;
		}
		.lead li:nth-child(1):nth-last-child(n) {
			grid-column: span 4;
		}
		.lead li:nth-child(1) .title {
			font-size: calc(clamp(2.1rem, 3.8vw, 3.4rem) * var(--title-size));
			max-width: 16ch;
		}
		.lead li:nth-child(1):nth-last-child(2) ~ li,
		.lead li:nth-child(1):nth-last-child(2) {
			grid-column: span 3;
		}
		.lead li:nth-child(3):nth-last-child(1) {
			grid-column: span 6;
		}
		.lead li:nth-child(4):nth-last-child(1),
		.lead li:nth-child(3):nth-last-child(2) {
			grid-column: span 3;
		}
	}
</style>
