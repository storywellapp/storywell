<script lang="ts">
	import type { PageProps } from './$types';
	import HelpLink from '#lib/components/HelpLink.svelte';

	let { data }: PageProps = $props();
	const name = $derived(data.languages.find((one) => one.code === data.lang)?.name ?? '');
	type One = (typeof data.list)[number];
	const GROUPS: [string, string][] = [
		['collection', 'The collection'],
		['tour', 'Tours'],
		['exhibit', 'Exhibits'],
		['story', 'Stories'],
		['place', 'Places'],
		['item', 'Items']
	];
	const standing = (one: One) =>
		one.translation === null ? 'Not begun' : one.unread ? `${one.unread} ${one.unread === 1 ? 'part' : 'parts'} to read` : one.translation === 'published' ? 'Published' : one.translation === 'review' ? 'Waiting for a second steward' : 'Draft';
	const STATUS: Record<string, string> = { draft: 'not public yet', review: 'not public yet' };
	let looking = $state('');
	let left = $state(false);
	const shown = $derived(data.list.filter((one) => (!left || one.translation !== 'published') && `${one.title} ${one.line}`.toLowerCase().includes(looking.trim().toLowerCase())));
	const MOST = 100;
	let all = $state(false);
</script>

<svelte:head><title>Other languages · Desk</title></svelte:head>

<div class="page-head"><h1>Other languages</h1><HelpLink topic="languages" /></div>
<p class="lede">The menus and buttons of this archive can be in another language by themselves. What you wrote in {data.own}, such as titles, descriptions and tours, can be translated here.</p>

{#if !data.lang}
	<section class="ledger first">
		<div class="margin label">First</div>
		<div class="body">
			{#if data.isOwner}
				<p>Choose which languages visitors are offered. Then you can translate into them.</p>
				<p><a class="btn" href="/desk/settings/languages">Choose languages</a></p>
			{:else}
				<p>The owner of this archive has to choose which languages visitors are offered. It is in Settings, under Languages.</p>
			{/if}
		</div>
	</section>
{:else}
	<div class="tools">
		<nav class="chips" aria-label="Language">
			{#each data.languages as one (one.code)}<a href="?in={one.code}" aria-current={one.code === data.lang ? 'true' : undefined}>{one.name}</a>{/each}
		</nav>
		<label class="find"><span class="visually-hidden">Find by title or number</span><input type="search" bind:value={looking} placeholder="Find by title or number" /></label>
		<label class="check"><input type="checkbox" bind:checked={left} /> <span>Only what is not published in {name}</span></label>
	</div>

	{#each GROUPS as [kind, label] (kind)}
		{const mine = $derived(shown.filter((one) => one.kind === kind))}
		{#if mine.length}
			<section class="ledger">
				<div class="margin"><h2 class="label">{label}</h2></div>
				<div class="body">
					<ul class="rows">
						{#each all ? mine : mine.slice(0, MOST) as one (one.id)}
							<li>
								<a href="/desk/translations/{kind}/{one.id}?in={data.lang}">{one.title}</a>
								<span class="muted">{kind === 'item' || kind === 'collection' ? one.line : ''}{STATUS[one.status] ? `${kind === 'item' ? ', ' : ''}${STATUS[one.status]}` : ''}</span>
								<span class={['stand', { done: one.translation === 'published' && !one.unread, none: !one.translation }]}>{standing(one)}</span>
							</li>
						{/each}
					</ul>
					{#if !all && mine.length > MOST}<button type="button" class="btn quiet" onclick={() => (all = true)}>Show all {mine.length}</button>{/if}
				</div>
			</section>
		{/if}
	{:else}{/each}
	{#if !shown.length}<p class="muted">Nothing here fits that.</p>{/if}
{/if}

<style>
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem 1.5rem;
		margin-block: 1.5rem 0.5rem;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.chips a {
		display: inline-flex;
		align-items: center;
		min-height: 2.6rem;
		padding: 0.3rem 1rem;
		border: 1px solid var(--rule);
		border-radius: var(--pill, 99rem);
		color: var(--ink-2);
		font-weight: 500;
		text-decoration: none;
	}
	.chips a:hover {
		color: var(--ink);
		background: var(--wash);
	}
	.chips a[aria-current] {
		color: var(--ground);
		background: var(--ink);
		border-color: var(--ink);
	}
	.find input {
		min-width: 15rem;
	}
	.rows li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0 1rem;
		align-items: baseline;
	}
	.rows .muted {
		grid-row: 2;
		font-size: 0.875rem;
	}
	.rows .muted:empty {
		display: none;
	}
	.stand {
		grid-column: 2;
		grid-row: 1;
		font-size: 0.875rem;
		font-weight: 600;
	}
	.stand.none {
		color: var(--ink-2);
		font-weight: 400;
	}
	.stand.done {
		color: var(--good, var(--ink-2));
	}
</style>
