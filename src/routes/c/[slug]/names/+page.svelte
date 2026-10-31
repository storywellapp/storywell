<script lang="ts">
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const matchLabel = { exact: 'Same spelling', spelling: 'Similar spelling', sound: 'Sounds alike' } as const;
</script>

<svelte:head><title>Names · {data.collection.title}</title></svelte:head>

<div class="page">
	<header>
		<p class="label"><a href="/c/{data.collection.slug}">{data.collection.title}</a></p>
		<h1>Names</h1>
		<p class="lede">People named in these records. Spellings changed from record to record, so the search also looks for names that sound alike.</p>
		<form class="find">
			<label class="visually-hidden" for="name">Search for a name</label>
			<input id="name" name="q" type="search" value={data.query} placeholder="Search for a name" />
			<button class="btn quiet">Search</button>
		</form>
		<p class="muted small">A matching name is a lead. It does not prove a family connection.</p>
	</header>

	{#if data.query}
		<section class="ledger">
			<div class="margin label">Matches for “{data.query}”</div>
			<div class="body">
				{#if data.matches.length === 0}
					<p class="muted">No names match. Try a shorter spelling.</p>
				{:else}
					<ul class="rows">
						{#each data.matches as person (person.id)}
							<li>
								<a class="name" href="/n/{person.id}">{person.name}</a>
								<span class="tag">{matchLabel[person.match]}</span>
								{#if person.matched !== person.name}<span class="muted small">recorded as {person.matched}</span>{/if}
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		</section>
	{/if}

	<section class="ledger">
		<div class="margin label">Everyone</div>
		<div class="body">
			{#if data.people.length === 0}
				<p class="muted">No names have been published yet.</p>
			{:else}
				<ul class="columns plain">
					{#each data.people as person (person.id)}
						<li>
							<a href="/n/{person.id}">{person.name}</a>
							{#if person.mentions}<span class="label">{person.mentions}</span>{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	</section>
</div>

<style>
	header {
		padding-block: 3rem 2.5rem;
	}
	.lede {
		margin-top: 1rem;
	}
	.find {
		display: flex;
		gap: 0.5rem;
		max-width: 30rem;
		margin-top: 1.5rem;
	}
	.name {
		font-family: var(--serif);
		font-size: 1.28rem;
		text-decoration: none;
	}
	.small {
		font-size: 0.93rem;
		margin-top: 0.5rem;
	}
	.columns {
		columns: 16rem 3;
		column-gap: 2rem;
		font-family: var(--serif);
		font-size: 1.1rem;
	}
	.columns li {
		break-inside: avoid;
		padding-block: 0.12rem;
	}
	.columns a {
		text-decoration: none;
	}
	.columns a:hover {
		text-decoration: underline;
		text-decoration-color: var(--accent-text);
	}
</style>
