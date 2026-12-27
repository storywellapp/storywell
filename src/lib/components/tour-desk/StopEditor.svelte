<script lang="ts" module>
	import type { DeskPicture, DeskStop } from '#lib/server/tour-desk.ts';

	export type Stop = DeskStop & { key: number };
	export interface Tools {
		/** Opens the item picker and gives back one choice with what is inside it. */
		pick: (title: string, only: 'pictures' | 'recordings') => Promise<Pick<DeskPicture, 'item' | 'inside'> | null>;
		look: (accession: string) => Promise<DeskPicture['inside'] | null>;
		record: ((place: string) => Promise<{ accession: string; title: string } | null>) | null;
		lineUp: (then: DeskPicture, now: DeskPicture) => Promise<void>;
	}
</script>

<script lang="ts">
	import { makeWebCopy } from '#lib/client/intake.ts';
	import { formatTime, parseTime } from '#lib/shared/transcript.ts';
	import { soundUrl } from '#lib/tour/files.ts';

	interface Place {
		id: string;
		name: string;
		precision: string;
		status: string;
	}
	let {
		stop = $bindable(),
		index,
		last,
		places,
		kind,
		tools,
		move,
		remove
	}: { stop: Stop; index: number; last: boolean; places: Place[]; kind: string | undefined; tools: Tools; move: (by: number) => void; remove: () => void } = $props();

	const place = $derived(places.find((one) => one.id === stop.place_id));
	const role = (name: DeskPicture['role']) => stop.pictures.find((picture) => picture.role === name);
	const then = $derived(role('then'));
	const now = $derived(role('now'));
	const around = $derived(role('around'));
	const plain = $derived(stop.pictures.filter((picture) => picture.role === 'picture'));
	let widened = $state(false);
	/** Visitors get a copy too small to look around in without a blur. */
	const thin = $derived(around?.inside.original && (around.inside.original.width ?? 0) > 2200 && !widened);
	let busy = $state('');
	let trouble = $state('');
	let player = $state<HTMLAudioElement>();

	const seconds = (value: string) => {
		const ms = value.trim() ? parseTime(value) : null;
		return ms === null ? null : Math.floor(ms / 1000);
	};
	const shown = (value: number | null) => (value === null ? '' : formatTime(value * 1000));

	async function addPicture(name: DeskPicture['role'], title: string) {
		const chosen = await tools.pick(title, 'pictures');
		if (!chosen) return;
		const old = role(name);
		const fresh: DeskPicture = { ...chosen, role: name, caption: '', zoom: 1, shift_x: 0, shift_y: 0 };
		if (old && name !== 'picture') stop.pictures[stop.pictures.indexOf(old)] = fresh;
		else stop.pictures.push(fresh);
	}
	const drop = (picture: DeskPicture) => stop.pictures.splice(stop.pictures.indexOf(picture), 1);

	async function chooseVoice() {
		const chosen = await tools.pick('Choose a recording', 'recordings');
		if (chosen) stop.voice = { ...chosen, start: null, end: null };
	}
	async function recordVoice() {
		const made = await tools.record?.(place?.name ?? '');
		if (!made) return;
		const inside = (await tools.look(made.accession)) ?? { image: null, original: null, view: { h: 360, v: 180, facing: 0 }, lines: [] };
		stop.voice = {
			item: { ...made, kind: 'oral-history', date_text: '', thumb: null, media: null, shows: 'nothing', note: 'A private draft. Visitors hear it once it is published under Interviews.' },
			inside,
			start: null,
			end: null
		};
	}
	async function widen() {
		const original = around?.inside.original;
		if (!original) return;
		busy = 'Making the wider copy…';
		trouble = '';
		try {
			await makeWebCopy(original, undefined, 4096);
			widened = true;
		} catch (problem) {
			trouble = (problem as Error).message;
		}
		busy = '';
	}
</script>

