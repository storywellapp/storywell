<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import { page } from '$app/state';
	import Shelf from '#lib/components/Shelf.svelte';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { formatDay } from '#lib/shared/dates.ts';

	let { data, form }: PageProps = $props();
	const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
</script>

<svelte:head><title>Exhibits · Desk</title></svelte:head>

<div class="page-head"><h1>Exhibits</h1><HelpLink topic="making-an-exhibit" /></div>
<p class="lede">Rooms of pictures, recordings, papers and places, arranged for people to walk through.</p>

{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}

<Shelf
	icon="cube"
	empty="A good first one is small: one room, five or six pictures, and a sentence beside each."
	items={data.exhibits.map((exhibit) => ({
		id: exhibit.id,
		href: `/desk/exhibits/${exhibit.id}`,
		title: exhibit.title,
		line: exhibit.subtitle,
		thumb: exhibit.thumb,
		status: exhibit.status,
		facts: [
			...(exhibit.status === 'published' && exhibit.access !== 'public' ? ['Not open to everyone'] : []),
			count(exhibit.rooms, 'room', 'rooms'),
			count(exhibit.things, 'thing on show', 'things on show'),
			`Changed ${formatDay(exhibit.updated_at)}`
		]
	}))}
>
	{#snippet start()}
		<form method="POST" action="?/create" {@attach enhance()}>
			<input type="hidden" name="collection" value={page.data.active?.id} />
			<div class="field">
				<label for="title">What will it be called?</label>
				<input id="title" name="title" type="text" placeholder="Fed by the second kitchen" required />
			</div>
			<button class="btn">Start an exhibit</button>
			<p class="muted">Nobody outside the Desk sees it until it is published.</p>
		</form>
	{/snippet}
</Shelf>
