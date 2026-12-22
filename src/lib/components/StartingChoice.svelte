<script lang="ts">
	import { STARTING_KEYS, STARTING_POINTS, startingPoint } from '#lib/shared/starting-points.ts';

	/**
	 * One plain question, asked at setup and when a collection is made. For people
	 * who often work alone, it also asks who checks things before they are public.
	 */
	let {
		kind = $bindable(''),
		review = $bindable(''),
		askReview = true,
		legend = 'What are you keeping?'
	}: { kind?: string; review?: string; askReview?: boolean; legend?: string } = $props();

	const start = $derived(kind ? startingPoint(kind) : null);
</script>

<fieldset>
	<legend>{legend}</legend>
	<p class="hint">This sets up a few things to suit you. You can change any of them later, and nothing is closed off.</p>
	{#each STARTING_KEYS as key (key)}
		<label class="check">
			<input type="radio" name="kind" value={key} bind:group={kind} required />
			<span><strong>{STARTING_POINTS[key].label}</strong><span class="muted">{STARTING_POINTS[key].hint}</span></span>
		</label>
	{/each}
</fieldset>

{#if askReview && start}
	{#if start.mayPublishAlone}
		<fieldset>
			<legend>Who checks something before it goes public?</legend>
			<label class="check">
				<input type="radio" name="review" value="one" bind:group={review} required />
				<span>
					<strong>I do, by myself</strong>
					<span class="muted">You can publish on your own. Each time, you answer four short questions about rights, people, harm and accuracy. The history will show that one person decides here.</span>
				</span>
			</label>
			<label class="check">
				<input type="radio" name="review" value="two" bind:group={review} required />
				<span><strong>Two of us</strong><span class="muted">{start.twoPeople}</span></span>
			</label>
			<p class="hint">You can change this later in Settings. The change is written in the history.</p>
		</fieldset>
	{:else}
		<p class="why">{start.twoPeople} You can add drafts straight away, and publish once a second person has joined.</p>
	{/if}
{/if}

<style>
	fieldset {
		margin: 0 0 1.5rem;
		padding: 0;
		border: 0;
	}
	legend {
		padding: 0;
		font-size: 0.95rem;
		font-weight: 500;
	}
	.hint {
		margin: 0.25rem 0 0.4rem;
		font-size: 0.875rem;
		color: var(--ink-3);
	}
	.check {
		min-height: 2.75rem;
		padding-block: 0.5rem;
	}
	.check > span {
		display: grid;
		gap: 0.1rem;
	}
	.check .muted {
		font-size: 0.93rem;
	}
	.check strong {
		font-weight: 500;
	}
	.why {
		margin: 0 0 1.5rem;
		font-size: 0.95rem;
		color: var(--ink-2);
	}
</style>
