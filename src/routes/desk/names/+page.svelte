<script lang="ts">
	import HelpLink from '#lib/components/HelpLink.svelte';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	const STATUS: Record<string, string> = { draft: 'draft', review: 'waiting for review', published: 'published' };
	const initials = (name: string) => {
		const words = name.split(/\s+/).filter((word) => /^\p{L}/u.test(word));
		return [words[0], words.length > 1 ? words.at(-1) : ''].map((word) => word?.[0] ?? '').join('').toUpperCase();
	};
</script>

<svelte:head><title>Names · Desk</title></svelte:head>

<div class="page-head"><h1>Names</h1><HelpLink topic="names" /></div>
<p class="lede">People named in the records. Names stay private until you publish them, and living people are never shown publicly.</p>

<form method="POST" class="row new">
	<input type="hidden" name="collection" value={data.active?.id} />
	<input name="name" type="text" required placeholder="Name as you would write it" aria-label="Name" />
	<button class="btn">Add name</button>
</form>
{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}

<ul class="plain names">
	{#each data.people as person (person.id)}
		<li>
			<a href="/desk/names/{person.id}">
				<span class="disc" aria-hidden="true">{initials(person.name)}</span>
				<span><strong>{person.name}</strong><span class="label">{person.mentions} {person.mentions === 1 ? 'record' : 'records'} · {STATUS[person.status] ?? person.status}{#if person.living}&#32;· living{/if}</span></span>
			</a>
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
	.names {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr));
		gap: 0.75rem;
	}
	.names a {
		display: flex;
		align-items: center;
		gap: 0.9rem;
		height: 100%;
		padding: 0.85rem 1rem;
		color: inherit;
		background: var(--raised);
		border: 1px solid var(--rule);
		border-radius: var(--r-2);
		text-decoration: none;
		transition:
			transform 0.25s var(--ease),
			box-shadow 0.25s var(--ease);
	}
	.names a:hover {
		transform: translateY(-2px);
		box-shadow: var(--lift);
	}
	.names a > span:last-child {
		display: grid;
		gap: 0.1rem;
	}
	.names strong {
		font-size: 1.08rem;
	}
	.names .label {
		margin: 0;
	}
	.disc {
		display: grid;
		flex: none;
		place-items: center;
		width: 2.9rem;
		height: 2.9rem;
		font-weight: 600;
		background: var(--tile-1);
		border-radius: 50%;
	}
	li:nth-child(4n + 2) .disc {
		background: var(--tile-2);
	}
	li:nth-child(4n + 3) .disc {
		background: var(--tile-3);
	}
	li:nth-child(4n) .disc {
		background: var(--tile-4);
	}
</style>
