<script lang="ts">
	import type { WayIn } from '#lib/server/front.ts';
	import Icon, { type IconName } from '../Icon.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	/** Exhibits, tours and stories in one row, above the items of a collection. */
	let { ways }: { ways: WayIn[] } = $props();
	const SIGN: Record<WayIn['kind'], IconName> = { Exhibit: 'wall', 'Walking tour': 'walk', Story: 'book' };
</script>

<ul class="plain ways">
	{#each ways as way, index (way.href)}
		<li class="come">
			<a href={way.href}>
				<span class="art" style="--tone: var(--c{(index % 3) + 2}); --on: var(--on-c{(index % 3) + 2})">
					{#if way.picture}<img src="/file/{way.picture}/cover?size=web" alt="" loading="lazy" decoding="async" />{:else}<Icon name={SIGN[way.kind]} size={34} />{/if}
				</span>
				<span class="words">
					<span class="label">{t(way.kind)}</span>
					<strong lang={t.own(way.title)}>{way.title}</strong>
					{#if way.line}<span lang={t.own(way.line)} class="line">{way.line}</span>{/if}
				</span>
			</a>
		</li>
	{/each}
</ul>

<style>
	.ways {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr));
		gap: 0.9rem;
	}
	a {
		display: grid;
		grid-template-columns: 8.5rem minmax(0, 1fr);
		height: 100%;
		min-height: 8.5rem;
		overflow: hidden;
		background: var(--wash);
		border-radius: var(--r-2);
		text-decoration: none;
		transition: transform 0.25s var(--ease);
	}
	a:hover {
		transform: translateY(-2px);
	}
	.art {
		position: relative;
		display: grid;
		place-items: center;
		overflow: hidden;
		color: var(--on);
		background: var(--tone);
	}
	img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		object-position: 50% 25%;
		transition: transform 0.9s var(--ease);
	}
	a:hover img {
		transform: scale(1.05);
	}
	.words {
		display: grid;
		align-content: center;
		gap: 0.2rem;
		padding: 0.9rem 1.1rem;
	}
	strong {
		font-size: 1.15rem;
		font-weight: 600;
		line-height: 1.25;
	}
	.line {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		font-size: 0.95rem;
		line-height: 1.4;
		color: var(--ink-2);
	}
	@media (max-width: 40rem) {
		a {
			grid-template-columns: 6.5rem minmax(0, 1fr);
			min-height: 6.5rem;
		}
	}
</style>
