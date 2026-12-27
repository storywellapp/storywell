<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import { page } from '$app/state';
	import Shelf from '#lib/components/Shelf.svelte';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { formatDay } from '#lib/shared/dates.ts';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Stories · Desk</title></svelte:head>

<div class="page-head"><h1>Stories</h1><HelpLink topic="telling-a-story" /></div>
<p class="lede">Pages that lead readers through the collection, with items, quotes and places in the telling.</p>

{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}

<Shelf
	icon="book"
	empty="A good first one is short: three or four items, and what they show together."
	items={data.stories.map((story) => ({
		id: story.id,
		href: `/desk/stories/${story.id}`,
		title: story.title,
		line: story.summary,
		thumb: story.thumb,
		status: story.status,
		facts: [`${story.blocks} ${story.blocks === 1 ? 'part' : 'parts'}`, `Changed ${formatDay(story.updated_at)}`]
	}))}
>
	{#snippet start()}
		<form method="POST" action="?/create" {@attach enhance()}>
			<input type="hidden" name="collection" value={page.data.active?.id} />
			<div class="field"><label for="title">What is it called?</label><input id="title" name="title" type="text" placeholder="The second kitchen" required /></div>
			<button class="btn">Start a story</button>
		</form>
	{/snippet}
</Shelf>
