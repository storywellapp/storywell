<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { formatDay } from '#lib/shared/dates.ts';

	let { data, form }: PageProps = $props();
	const STATUS: Record<string, string> = { draft: 'Draft', review: 'Waiting for review', published: 'Published' };
</script>

<svelte:head><title>Stories · Desk</title></svelte:head>

<div class="page-head"><h1>Stories</h1><HelpLink topic="telling-a-story" /></div>
<p class="lede">Pages that lead readers through the collection, with items, quotes and places in the telling.</p>

<form method="POST" action="?/create" use:enhance class="new">
	<input type="hidden" name="collection" value={page.data.active?.id} />
	<div class="field grow"><label for="title" class="visually-hidden">Title</label><input id="title" name="title" type="text" placeholder="The second kitchen" required /></div>
	<button class="btn">Start a story</button>
</form>
{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}

{#if data.stories.length}
	<ul class="rows">
		{#each data.stories as story (story.id)}
			<li>
				<a class="title" href="/desk/stories/{story.id}">{story.title}</a>
				{#if story.summary}<p class="muted">{story.summary}</p>{/if}
				<p class="label">{STATUS[story.status]} · {story.blocks} {story.blocks === 1 ? 'block' : 'blocks'} · changed {formatDay(story.updated_at)}</p>
			</li>
		{/each}
	</ul>
{:else}
	<p class="muted empty">No stories yet. A good first one is short: three or four items, and what they show together.</p>
{/if}

<style>
	.new {
		display: flex;
		gap: 0.75rem;
		align-items: flex-end;
		max-width: 40rem;
		margin: 1.5rem 0 2rem;
	}
	.grow {
		flex: 1;
		margin: 0;
	}
	.title {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.3rem;
		text-decoration: none;
	}
	.rows p {
		margin: 0.15rem 0;
	}
	.empty {
		max-width: 36rem;
	}
</style>