{#snippet card(picture: DeskPicture, heading: string)}
	<div class="chosen">
		{#if picture.item.thumb}<img src="/file/{picture.item.thumb}/thumb" alt="" />{:else}<span class="blank" aria-hidden="true"></span>{/if}
		<div>
			<p class="label">{heading} · {picture.item.accession}</p>
			<p>{picture.item.title}{picture.item.date_text ? `, ${picture.item.date_text}` : ''}</p>
			{#if picture.item.note}<p class="warn small">{picture.item.note}</p>{/if}
			<input type="text" bind:value={picture.caption} aria-label="Words under this picture" placeholder={picture.role === 'around' ? 'Say what is in view, from left to right' : 'Words under it (optional)'} />
		</div>
		<button type="button" class="icon" onclick={() => drop(picture)} aria-label="Take out {picture.item.title}">×</button>
	</div>
{/snippet}

<li class="stop" id="stop-{index + 1}">
	<div class="stop-head">
		<span class="n number">{index + 1}</span>
		<select bind:value={stop.place_id} aria-label="Place">{#each places as one (one.id)}<option value={one.id}>{one.name}{one.precision === 'hidden' ? ' (not on maps)' : ''}</option>{/each}</select>
		<span class="controls">
			<button type="button" class="icon" onclick={() => move(-1)} disabled={index === 0} aria-label="Move up">↑</button>
			<button type="button" class="icon" onclick={() => move(1)} disabled={last} aria-label="Move down">↓</button>
			<button type="button" class="icon" onclick={remove} aria-label="Remove this stop">×</button>
		</span>
	</div>
	<div class="field"><label for="st-{stop.key}">Title at this stop <span class="muted">(optional)</span></label><input id="st-{stop.key}" type="text" bind:value={stop.title} placeholder={place?.name} /></div>
	<div class="field"><label for="sb-{stop.key}">What to say here</label><textarea id="sb-{stop.key}" rows="4" bind:value={stop.body}></textarea></div>

	<details open={Boolean(stop.voice)}>
		<summary>A voice{#if stop.voice}<span class="has">{stop.voice.item.accession}</span>{/if}</summary>
		{#if stop.voice}
			{const voice = $derived(stop.voice)}
			<p>{voice.item.title}</p>
			{#if voice.item.note}<p class="warn small">{voice.item.note}</p>{/if}
			{#if voice.item.media}<audio bind:this={player} controls preload="none" src={soundUrl(voice.item.media.id)} aria-label={voice.item.title}></audio>{/if}
			<div class="pair">
				<div class="field">
					<label for="vs-{stop.key}">Start at</label>
					<input id="vs-{stop.key}" type="text" value={shown(voice.start)} placeholder="The beginning" onchange={(event) => (voice.start = seconds(event.currentTarget.value))} />
					{#if voice.item.media}<button type="button" class="link-btn" onclick={() => (voice.start = Math.floor(player?.currentTime ?? 0))}>Start where it is now</button>{/if}
				</div>
				<div class="field">
					<label for="ve-{stop.key}">Stop at</label>
					<input id="ve-{stop.key}" type="text" value={shown(voice.end)} placeholder="The end" onchange={(event) => (voice.end = seconds(event.currentTarget.value))} />
					{#if voice.item.media}<button type="button" class="link-btn" onclick={() => (voice.end = Math.ceil(player?.currentTime ?? 0))}>Stop where it is now</button>{/if}
				</div>
			</div>
			{#if voice.inside.lines.length}
				<details class="lines">
					<summary>Choose by the words</summary>
					<ul class="plain">
						{#each voice.inside.lines as line (line.at)}
							<li class={{ in: line.end > (voice.start ?? 0) && (voice.end === null || line.at < voice.end) }}>
								<span class="number">{formatTime(line.at * 1000)}</span> <span>{line.text}</span>
								<span class="ends"><button type="button" class="link-btn" onclick={() => (voice.start = Math.floor(line.at))}>Start here</button> <button type="button" class="link-btn" onclick={() => (voice.end = Math.ceil(line.end))}>Stop after this</button></span>
							</li>
						{/each}
					</ul>
				</details>
			{/if}
			<button type="button" class="link-btn" onclick={() => (stop.voice = null)}>Take out the recording</button>
		{:else}
			<p class="hint">One voice, a minute or less. It plays when a visitor gets here and presses Play.</p>
			<div class="row">
				{#if tools.record}<button type="button" class="chip" onclick={recordVoice}>Record now</button>{/if}
				<button type="button" class="chip" onclick={chooseVoice}>Choose a recording in the archive</button>
			</div>
		{/if}
	</details>

	<details open={stop.pictures.length > 0}>
		<summary>Pictures{#if stop.pictures.length}<span class="has">{stop.pictures.length}</span>{/if}</summary>
		{#if place?.precision === 'hidden' && stop.pictures.length}<p class="notice small">This place is kept off the map. A picture can give away where it is. Check these before you publish.</p>{/if}
		{#each plain as picture (picture)}{@render card(picture, 'Picture')}{/each}
		{#if then}{@render card(then, 'Then')}{/if}
		{#if now}{@render card(now, 'Now')}{/if}
		{#if then && now && then.inside.image && now.inside.image}
			<button type="button" class="chip" onclick={() => tools.lineUp(then, now)}>Line up then and now</button>
		{:else if (then || now) && !(then && now)}
			<p class="hint">Add the other one, and visitors can slide between the two.</p>
		{/if}
		{#if around}
			{@render card(around, 'To look around in')}
			<div class="pair three">
				<div class="field"><label for="ah-{stop.key}">Degrees from side to side</label><input id="ah-{stop.key}" type="number" min="30" max="360" bind:value={around.inside.view.h} /></div>
				<div class="field"><label for="av-{stop.key}">Degrees from top to bottom</label><input id="av-{stop.key}" type="number" min="20" max="180" bind:value={around.inside.view.v} /></div>
				<div class="field"><label for="af-{stop.key}">Face this way first</label><input id="af-{stop.key}" type="number" min="-180" max="180" bind:value={around.inside.view.facing} /></div>
			</div>
			<p class="hint">A 360 camera makes 360 by 180. A phone’s panorama is usually about 240 by 58. Facing 0 is the middle of the picture, and minus numbers are to the left.</p>
			{#if thin}<p class="hint">Visitors get a smaller copy of this picture, and it may look soft when they look around. If the item is published, a second steward may have to approve a wider copy.</p>
				<button type="button" class="chip" onclick={widen} disabled={busy !== ''}>{busy || 'Make a wider copy'}</button>{/if}
			{#if trouble}<p class="notice small" role="alert">{trouble}</p>{/if}
		{/if}
		<div class="row">
			<button type="button" class="chip" onclick={() => addPicture('picture', 'Choose a picture')}>Add a picture</button>
			<button type="button" class="chip" onclick={() => addPicture('then', 'Choose the old picture')}>{then ? 'Change' : 'Add'} the old view</button>
			<button type="button" class="chip" onclick={() => addPicture('now', 'Choose the picture of today')}>{now ? 'Change' : 'Add'} the same view today</button>
			<button type="button" class="chip" onclick={() => addPicture('around', 'Choose a panorama or 360 picture')}>{around ? 'Change' : 'Add'} one to look around in</button>
		</div>
	</details>

	<details open={Boolean(stop.landmark || stop.onward || stop.arrive_m)}>
		<summary>Finding it</summary>
		<div class="field"><label for="sl-{stop.key}">What to look for</label><input id="sl-{stop.key}" type="text" bind:value={stop.landmark} placeholder="The stone steps by the river path" /></div>
		<div class="field"><label for="so-{stop.key}">How to get from here to the next stop</label><textarea id="so-{stop.key}" rows="2" bind:value={stop.onward} placeholder="Follow the canal with the water on your left. After the second bridge, turn right."></textarea></div>
		{#if place?.precision === 'exact'}
			<div class="field"><label for="sr-{stop.key}">How close counts as being here</label><select id="sr-{stop.key}" bind:value={stop.arrive_m}><option value={20}>65 feet, for stops close together</option><option value={null}>130 feet, the usual</option><option value={80}>260 feet</option><option value={150}>500 feet, for a large site</option>{#if stop.arrive_m && ![20, 80, 150].includes(stop.arrive_m)}<option value={stop.arrive_m}>{Math.round(stop.arrive_m * 3.281)} feet</option>{/if}</select></div>
		{/if}
	</details>

	<details open={Boolean(stop.sources || stop.accession)}>
		<summary>Sources</summary>
		<div class="field"><label for="ss-{stop.key}">Where this comes from</label><textarea id="ss-{stop.key}" rows="3" bind:value={stop.sources} placeholder={'HS-0004\nCity directory, 1908, page 212'}></textarea><span class="hint">One to a line. An item number, such as HS-0004, becomes a link with the item’s title.</span></div>
		<div class="pair">
			<div class="field"><label for="si-{stop.key}">Show an item <span class="muted">(optional)</span></label><input id="si-{stop.key}" type="text" list="items" bind:value={stop.accession} placeholder="HS-0011" /></div>
			{#if kind === 'oral-history'}
				<div class="field"><label for="sa-{stop.key}">Play from</label><input id="sa-{stop.key}" type="text" value={shown(stop.at)} onchange={(event) => (stop.at = seconds(event.currentTarget.value))} placeholder="0:44" /></div>
			{/if}
		</div>
	</details>
</li>

<style>
	.stop {
		padding: 0.85rem 1rem 0.5rem;
		background: var(--raised);
		border: 1px solid var(--rule);
		border-radius: var(--r);
		scroll-margin-top: 1rem;
	}
	.stop:target {
		border-color: var(--accent-text);
	}
	.stop-head {
		display: grid;
		grid-template-columns: auto 1fr auto;
		gap: 0.75rem;
		align-items: center;
		margin-bottom: 0.75rem;
	}
	.n {
		display: grid;
		place-items: center;
		width: 1.8rem;
		height: 1.8rem;
		border-radius: 50%;
		background: var(--accent-text);
		color: var(--on-accent);
		font-size: 0.8rem;
	}
	.stop-head select {
		min-width: 0;
		font-family: var(--title);
		font-size: 1.1rem;
	}
	.controls {
		display: flex;
		gap: 0.1rem;
	}
	.icon {
		width: 1.9rem;
		height: 1.9rem;
		padding: 0;
		border: 1px solid transparent;
		border-radius: var(--r);
		background: none;
		color: var(--ink-2);
		cursor: pointer;
	}
	.icon:hover:not(:disabled) {
		border-color: var(--rule);
	}
	.icon:disabled {
		opacity: 0.3;
	}
	.stop > details {
		border-top: 1px solid var(--rule);
	}
	.stop > details[open] {
		padding-bottom: 0.9rem;
	}
	summary {
		padding: 0.6rem 0;
		cursor: pointer;
		font-weight: 500;
	}
	.has {
		margin-left: 0.6rem;
		font-family: var(--mono);
		font-size: 0.8rem;
		font-weight: 400;
		color: var(--accent-text);
	}
	.pair {
		display: grid;
		align-items: start;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: 0 1rem;
	}
	.pair .link-btn {
		justify-self: start;
	}
	.pair.three {
		grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
		margin-top: 0.75rem;
	}
	audio {
		width: 100%;
		margin-bottom: 0.75rem;
	}
	.chosen {
		display: grid;
		grid-template-columns: 5rem 1fr auto;
		gap: 0.9rem;
		align-items: start;
		margin-bottom: 0.9rem;
	}
	.chosen img,
	.blank {
		width: 100%;
		aspect-ratio: 1;
		object-fit: cover;
		border-radius: var(--r);
		background: var(--wash);
	}
	.chosen p {
		margin: 0 0 0.3rem;
	}
	.chosen input {
		width: 100%;
	}
	.warn {
		color: var(--warn);
	}
	.chip {
		padding: 0.4rem 0.9rem;
		border: 1px solid var(--rule);
		border-radius: 999px;
		background: var(--ground);
		color: inherit;
		font: inherit;
		font-size: 0.92rem;
		cursor: pointer;
	}
	.chip:hover {
		border-color: var(--accent-text);
		color: var(--accent-text);
	}
	.row {
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.6rem;
	}
	.lines {
		margin-bottom: 0.6rem;
	}
	.lines li {
		padding: 0.5rem 0.6rem;
		border-left: 2px solid transparent;
	}
	.lines li.in {
		border-color: var(--accent-text);
		background: var(--wash);
	}
	.ends {
		display: block;
		font-size: 0.88rem;
	}
	.ends button + button {
		margin-left: 0.8rem;
	}
	@media (max-width: 30rem) {
		.chosen {
			grid-template-columns: 3.5rem 1fr auto;
		}
	}
</style>
