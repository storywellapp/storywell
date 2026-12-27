<script lang="ts">
	import { PROGRAM_GROUPS, programFor } from '#lib/shared/bring/programs.ts';
</script>

<h2>What do you have now?</h2>
<p>Choose the closest one. You will see how to get your list and your pictures out of it, one step at a time.</p>
{#each PROGRAM_GROUPS as group (group.label)}
	<h3>{group.label}</h3>
	<ul class="plain choices">
		{#each group.keys as key (key)}
			{const program = $derived(programFor(key)!)}
			<li><a href="/desk/import?from={key}"><strong>{program.label}</strong>{#if program.hint}<span class="muted">{program.hint}</span>{/if}</a></li>
		{/each}
	</ul>
{/each}

<style>
	h3 {
		margin: 1.75rem 0 0.6rem;
		font-size: 1rem;
	}
	.choices {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr));
		gap: 0.6rem;
		margin: 0;
	}
	a {
		display: grid;
		align-content: center;
		gap: 0.15rem;
		height: 100%;
		min-height: 4.25rem;
		padding: 0.7rem 1rem;
		background: var(--raised);
		border: 1px solid var(--rule);
		border-radius: var(--r-2);
		text-decoration: none;
		transition:
			transform 0.25s var(--ease),
			box-shadow 0.25s;
	}
	a:hover {
		border-color: var(--ink);
		transform: translateY(-2px);
		box-shadow: var(--lift);
	}
	strong {
		font-weight: 600;
	}
	.muted {
		font-size: 0.9rem;
	}
</style>
