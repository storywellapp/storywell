<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { formatDay } from '#lib/shared/dates.ts';

	let { data, form }: PageProps = $props();
	const STATUS: Record<string, string> = { draft: 'Draft', review: 'Waiting for review', published: 'Published' };
	const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
</script>

<svelte:head><title>Exhibits · Desk</title></svelte:head>

<div class="page-head"><h1>Exhibits</h1><HelpLink topic="making-an-exhibit" /></div>
<p class="lede">Rooms of pictures, recordings, papers and places, arranged for people to walk through.</p>

<form method="POST" action="?/create" use:enhance class="new">
	<input type="hidden" name="collection" value={page.data.active?.id} />
	<div class="field grow">
		<label for="title">What will it be called?</label>
		<input id="title" name="title" type="text" placeholder="Fed by the second kitchen" required />
		<span class="hint">You can change this later. Nobody outside the Desk sees an exhibit until it is published.</span>
	</div>
	<button class="btn">Start an exhibit</button>
</form>
{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}

{#if data.exhibits.length}
	<ul class="rows">
		{#each data.exhibits as exhibit (exhibit.id)}
			<li>
				<a href="/desk/exhibits/{exhibit.id}">
					<span class="thumb">{#if exhibit.thumb}<img src="/file/{exhibit.thumb}/thumb" alt="" loading="lazy" />{/if}</span>
					<span class="words">
						<span class="title">{exhibit.title}</span>
						{#if exhibit.subtitle}<span class="muted">{exhibit.subtitle}</span>{/if}
						<span class="label">
							{STATUS[exhibit.status]}{exhibit.status === 'published' && exhibit.access !== 'public' ? ', not open to everyone' : ''} ·
							{count(exhibit.rooms, 'room', 'rooms')} · {count(exhibit.things, 'thing on show', 'things on show')} · changed {formatDay(exhibit.updated_at)}
						</span>
					</span>
				</a>
			</li>
		{/each}
	</ul>
{:else}
	<p class="muted empty">There are no exhibits yet. A good first one is small: one room, five or six pictures, and a sentence beside each.</p>
{/if}

<style>
	.new {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		align-items: center;
		max-width: 44rem;
		margin: 1.5rem 0 2rem;
	}
	.grow {
		flex: 1 1 18rem;
		margin: 0;
	}
	.rows > li {
		padding: 0;
	}
	.rows a {
		display: grid;
		grid-template-columns: 5.5rem minmax(0, 1fr);
		gap: 1.1rem;
		align-items: center;
		padding: 0.85rem 0;
		color: inherit;
		text-decoration: none;
	}
	.thumb {
		display: grid;
		place-items: center;
		aspect-ratio: 4 / 3;
		overflow: hidden;
		background: var(--wash);
	}
	.thumb img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		object-position: 50% 20%;
	}
	.words {
		display: grid;
		gap: 0.15rem;
	}
	.title {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.35rem;
		line-height: 1.2;
	}
	a:hover .title {
		text-decoration: underline;
		text-decoration-thickness: 1px;
		text-underline-offset: 0.16em;
	}
	.empty {
		max-width: 36rem;
	}
</style>
