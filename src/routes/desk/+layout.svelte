<script lang="ts">
	import type { LayoutProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import { goto, invalidateAll } from '$app/navigation';
	import { confirmFirst } from '#lib/client/confirm.ts';
	import { formatMoment } from '#lib/shared/dates.ts';
	import { page } from '$app/state';
	import Icon, { type IconName } from '#lib/components/Icon.svelte';

	let { data, children }: LayoutProps = $props();

	type Row = [href: string, label: string, icon: IconName, shown: boolean];
	const work = $derived(
		(
			[
				['/desk', 'Queue', 'inbox', data.isSteward],
				['/desk/add', 'Add', 'plus', data.canAdd],
				['/desk/items', 'Items', 'wall', data.canAdd],
				['/desk/import', 'Bring in', 'bring', data.isSteward],
				['/desk/scans', 'Scans', 'scan', data.isSteward],
				['/desk/gatherings', 'Gatherings', 'people', data.isSteward && data.features.gatherings],
				['/desk/exhibits', 'Exhibits', 'cube', data.isSteward && data.features.exhibits],
				['/desk/stories', 'Stories', 'book', data.isSteward && data.features.stories],
				['/desk/places', 'Places', 'pin', data.isSteward && data.features.places],
				['/desk/interviews', 'Interviews', 'voice', data.isSteward && data.features.interviews],
				['/desk/names', 'Names', 'person', data.isSteward && data.features.names],
				['/desk/findings', 'Findings', 'scales', data.isSteward && data.features.findings],
				['/desk/translations', 'Other languages', 'globe', data.canAdd && data.site.languages.offered.length > 1],
				['/desk/deposits', 'Deposits', 'hand', data.isSteward],
				['/desk/rights', 'Rights', 'check', data.isSteward]
			] as Row[]
		).filter((row) => row[3])
	);
	const care = $derived(
		(
			[
				['/desk/look', 'Look', 'palette', data.isOwner],
				['/desk/people', 'People', 'people', data.isSteward || data.isOwner],
				['/desk/safekeeping', 'Safekeeping', 'lock', data.isSteward],
				['/desk/history', 'History', 'time', data.isSteward],
				['/desk/settings', 'Settings', 'gear', data.isSteward || data.isOwner],
				['/desk/guide', 'Guide', 'help', true]
			] as Row[]
		).filter((row) => row[3])
	);

	let problem = $state('');
	/** Pages an owner can use without looking inside any collection. */
	const OWNER_PAGES = ['/desk/people', '/desk/look', '/desk/settings', '/desk/guide', '/desk/bring-in', '/desk/safekeeping/accounts'];

	const current = (href: string) =>
		href === '/desk' ? page.url.pathname === '/desk' : page.url.pathname.startsWith(href);

	let bar = $state<HTMLElement>();
	/** On a phone the pages are in one row that is wider than the screen, so the open one is brought into view. */
	$effect(() => {
		void page.url.pathname;
		const open = bar?.querySelector<HTMLElement>('[aria-current]');
		if (bar && open && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = open.offsetLeft - (bar.clientWidth - open.offsetWidth) / 2;
	});

	function switchTo(event: Event) {
		// A page about one item has no counterpart in another collection, so its list opens there.
		const section = page.url.pathname.split('/')[2];
		const path = !page.params.id ? page.url.pathname : section === 'requests' ? '/desk' : `/desk/${section}`;
		goto(`${path}?c=${(event.currentTarget as HTMLSelectElement).value}`, { invalidateAll: true });
	}
</script>

{#snippet rows(list: Row[])}
	{#each list as [href, label, icon] (href)}
		<li><a {href} aria-current={current(href) ? 'page' : undefined}><Icon name={icon} /> {label}</a></li>
	{/each}
{/snippet}

<div class="page desk">
	<div class="side">
		{#if data.mine.length > 1}
			<select aria-label="Collection" value={data.active?.id} onchange={switchTo}>
				{#each data.mine as collection (collection.id)}
					<option value={collection.id}>{collection.title}</option>
				{/each}
			</select>
		{:else if data.active}
			<a class="current" href="/c/{data.active.slug}">{data.active.title}</a>
		{/if}
		<nav aria-label="Desk" bind:this={bar}>
			<ul class="plain">{@render rows(work)}</ul>
			<ul class="plain">{@render rows(care)}</ul>
		</nav>
	</div>
	<div class="work cards">
		{#each data.waiting as use (use.id)}
			<div class="notice waiting" role="alert">
				<p>
					<strong>{use.name} has used the safe key of {use.title}.</strong> On {formatMoment(use.opens_at)} they become a steward{use.whole ? ' and the owner of this archive' : ''}. If you do not know who this is, say no.
				</p>
				<div class="row">
					<form method="POST" action="/desk/safekeeping/key?/stop" {@attach enhance(() => async () => invalidateAll())}>
						<input type="hidden" name="use" value={use.id} />
						<button class="btn">Say no, and end this key</button>
					</form>
					{#if data.viewer.steward.includes(use.collection_id) && (!use.whole || data.isOwner)}
						<form
							method="POST"
							action="/desk/safekeeping/key?/letIn"
							{@attach enhance(async (input) => {
								await confirmFirst((message) => (problem = message))(input);
								return async () => invalidateAll();
							})}
						>
							<input type="hidden" name="use" value={use.id} />
							<button class="btn quiet">I know them. Let them in now</button>
						</form>
					{/if}
				</div>
				{#if problem}<p>{problem}</p>{/if}
			</div>
		{/each}
		{#if data.active || OWNER_PAGES.some((path) => page.url.pathname.startsWith(path))}
			{@render children()}
		{:else}
			<h1>Your desk</h1>
			<p class="lede">You run this installation, but you are not a steward of any collection, so you cannot see what is in them.</p>
			<p class="row"><a class="btn" href="/desk/settings">Go to settings</a> <a class="btn quiet" href="/desk/safekeeping/accounts">The accounts behind this archive</a></p>
		{/if}
	</div>
</div>

<style>
	.waiting {
		margin-bottom: 1.75rem;
	}
	.desk {
		display: grid;
		grid-template-columns: 13rem minmax(0, 1fr);
		gap: clamp(1.5rem, 3.5vw, 3.5rem);
		align-items: start;
	}
	.side {
		/* The words of the menu stand under the name of the archive. */
		margin-left: -0.75rem;
		position: sticky;
		top: var(--head);
		max-height: calc(100svh - var(--head));
		padding-block: 1.75rem 1.5rem;
		overflow-y: auto;
		scrollbar-width: thin;
	}
	.current {
		display: block;
		margin: 0 0 1rem 0.75rem;
		font-weight: 600;
		line-height: 1.3;
		text-decoration: none;
	}
	.current:hover {
		text-decoration: underline;
	}
	select {
		width: calc(100% - 0.75rem);
		margin-left: 0.75rem;
		min-height: 2.75rem;
		margin-bottom: 1rem;
		font-weight: 600;
	}
	ul + ul {
		margin-top: 0.8rem;
		padding-top: 0.8rem;
		border-top: 1px solid var(--rule);
	}
	nav a {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		min-height: 2.6rem;
		padding: 0.35rem 0.75rem;
		font-weight: 500;
		color: var(--ink-2);
		border-radius: var(--r);
		text-decoration: none;
		white-space: nowrap;
		transition: background-color 0.15s;
	}
	nav a:hover {
		color: var(--ink);
		background: var(--wash);
	}
	nav a[aria-current] {
		color: var(--ground);
		background: var(--ink);
	}
	.work {
		min-width: 0;
		padding-block: 1.75rem 4rem;
	}
	.work :global(h1) {
		margin-bottom: 0.5rem;
		font-size: calc(clamp(2rem, 4vw, 3rem) * var(--title-size));
	}
	@media (max-width: 64rem) {
		.desk {
			grid-template-columns: minmax(0, 1fr);
			gap: 0;
		}
		.side {
			position: static;
			max-height: none;
			margin-inline: calc(var(--gutter) * -1);
			padding: 0.75rem 0 0;
			overflow: visible;
			border-bottom: 1px solid var(--rule);
		}
		.current,
		select {
			width: calc(100% - 2 * var(--gutter));
			margin: 0 var(--gutter) 0.5rem;
		}
		nav {
			display: flex;
			padding: 0 var(--gutter) 0.6rem;
			overflow-x: auto;
			scrollbar-width: none;
		}
		/* Safari squeezes these until they lie over each other, unless it is told not to. */
		nav ul,
		nav li {
			display: flex;
			flex: none;
		}
		nav ul {
			gap: 0.15rem;
		}
		ul + ul {
			margin: 0 0 0 0.5rem;
			padding: 0 0 0 0.5rem;
			border-top: 0;
			border-left: 1px solid var(--rule);
		}
		nav a {
			gap: 0.5rem;
			min-height: 2.75rem;
		}
	}
</style>
