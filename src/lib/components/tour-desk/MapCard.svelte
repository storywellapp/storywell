<script lang="ts">
	/** Get, refresh or take away the map of today's streets. */
	import { enhance } from '#lib/client/forms.ts';
	import { invalidateAll } from '$app/navigation';
	import { formatDay } from '#lib/shared/dates.ts';
	import { drawStreets, type Box } from '#lib/shared/streets.ts';
	import { megabytes } from '#lib/shared/walk.ts';

	let { kept, drawn, collection, tour = null, about }: { kept: { at: number; bytes: number; shown: boolean } | null; drawn: boolean; collection: string; tour?: string | null; about: string } = $props();
	let going = $state(false);
	let progress = $state<{ done: number; of: number } | null>(null);
	let problem = $state('');
	let came = $state(false);

	type Line = { done?: number; of?: number; ok?: boolean; reason?: string; more?: string; map?: { url: string; box: Box } };

	/** Reads one answer as it arrives, and gives back its last line. */
	async function go(more: string | null): Promise<Line> {
		const response = await fetch('/desk/api/map', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ collection, tour, more }) });
		if (!response.ok || !response.body) return { ok: false, reason: response.status === 429 ? 'Too many tries. Wait a minute and try again.' : 'That did not work. Nothing was changed. Please try again.' };
		const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
		let last: Line = {};
		let text = '';
		for (;;) {
			const { done, value } = await reader.read();
			if (done) return last;
			text += value;
			const lines = text.split('\n');
			text = lines.pop()!;
			for (const line of lines) {
				last = JSON.parse(line) as Line;
				if (last.of) progress = { done: last.done!, of: last.of };
			}
		}
	}

	/** Makes the plain map out of the one that has just come. */
	async function draw({ url, box }: { url: string; box: Box }): Promise<boolean> {
		const [{ holdMap }, { thingsOn }] = await Promise.all([import('#lib/map/held.ts'), import('#lib/map/squares.ts')]);
		const streets = drawStreets(await thingsOn(holdMap(url), box), box);
		if (!streets) return false;
		const response = await fetch(`/desk/api${url}/plain`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(streets) });
		return response.ok;
	}

	async function get() {
		going = true;
		came = false;
		problem = '';
		progress = null;
		try {
			let result = await go(null);
			while (result.ok && result.more) result = await go(result.more);
			if (result.ok) {
				const plain = await draw(result.map!).catch(() => false);
				await invalidateAll();
				came = true;
				if (!plain) problem = 'The map is here, but the plain map for paper and old browsers could not be made from it. Get the map again to have another try.';
			} else problem = result.reason ?? 'The connection was lost. Nothing was changed. Please try again.';
		} catch {
			problem = 'The connection was lost. Nothing was changed. Please try again.';
		}
		going = false;
	}
</script>

<svelte:window onbeforeunload={(event) => going && event.preventDefault()} />

<div class="card">
	{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
	{#if came && kept}<p class="notice good" role="status">The map is here. It takes up {megabytes(kept.bytes)}.</p>{/if}
	{#if kept && !kept.shown && !going}<p class="notice">A place was hidden or moved after this map was made, so visitors do not get it. Get it again to bring it back.</p>{/if}
	<div class="row">
		<button type="button" class={['btn', { quiet: kept?.shown }]} disabled={going} onclick={get}>{going ? 'Getting the map…' : kept ? 'Get the map again' : 'Get the map for these places'}</button>
		{#if (kept || drawn) && !going}
			<form method="POST" action="?/unmap" {@attach enhance(({ cancel }) => { if (!confirm('Take the map away? You can get it again at any time.')) cancel(); came = false; })}>
				<input type="hidden" name="collection" value={collection} />
				<button class="link-btn">Take the map away</button>
			</form>
		{/if}
	</div>
	{#if going}
		<div class="going">
			<progress value={progress?.done ?? undefined} max={progress?.of ?? 1} aria-label="How much of the map has come"></progress>
			<span class="muted small">{progress ? `${(progress.done / 1e6).toFixed(1)} of ${(progress.of / 1e6).toFixed(1)} MB` : 'Looking for the right piece'}</span>
		</div>
	{/if}
	<p class="hint">
		{kept ? `Here since ${formatDay(kept.at)}, ${megabytes(kept.bytes)}. ` : drawn ? 'You have the plain map. ' : ''}Visitors can move around in it, come closer and tilt it. Your archive copies the part around {about} public places from Protomaps, a free map of the world made from OpenStreetMap, and keeps it. After that, nobody else is asked, so no map company learns who looked at what. A plain map is made from it for paper, old browsers and other websites. Hidden places, and the real spot of approximate ones, are not used.
	</p>
</div>

<style>
	.card {
		display: grid;
		gap: 0.75rem;
		margin: 0.75rem 0 1.5rem;
	}
	.card p {
		margin: 0;
	}
	.row,
	.going {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1rem;
	}
	progress {
		flex: 0 1 18rem;
		height: 0.5rem;
		accent-color: var(--accent-text);
	}
</style>
