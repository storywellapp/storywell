<script lang="ts">
	import HelpLink from '#lib/components/HelpLink.svelte';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Names · Desk</title></svelte:head>

<div class="page-head"><h1>Names</h1><HelpLink topic="names" /></div>
<p class="lede">People named in the records. Names stay private until you publish them, and living people are never shown publicly.</p>

<form method="POST" class="row new">
	<input type="hidden" name="collection" value={data.active?.id} />
	<input name="name" type="text" required placeholder="Name as you would write it" aria-label="Name" />
	<button class="btn quiet">Add name</button>
</form>
{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}

<ul class="rows">
	{#each data.people as person (person.id)}
		<li class="spread">
			<a href="/desk/names/{person.id}">{person.name}</a>
			<span class="label">
				{person.mentions} {person.mentions === 1 ? 'record' : 'records'} · {person.status}{#if person.living}&#32;· living{/if}
			</span>
		</li>
	{:else}
		<li class="muted">No names yet.</li>
	{/each}
</ul>

<style>
	.lede {
		margin-bottom: 1.5rem;
	}
	.new {
		max-width: 36rem;
		margin-bottom: 1.5rem;
	}
	.new input[type='text'] {
		flex: 1 1 14rem;
		width: auto;
	}
	.rows a {
		font-family: var(--serif);
		font-size: 1.15rem;
		text-decoration: none;
	}
</style>
