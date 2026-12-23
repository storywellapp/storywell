<script lang="ts">
	import type { ListedItem } from '#lib/server/items.ts';
	import { decade, decadeWords } from '#lib/shared/dates.ts';
	import { kindLabel } from '#lib/shared/vocab.ts';
	import ItemThumb from './ItemThumb.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { items }: { items: ListedItem[] } = $props();

	const groups = $derived.by(() => {
		const map = new Map<string, ListedItem[]>();
		for (const item of items) {
			const key = decade(item.date_sort)?.replace(/s$/, '') ?? '';
			map.set(key, [...(map.get(key) ?? []), item]);
		}
		return [...map.entries()];
	});
</script>

{#each groups as [label, group] (label)}
	<section class="decade">
		<h2>{label ? decadeWords(label, t) : t('Undated')}</h2>
		<ol class="plain">
			{#each group as item (item.id)}
				<li class="come">
					<a href="/i/{item.accession}" data-item={item.accession}>
						<span class="small"><ItemThumb thumb={item.thumb} title={item.title} kind={item.kind} noted={Boolean(item.noted)} shape={1} /></span>
						<span class="words">
							<span class="when">{item.date_text || t('Undated')}</span>
							<span lang={t.own(item.title)} class="title">{item.title}</span>
							<span class="label">{t(kindLabel(item.kind))}</span>
						</span>
					</a>
				</li>
			{/each}
		</ol>
	</section>
{/each}

<style>
	.decade {
		display: grid;
		grid-template-columns: minmax(9rem, 17rem) minmax(0, 1fr);
		gap: 1rem 2rem;
	}
	h2 {
		position: sticky;
		top: calc(var(--head) + 1rem);
		align-self: start;
		font-size: calc(clamp(2.4rem, 5.4vw, 4.6rem) * var(--title-size));
		line-height: 1;
	}
	ol {
		position: relative;
		padding: 0 0 3.5rem 2rem;
		border-left: 3px solid var(--rule);
	}
	li {
		position: relative;
		margin-bottom: 0.75rem;
	}
	/* The dot on the line for each item. */
	li::before {
		content: '';
		position: absolute;
		left: calc(-2rem - 9px);
		top: 2.6rem;
		width: 15px;
		height: 15px;
		background: var(--accent);
		border: 3px solid var(--ground);
		border-radius: 50%;
	}
	a {
		display: grid;
		grid-template-columns: 6.5rem minmax(0, 1fr);
		gap: 1.1rem;
		align-items: center;
		padding: 0.5rem;
		border-radius: var(--r-2);
		text-decoration: none;
		transition: background 0.16s;
	}
	a:hover {
		background: var(--wash);
	}
	.small :global(.kind) {
		display: none;
	}
	.words {
		display: grid;
		gap: 0.1rem;
	}
	.when {
		font-weight: 700;
		color: var(--accent-text);
	}
	.title {
		font-size: 1.15rem;
		font-weight: 600;
		line-height: 1.28;
	}
	@media (max-width: 44rem) {
		.decade {
			grid-template-columns: minmax(0, 1fr);
		}
		h2 {
			top: var(--head);
			z-index: 2;
			padding-block: 0.5rem;
			background: var(--ground);
		}
		ol {
			margin-left: 6px;
			padding-left: 1.4rem;
		}
		li::before {
			left: calc(-1.4rem - 9px);
		}
		a {
			grid-template-columns: 4.75rem minmax(0, 1fr);
			gap: 0.9rem;
		}
		li::before {
			top: 1.9rem;
		}
	}
</style>
