<script lang="ts">
	/** Draw, redraw or remove the streets under a map. */
	import { enhance } from '$app/forms';
	import { formatDay } from '#lib/shared/dates.ts';

	let { drawn, about, collection = '' }: { drawn: number | null; about: string; collection?: string } = $props();
	let asking = $state(false);
</script>

<div class="streets">
	<form method="POST" action="?/streets" use:enhance={() => { asking = true; return async ({ update }) => { await update({ reset: false }); asking = false; }; }}>
		{#if collection}<input type="hidden" name="collection" value={collection} />{/if}
		<button class="btn quiet" disabled={asking}>{asking ? 'Asking OpenStreetMap. This can take a minute…' : drawn ? 'Draw the streets again' : 'Draw the streets'}</button>
	</form>
	{#if drawn && !asking}
		<form method="POST" action="?/unstreets" use:enhance>
			{#if collection}<input type="hidden" name="collection" value={collection} />{/if}
			<button class="link-btn">Remove them</button>
		</form>
	{/if}
	<p class="hint">
		{drawn ? `Drawn ${formatDay(drawn)}. ` : ''}This archive’s server sends OpenStreetMap the corners of a box around {about} public points, once, and keeps the streets that come back. Hidden places, and the real spot of approximate ones, are not sent.
	</p>
</div>

<style>
	.streets {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1rem;
		margin: 0.75rem 0 1.5rem;
	}
	.hint {
		flex: 1 1 100%;
		margin: 0;
	}
</style>
