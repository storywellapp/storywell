<script lang="ts">
	/** Offers an exhibit as a room, and asks how large each thing really is. */
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { disagrees, readSize, saySize, type Size } from '#lib/room/size.ts';
	import type { SizeRow } from '#lib/server/rooms.ts';

	let {
		on = $bindable(),
		size = $bindable(),
		sizes = $bindable(),
		things,
		preview,
		dirty,
		saved
	}: { on: boolean; size: string; sizes: Record<string, { height: number | null; width: number | null }>; things: SizeRow[]; preview: string; dirty: boolean; saved: boolean } = $props();

	let unit = $state<'in' | 'cm'>('in');
	const MM = { in: 25.4, cm: 10 };
	const shown = (mm: number | null) => (mm === null ? '' : String(Number((mm / MM[unit]).toFixed(2))));

	const now = (thing: SizeRow) => sizes[thing.accession] ?? { height: thing.height, width: thing.width };
	const whole = (one: { height: number | null; width: number | null }): one is Size => one.height !== null && one.width !== null;
	/** What the Size field says, where it can be read for certain and nobody has given a size yet. */
	const offer = (thing: SizeRow) => {
		const one = now(thing);
		return one.height === null && one.width === null ? readSize(thing.says) : null;
	};
	const offers = $derived(things.flatMap((thing) => (offer(thing) ? [thing] : [])));
	const known = $derived(things.filter((thing) => whole(now(thing))).length);

	function type(thing: SizeRow, side: 'height' | 'width', words: string) {
		const value = Number(words.replace(',', '.'));
		sizes[thing.accession] = { ...now(thing), [side]: words.trim() && value > 0 ? Math.max(1, Math.round(value * MM[unit])) : null };
	}
	const use = (thing: SizeRow) => (sizes[thing.accession] = { ...offer(thing)! });
</script>

<p><HelpLink topic="a-room-to-walk-through" /></p>
<label class="check offer">
	<input type="checkbox" bind:checked={on} />
	<span><strong>Offer this as a room to walk through.</strong> The exhibit’s page stays as it is, and gets a link to the room. What comes first in the exhibit hangs first on the walls, and each room you made opens into the next.</span>
</label>

{#if on}
	<p>
		{#if saved && !dirty}<a href={preview}>Walk through it now, as a visitor would</a>
		{:else}<span class="muted">Save, and you can walk through it before anyone else does.</span>{/if}
	</p>

	<fieldset>
		<legend>How large things hang</legend>
		<label class="check"><input type="radio" value="larger" bind:group={size} /> <span><strong>Larger than they are.</strong> Small photographs are easier to see. Everything grows by the same amount, and each label says how much.</span></label>
		<label class="check"><input type="radio" value="real" bind:group={size} /> <span><strong>Their real size.</strong> A small photograph hangs small, as it would in your own building.</span></label>
	</fieldset>

	{#if things.length}
		<section>
			<div class="head">
				<h3>Real sizes</h3>
				<div class="units" role="group" aria-label="Measure in">
					<button type="button" class="link-btn" aria-pressed={unit === 'in'} onclick={() => (unit = 'in')}>Inches</button>
					<button type="button" class="link-btn" aria-pressed={unit === 'cm'} onclick={() => (unit = 'cm')}>Centimeters</button>
				</div>
			</div>
			<p class="muted">{known} of {things.length} have a size. Without one, a thing hangs at a middling size and its label says “Size not recorded”.</p>
			{#if offers.length > 1}
				<p><button type="button" class="btn quiet" onclick={() => offers.forEach(use)}>Use all {offers.length} sizes read from your records</button></p>
			{/if}
			<ul class="plain">
				{#each things as thing (thing.accession)}
					{const one = $derived(now(thing))}
					{const read = $derived(offer(thing))}
					{const wrong = $derived(whole(one) ? disagrees(one, thing.scan) : null)}
					<li>
						<span class="art">{#if thing.thumb}<img src="/file/{thing.thumb}/desk?size=web" alt="" loading="lazy" />{/if}</span>
						<div class="about">
							<p>{thing.title} <span class="muted">{thing.accession}</span></p>
							{#if thing.says}<p class="muted">The record says: {thing.says}</p>{/if}
							{#if read}<p><button type="button" class="link-btn" onclick={() => use(thing)}>Use {saySize(read)}, height first</button></p>{/if}
							{#if wrong === 'swapped'}
								<p class="flag">The scan is {thing.scan!.width > thing.scan!.height ? 'wide' : 'tall'}, and these numbers are not. Height and width may be the wrong way round. <button type="button" class="link-btn" onclick={() => (sizes[thing.accession] = { height: one.width, width: one.height })}>Swap them</button></p>
							{:else if wrong}<p class="flag">These numbers do not match the shape of the scan. That is fine if the scan shows a mount or an edge. If not, check them.</p>
							{:else if (one.height === null) !== (one.width === null)}<p class="flag">Give both numbers, or neither.</p>{/if}
						</div>
						<div class="sides">
							<label>Height <input type="text" inputmode="decimal" value={shown(one.height)} onchange={(event) => type(thing, 'height', event.currentTarget.value)} /></label>
							<label>Width <input type="text" inputmode="decimal" value={shown(one.width)} onchange={(event) => type(thing, 'width', event.currentTarget.value)} /></label>
						</div>
					</li>
				{/each}
			</ul>
			<p class="muted">Things you have just added show here once you save. A size belongs to the item, so it counts in every exhibit that uses it.</p>
		</section>
	{/if}
{/if}

<style>
	.offer {
		margin-bottom: 1rem;
	}
	fieldset {
		margin: 1.25rem 0 1.75rem;
		padding: 0;
		border: 0;
	}
	legend {
		margin-bottom: 0.4rem;
		font-size: 0.95rem;
		font-weight: 500;
	}
	.head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
	}
	h3 {
		margin: 0;
	}
	.units {
		display: flex;
		gap: 1rem;
	}
	[aria-pressed='true'] {
		color: var(--ink);
		text-decoration: none;
	}
	li {
		display: grid;
		grid-template-columns: 4.5rem minmax(0, 1fr) auto;
		gap: 0.25rem 1rem;
		align-items: start;
		padding: 0.8rem 0;
		border-top: 1px solid var(--rule);
	}
	.art img {
		max-width: 4.5rem;
		max-height: 4.5rem;
	}
	.about p {
		margin: 0 0 0.2rem;
		font-size: 0.95rem;
	}
	.flag {
		color: var(--warn);
	}
	.sides {
		display: flex;
		gap: 0.6rem;
	}
	.sides label {
		display: grid;
		gap: 0.15rem;
		font-size: 0.82rem;
		color: var(--ink-2);
	}
	.sides input {
		width: 5rem;
	}
	@media (max-width: 40rem) {
		li {
			grid-template-columns: 3.5rem minmax(0, 1fr);
		}
		.sides {
			grid-column: 2;
		}
	}
</style>
