<script lang="ts">
	import Icon, { type IconName } from './Icon.svelte';
	import { STARTING_KEYS, STARTING_POINTS, startingPoint } from '#lib/shared/starting-points.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	/**
	 * One plain question, asked at setup and when a collection is made. For people
	 * who often work alone, it also asks who checks things before they are public.
	 */
	let {
		kind = $bindable(''),
		review = $bindable(''),
		askReview = true,
		legend = t('What are you keeping?')
	}: { kind?: string; review?: string; askReview?: boolean; legend?: string } = $props();

	const ICONS: Record<string, IconName> = { community: 'people', museum: 'thing', 'oral-history': 'voice', artist: 'palette', family: 'picture' };
	const start = $derived(kind ? startingPoint(kind) : null);
</script>

<fieldset>
	<legend class:visually-hidden={!legend}>{legend || t('What will it hold?')}</legend>
	<p class="hint">{t('Your answer sets up a few things to suit you. You can change any of them later.')}</p>
		{#each STARTING_KEYS as key (key)}
			<label class="option">
				<input type="radio" name="kind" value={key} bind:group={kind} required />
				<span><strong>{t(STARTING_POINTS[key].label)}</strong><span class="muted">{t(STARTING_POINTS[key].hint)}</span></span>
				<Icon name={ICONS[key]} size={24} />
			</label>
		{/each}
</fieldset>

{#if askReview && start}
	{#if start.mayPublishAlone}
		<fieldset>
			<legend>{t('Who checks something before it goes public?')}</legend>
			<label class="option">
				<input type="radio" name="review" value="one" bind:group={review} required />
				<span>
					<strong>{t('I do, by myself')}</strong>
					<span class="muted">{t('You can publish on your own. Each time, you answer four short questions about rights, people, harm and accuracy. The history will show that one person decides here.')}</span>
				</span>
			</label>
			<label class="option">
				<input type="radio" name="review" value="two" bind:group={review} required />
				<span><strong>{t('Two of us')}</strong><span class="muted">{start.twoPeople}</span></span>
			</label>
			<p class="hint">{t('You can change this later in Settings. The change is written in the history.')}</p>
		</fieldset>
	{:else}
		<p class="why">{t('{twoPeople} You can add drafts straight away, and publish once a second person has joined.', { twoPeople: start.twoPeople })}</p>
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
		margin-bottom: 0.5rem;
		font-weight: 600;
	}
	.hint {
		margin: 0 0 0.9rem;
		font-size: 0.95rem;
		color: var(--ink-3);
	}
	.option :global(svg) {
		margin-top: 0.1rem;
		color: var(--ink-3);
	}
	.option:has(input:checked) :global(svg) {
		color: var(--accent-text);
	}
	.why {
		margin: 0 0 1.5rem;
		color: var(--ink-2);
	}
</style>
