<script lang="ts">
	import type { LayoutProps } from './$types';
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { confirmFirst } from '#lib/client/confirm.ts';
	import { formatMoment } from '#lib/shared/dates.ts';
	import { page } from '$app/state';

	let { data, children }: LayoutProps = $props();

	const work = $derived(
		[
			['/desk', 'Queue', data.isSteward],
			['/desk/add', 'Add', data.canAdd],
			['/desk/items', 'Items', data.canAdd],
			['/desk/scans', 'Scans', data.isSteward],
			['/desk/exhibits', 'Exhibits', data.isSteward && data.features.exhibits],
			['/desk/stories', 'Stories', data.isSteward && data.features.stories],
			['/desk/places', 'Places', data.isSteward && data.features.places],
			['/desk/interviews', 'Interviews', data.isSteward && data.features.interviews],
			['/desk/names', 'Names', data.isSteward && data.features.names],
			['/desk/findings', 'Findings', data.isSteward && data.features.findings],
			['/desk/deposits', 'Deposits', data.isSteward]
		].filter(([, , show]) => show) as [string, string, boolean][]
	);
	const care = $derived(
		[
			['/desk/people', 'People', data.isSteward || data.isOwner],
			['/desk/safekeeping', 'Safekeeping', data.isSteward],
			['/desk/history', 'History', data.isSteward],
			['/desk/settings', 'Settings', data.isSteward || data.isOwner],
			['/desk/guide', 'Guide', true]
		].filter(([, , show]) => show) as [string, string, boolean][]
	);

	let problem = $state('');
	/** Pages an owner can use without looking inside any collection. */
	const OWNER_PAGES = ['/desk/people', '/desk/settings', '/desk/guide', '/desk/bring-in', '/desk/safekeeping/accounts'];

	const current = (href: string) =>
		href === '/desk' ? page.url.pathname === '/desk' : page.url.pathname.startsWith(href);

	function switchTo(event: Event) {
		goto(`${page.url.pathname}?c=${(event.currentTarget as HTMLSelectElement).value}`, { invalidateAll: true });
	}
</script>

<div class="desk">
	<div class="page deskbar">
		{#if data.mine.length > 1}
			<select aria-label="Collection" value={data.active?.id} onchange={switchTo}>
				{#each data.mine as collection (collection.id)}
					<option value={collection.id}>{collection.title}</option>
				{/each}
			</select>
		{:else if data.active}
			<a class="current" href="/c/{data.active.slug}">{data.active.title}</a>
		{/if}
		<nav aria-label="Desk">
			{#each work as [href, label] (href)}
				<a {href} aria-current={current(href) ? 'page' : undefined}>{label}</a>
			{/each}
			<span class="split" aria-hidden="true"></span>
			{#each care as [href, label] (href)}
				<a {href} aria-current={current(href) ? 'page' : undefined}>{label}</a>
			{/each}
		</nav>
	</div>
	<div class="page work">
		{#each data.waiting as use (use.id)}
			<div class="notice waiting" role="alert">
				<p>
					<strong>{use.name} has used the safe key of {use.title}.</strong> On {formatMoment(use.opens_at)} they become a steward{use.whole ? ' and the owner of this archive' : ''}. If you do not know who this is, say no.
				</p>
				<div class="row">
					<form method="POST" action="/desk/safekeeping/key?/stop" use:enhance={() => async () => invalidateAll()}>
						<input type="hidden" name="use" value={use.id} />
						<button class="btn">Say no, and end this key</button>
					</form>
					{#if data.viewer.steward.includes(use.collection_id) && (!use.whole || data.isOwner)}
						<form
							method="POST"
							action="/desk/safekeeping/key?/letIn"
							use:enhance={async (input) => {
								await confirmFirst((message) => (problem = message))(input);
								return async () => invalidateAll();
							}}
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
	.deskbar {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.25rem 1.75rem;
		padding-block: 0.75rem 0;
		border-bottom: 1px solid var(--rule);
		max-width: none;
		/* The rule runs the full width, and the words line up with the page below. */
		padding-inline: max(var(--gutter), calc((100% - var(--page)) / 2 + var(--gutter)));
	}
	.current {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.1rem;
		text-decoration: none;
	}
	select {
		width: auto;
		max-width: 16rem;
		min-height: 2.2rem;
		padding-block: 0.1rem;
		font-family: var(--serif);
		font-size: 1.05rem;
		border-color: var(--rule);
	}
	nav {
		display: flex;
		gap: 1.1rem;
		overflow-x: auto;
		scrollbar-width: none;
		max-width: 100%;
	}
	nav a {
		padding: 0.5rem 0 0.6rem;
		font-size: 0.96rem;
		color: var(--ink-2);
		text-decoration: none;
		border-bottom: 2px solid transparent;
		white-space: nowrap;
	}
	.split {
		flex: none;
		width: 1px;
		margin: 0.55rem 0.15rem 0.7rem;
		background: var(--rule-2);
	}
	nav a:hover {
		color: var(--ink);
	}
	nav a[aria-current] {
		color: var(--ink);
		border-bottom-color: var(--accent-text);
	}
	.work {
		padding-block: 2rem;
	}
	.work :global(h1) {
		font-size: clamp(2rem, 4vw, 2.75rem);
		margin-bottom: 0.5rem;
	}
</style>
