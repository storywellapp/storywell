<script lang="ts">
	import OtherLanguages from '#lib/components/OtherLanguages.svelte';
	import type { PageProps } from './$types';
	import type { SubmitFunction } from '$app/forms';
	import { tick, untrack } from 'svelte';
	import { fromAction } from 'svelte/attachments';
	import { enhance } from '#lib/client/forms.ts';
	import { beforeNavigate } from '$app/navigation';
	import { grow } from '#lib/client/grow.ts';
	import Adder from '#lib/components/exhibit-desk/Adder.svelte';
	import BlockEditor from '#lib/components/exhibit-desk/BlockEditor.svelte';
	import ItemPicker, { type Ask } from '#lib/components/exhibit-desk/ItemPicker.svelte';
	import LayoutChoice from '#lib/components/exhibit-desk/LayoutChoice.svelte';
	import RoomPanel from '#lib/components/exhibit-desk/RoomPanel.svelte';
	import Approve from '#lib/components/Approve.svelte';
	import EmbedPanel from '#lib/components/EmbedPanel.svelte';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { blockMissing, locate, newBlock, newRoom, roomMissing, toBlocks, toRooms, type DraftBlock, type DraftRoom } from '#lib/exhibit/draft.ts';
	import { LOOKS, PART, STARTING_POINTS, type PickItem, type StartingPoint } from '#lib/exhibit/parts.ts';
	import { formatMoment } from '#lib/shared/dates.ts';
	import { CHECKLIST } from '#lib/shared/vocab.ts';

	let { data, form }: PageProps = $props();
	const exhibit = $derived(data.exhibit);
	const STATUS: Record<string, string> = { draft: 'Draft', review: 'Waiting for review', published: 'Published' };

	// What is being worked on. It is read from the server once. After a save this
	// page already holds what was saved, and words typed since must not be lost.
	const from = untrack(() => data);
	const about = $state({
		title: from.exhibit.title,
		subtitle: from.exhibit.subtitle,
		summary: from.exhibit.summary,
		credits: from.exhibit.credits,
		look: from.exhibit.look as string,
		access: from.exhibit.access as string,
		circle: from.exhibit.circle_id ?? from.circles[0]?.id ?? '',
		slug: from.exhibit.slug,
		cover: from.cover,
		room: from.exhibit.room === 1,
		room_size: from.exhibit.room_size as string
	});
	/** Sizes typed or confirmed here, by number. What is not here is as the server has it. */
	let sizes = $state<Record<string, { height: number | null; width: number | null }>>({});
	let rooms = $state<DraftRoom[]>(toRooms(from.blocks));
	const fields = $derived({ ...about, room: String(about.room), sizes: JSON.stringify(Object.entries(sizes).map(([accession, size]) => ({ accession, ...size }))), blocks: JSON.stringify(toBlocks(rooms)) });
	const now = $derived(JSON.stringify(fields));
	let saved = $state(untrack(() => now));
	const dirty = $derived(now !== saved);

	// Items picked since the page was opened, beside those that came with it.
	let picked = $state<PickItem[]>([]);
	const items = $derived(new Map([...picked, ...data.items].map((item) => [item.accession, item])));
	const places = $derived(new Map(data.places.map((place) => [place.id, place])));

	// Someone who opens an exhibit that is waiting for approval came to approve it.
	let panel = $state<number | 'opening' | 'credits' | 'walk' | 'publish'>(untrack(() => data.exhibit.status) === 'review' ? 'publish' : 'opening');
	let outlineOpen = $state(false);
	let spoken = $state('');
	let picker: ItemPicker;
	let editors = $state<Record<number, BlockEditor>>({});

	const room = $derived(rooms.find((one) => one.key === panel) ?? null);
	const roomAt = $derived(room ? rooms.indexOf(room) : -1);
	const nameOf = (one: DraftRoom) => (one.named ? one.title.trim() || 'Room with no name' : 'Before the first room');
	const panelName = $derived(room ? nameOf(room) : panel === 'credits' ? 'Credits and access' : panel === 'walk' ? 'A room to walk through' : panel === 'publish' ? 'Check and publish' : 'Title and look');
	const publicUrl = $derived(`/c/${data.collectionSlug}/exhibits/${exhibit.slug}`);
	const hidesOnSave = $derived(exhibit.status === 'published' && data.secondReview);

	const undone = $derived(
		rooms.flatMap((one) => [
			...(roomMissing(one) ? [{ room: one, block: null as DraftBlock | null, what: roomMissing(one)! }] : []),
			...one.blocks.flatMap((block) => (blockMissing(block) ? [{ room: one, block: block as DraftBlock | null, what: blockMissing(block)! }] : []))
		])
	);
	const undoneIn = (one: DraftRoom) => undone.filter((entry) => entry.room.key === one.key).length;
	const empty = $derived(!rooms.some((one) => one.blocks.length));
	/** What is on show but would be left out for visitors, in whole or in part. */
	const hidden = $derived.by(() => {
		const out = new Map<string, { name: string; note: string }>();
		const look = (accession: string) => {
			const item = items.get(accession);
			if (item?.note) out.set(accession, { name: `${item.accession} · ${item.title}`, note: item.note });
		};
		look(about.cover);
		for (const one of rooms) {
			look(one.cover);
			for (const entry of one.blocks.flatMap((block) => block.entries)) {
				look(entry.accession);
				const place = places.get(entry.place_id);
				if (place?.note) out.set(place.id, place);
			}
		}
		return [...out.values(), ...data.quoteNotes];
	});
	const wrong = $derived(form && 'block' in form && typeof form.block === 'number' ? locate(rooms, form.block) : null);

	async function choose(ask: Ask) {
		const found = await picker.choose(ask);
		picked.push(...found);
		return found;
	}
	const choosePicture = async (title: string) => (await choose({ title, most: 1, only: 'pictures' }))[0]?.accession;

	function say(words: string) {
		spoken = '';
		requestAnimationFrame(() => (spoken = words));
	}

	async function go(to: typeof panel, focus = '#work-title') {
		panel = to;
		outlineOpen = false;
		await tick();
		const target = document.querySelector<HTMLElement>(focus);
		target?.focus({ preventScroll: true });
		target?.scrollIntoView({ block: focus === '#work-title' ? 'nearest' : 'center' });
	}

	async function addRoom() {
		const made = newRoom();
		rooms.push(made);
		await go(made.key, '#room-title');
	}

	function startFrom(point: StartingPoint) {
		rooms = toRooms(point.blocks);
		about.look = point.look;
		go(rooms[0].key);
	}

	async function add(kind: DraftBlock['kind'], at: number) {
		if (!room) return;
		const made = newBlock({ kind });
		room.blocks.splice(at, 0, made);
		say(`${PART[kind].name} added.`);
		await tick();
		const box = document.getElementById(`block-${made.key}`);
		box?.scrollIntoView({ block: 'center' });
		if (['item', 'gallery', 'compare', 'recording', 'timeline'].includes(kind)) editors[made.key]?.pick();
		else box?.querySelector<HTMLElement>(kind === 'text' || kind === 'quote' ? 'textarea' : 'select, input')?.focus();
	}

	/** Up and down inside a room, and on into the next one at the edge. */
	async function move(index: number, by: 1 | -1) {
		if (!room) return;
		const beyond = index + by < 0 || index + by >= room.blocks.length;
		const to = beyond ? rooms[roomAt + by] : room;
		if (!to) return;
		const [block] = room.blocks.splice(index, 1);
		const at = beyond ? (by < 0 ? to.blocks.length : 0) : index + by;
		to.blocks.splice(at, 0, block);
		panel = to.key;
		say(beyond ? `Moved to ${nameOf(to)}.` : `Moved to ${at + 1} of ${to.blocks.length}.`);
		await tick();
		const box = document.getElementById(`block-${block.key}`);
		const same = box?.querySelector<HTMLButtonElement>(by < 0 ? '.up' : '.down');
		(same?.disabled ? box?.querySelector<HTMLButtonElement>(by < 0 ? '.down' : '.up') : same)?.focus({ preventScroll: true });
		box?.scrollIntoView({ block: 'nearest' });
	}

	function removeBlock(index: number) {
		if (!room) return;
		const block = room.blocks[index];
		const name = PART[block.kind].name.toLowerCase();
		const holds = block.title || block.body || block.entries.length;
		if (holds && !confirm(`Remove this ${name}? The items in it stay in the archive.`)) return;
		room.blocks.splice(index, 1);
		say(`${PART[block.kind].name} removed.`);
	}

	async function moveRoom(by: 1 | -1) {
		const at = roomAt;
		const [one] = rooms.splice(at, 1);
		rooms.splice(at + by, 0, one);
		say(`${nameOf(one)} is now room ${numberOf(one)}.`);
		await tick();
		const same = document.querySelector<HTMLButtonElement>(by < 0 ? '#room-up' : '#room-down');
		(same?.disabled ? document.querySelector<HTMLButtonElement>(by < 0 ? '#room-down' : '#room-up') : same)?.focus();
	}
	const numberOf = (one: DraftRoom) => rooms.filter((other) => other.named).findIndex((other) => other.key === one.key) + 1;

	function removeRoom() {
		if (!room) return;
		const count = room.blocks.length;
		if ((count || room.body) && !confirm(`Remove “${nameOf(room)}”${count ? ` and the ${count === 1 ? 'one part' : `${count} parts`} in it` : ''}? The items stay in the archive.`)) return;
		const at = roomAt;
		rooms.splice(at, 1);
		go(rooms[Math.max(0, at - 1)]?.key ?? 'opening');
	}

	/** What was sent becomes what is saved, so anything typed while it was on its way still counts as unsaved. */
	const save: SubmitFunction = () => {
		const sent = now;
		return async ({ result, update }) => {
			if (result.type === 'success' || result.type === 'redirect') saved = sent;
			await update({ reset: false });
			if (result.type === 'success' && now === sent) {
				about.slug = data.exhibit.slug;
				await tick();
				saved = now;
			}
			if (wrong) go(wrong.room.key, wrong.block ? `#block-${wrong.block.key}` : '#work-title');
		};
	};
	const keep: SubmitFunction = () => ({ update }) => update({ reset: false });

	let saveForm: HTMLFormElement;
	function keys(event: KeyboardEvent) {
		if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
			event.preventDefault();
			if (dirty) saveForm.requestSubmit();
		}
	}

	beforeNavigate((navigation) => {
		if (!dirty) return;
		if (navigation.willUnload || !confirm('Leave without saving? What you changed since the last save will be lost.')) navigation.cancel();
	});
</script>

<svelte:window onkeydown={keys} />
<svelte:head><title>{exhibit.title} · Exhibits · Desk</title></svelte:head>

<div class="spread top">
	<p class="number"><a href="/desk/exhibits">Exhibits</a> · {STATUS[exhibit.status]}</p>
	<div class="row">
		<HelpLink topic="making-an-exhibit" />
		<OtherLanguages kind="exhibit" id={exhibit.id} />
		{#if exhibit.status === 'published'}<a class="btn quiet" href={publicUrl}>Open the exhibit</a>{/if}
	</div>
</div>

<h1 class="headline">{about.title.trim() || 'Exhibit with no title'}</h1>

{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}
{#if form && 'movedToReview' in form && form.movedToReview}
	<p class="notice" role="status">Saved. This exhibit has gone back for review, and it is hidden until a second steward approves the change.</p>
{/if}
{#if form && 'alsoHidden' in form && form.alsoHidden?.length}
	<p class="notice" role="status">You changed a size that is also used in {form.alsoHidden.map((title) => `“${title}”`).join(' and ')}. That exhibit has gone back for review too, and it is hidden until a second steward approves it.</p>
{/if}

{#snippet problem(text: string)}<span class="flag">{text}</span>{/snippet}

<div class="layout">
	<nav class="outline" aria-label="Parts of this exhibit">
		<button type="button" class="btn quiet outline-toggle" aria-expanded={outlineOpen} onclick={() => (outlineOpen = !outlineOpen)}>
			<span>{room?.named ? `Room ${numberOf(room)}: ` : ''}{panelName}</span><span class="muted">{outlineOpen ? 'Close' : 'All rooms'}</span>
		</button>
		<div class={['outline-list', { shut: !outlineOpen }]}>
			<button type="button" class="step" aria-current={panel === 'opening' ? 'step' : undefined} onclick={() => go('opening')}><span class="title">Title and look</span></button>
			<p class="label">Rooms</p>
			<ol class="plain">
				{#each rooms as one (one.key)}
					<li>
						<button type="button" class="step" aria-current={panel === one.key ? 'step' : undefined} onclick={() => go(one.key)}>
							<span class="number">{one.named ? numberOf(one) : ''}</span>
							<span class="title">{nameOf(one)}</span>
							{#if undoneIn(one)}{@render problem(`${undoneIn(one)} to finish`)}{/if}
						</button>
					</li>
				{/each}
			</ol>
			<button type="button" class="step add-room" onclick={addRoom}><span class="title">Add a room</span></button>
			<button type="button" class="step" aria-current={panel === 'credits' ? 'step' : undefined} onclick={() => go('credits')}><span class="title">Credits and access</span></button>
			<button type="button" class="step" aria-current={panel === 'walk' ? 'step' : undefined} onclick={() => go('walk')}><span class="title">A room to walk through</span></button>
			<button type="button" class="step" aria-current={panel === 'publish' ? 'step' : undefined} onclick={() => go('publish')}><span class="title">Check and publish</span></button>
		</div>
	</nav>

	<div class="work-area">
		{#if panel === 'opening'}
			<h2 id="work-title" tabindex="-1">Title and look</h2>
			{#if empty && !rooms.length}
				<section class="starts">
					<h3>Start with a shape, or from nothing</h3>
					<p class="muted">Each one gives you empty rooms to fill. You can change or remove any part of it.</p>
					<ul class="plain">
						{#each STARTING_POINTS as point (point.key)}
							<li>
								<button type="button" onclick={() => startFrom(point)}>
									<strong>{point.name}</strong>
									<span>{point.does}</span>
								</button>
							</li>
						{/each}
						<li>
							<button type="button" onclick={addRoom}><strong>One empty room</strong><span>You choose everything that goes in it.</span></button>
						</li>
					</ul>
				</section>
			{/if}
			<div class="field"><label for="title">Title</label><input id="title" class="big" type="text" bind:value={about.title} maxlength="200" /></div>
			<div class="field">
				<label for="subtitle">Second line <span class="muted">(optional)</span></label>
				<input id="subtitle" type="text" bind:value={about.subtitle} maxlength="200" placeholder="Alder Falls, 1912" />
			</div>
			<div class="field">
				<label for="summary">What it is about</label>
				<textarea id="summary" class="short" rows="2" {@attach fromAction(grow)} bind:value={about.summary} maxlength="1000" placeholder="How a church committee, and one front room, fed forty families through a strike."></textarea>
				<span class="hint">One or two sentences. They stand at the entrance, and in the list of exhibits.</span>
			</div>

			<div class="field">
				<span class="field-label">Cover picture</span>
				{@render cover(about.cover, (accession) => (about.cover = accession), 'Choose a cover picture')}
			</div>

			<fieldset class="looks">
				<legend class="field-label">Look</legend>
				{#each LOOKS as look (look.value)}
					<label data-look={look.value}>
						<input class="visually-hidden" type="radio" name="look-choice" value={look.value} bind:group={about.look} />
						<span class="swatch" aria-hidden="true">
							{#if items.get(about.cover)?.thumb}<img src="/file/{items.get(about.cover)?.thumb}/look?size=web" alt="" />{:else}<span class="pic"></span>{/if}
							<span class="sample">{about.title.trim() || 'Title'}</span>
						</span>
						<span><strong>{look.name}.</strong> {look.does}</span>
					</label>
				{/each}
			</fieldset>
			{#if rooms.length}<p><button type="button" class="btn quiet" onclick={() => go(rooms[0].key)}>Go on to {nameOf(rooms[0])}</button></p>{/if}
		{:else if room}
			<div class="room-head">
				<h2 id="work-title" tabindex="-1">{room.named ? `Room ${numberOf(room)}` : 'Before the first room'}</h2>
				{#if room.named}
					<div class="moves">
						<button type="button" id="room-up" class="link-btn" disabled={roomAt === 0 || !rooms[roomAt - 1]?.named} onclick={() => moveRoom(-1)}>Move room earlier</button>
						<button type="button" id="room-down" class="link-btn" disabled={roomAt === rooms.length - 1} onclick={() => moveRoom(1)}>Move room later</button>
						<button type="button" class="link-btn" onclick={removeRoom}>Remove room</button>
					</div>
				{/if}
			</div>
			{#if room.named}
				<div class="field">
					<label for="room-title">Name of the room</label>
					<input id="room-title" class="big" type="text" bind:value={room.title} maxlength="200" placeholder="A kitchen too small" />
				</div>
				<details class="room-more" open={Boolean(room.body || room.cover)}>
					<summary>Opening words and picture <span class="muted">(optional)</span></summary>
					<div class="field">
						<label for="room-body">Opening words</label>
						<textarea id="room-body" class="short" rows="2" {@attach fromAction(grow)} bind:value={room.body}></textarea>
					</div>
					<div class="field">
						<span class="field-label">Picture at the entrance to this room</span>
						{@render cover(room.cover, (accession) => { room.cover = accession; room.layout = accession ? 'cover' : 'plain'; }, 'Choose a picture for this room')}
					</div>
					{#if room.cover}<LayoutChoice kind="section" bind:value={room.layout} name="layout-room-{room.key}" />{/if}
				</details>
			{:else}
				<p class="muted">These parts show before any room begins.</p>
			{/if}

			{#if !room.blocks.length}<p class="muted">This room is empty. Most rooms open with a few sentences, then something to look at.</p>{/if}
			<ol class="plain blocks">
				{#each room.blocks as block, index (block.key)}
					<li>
						{#if index > 0}<Adder onadd={(kind) => add(kind, index)} />{/if}
						<section class={['block', { wrong: wrong?.block?.key === block.key }]} id="block-{block.key}" tabindex="-1" aria-label="{PART[block.kind].name}, {index + 1} of {room.blocks.length}">
							<div class="block-head">
								<h3>{PART[block.kind].name}</h3>
								<div class="moves">
									<button type="button" class="link-btn up" disabled={index === 0 && roomAt === 0} onclick={() => move(index, -1)}>{index === 0 && roomAt > 0 ? 'To the room before' : 'Move up'}</button>
									<button type="button" class="link-btn down" disabled={index === room.blocks.length - 1 && roomAt === rooms.length - 1} onclick={() => move(index, 1)}>{index === room.blocks.length - 1 && roomAt < rooms.length - 1 ? 'To the next room' : 'Move down'}</button>
									<button type="button" class="link-btn" onclick={() => removeBlock(index)}>Remove</button>
								</div>
							</div>
							<BlockEditor bind:this={editors[block.key]} bind:block={() => block, (next) => (room.blocks[index] = next)} {items} {places} {choose} {say} />
						</section>
					</li>
				{/each}
			</ol>
			<Adder last onadd={(kind) => add(kind, room.blocks.length)} />
			<p class="onward">
				{#if rooms[roomAt + 1]}<button type="button" class="btn quiet" onclick={() => go(rooms[roomAt + 1].key)}>Next room: {nameOf(rooms[roomAt + 1])}</button>
				{:else}<button type="button" class="btn quiet" onclick={addRoom}>Add another room</button>
					<button type="button" class="btn quiet" onclick={() => go('credits')}>Go on to credits</button>{/if}
			</p>
		{:else if panel === 'credits'}
			<h2 id="work-title" tabindex="-1">Credits and access</h2>
			<div class="field">
				<label for="credits">Credits</label>
				<textarea id="credits" class="short" rows="4" {@attach fromAction(grow)} bind:value={about.credits} placeholder={'Made by the Harbor Street Families Association.\n\nWith thanks to the Odom and Sayles families.'}></textarea>
				<span class="hint">Who made it, who lent or gave things to it, and who paid for it. Each item already carries its own credit.</span>
			</div>
			<fieldset class="who">
				<legend class="field-label">Who can see it</legend>
				<label class="check"><input type="radio" value="public" bind:group={about.access} /> <span><strong>Anyone.</strong> It appears on the collection’s page once it is published.</span></label>
				{#if data.circles.length}
					<label class="check"><input type="radio" value="circle" bind:group={about.access} /> <span><strong>One circle.</strong> Its members see it when they sign in.</span></label>
				{/if}
				<label class="check"><input type="radio" value="stewards" bind:group={about.access} /> <span><strong>Stewards only.</strong> For work that stays inside.</span></label>
				{#if about.access === 'circle'}
					<select aria-label="Circle" bind:value={about.circle}>
						{#each data.circles as circle (circle.id)}<option value={circle.id}>{circle.name}</option>{/each}
					</select>
				{/if}
			</fieldset>
			<p class="muted">An exhibit never opens an item further than the item itself allows. If someone may not see an item, it is left out for them, along with its caption.</p>
			<div class="field">
				<label for="slug">Address</label>
				<input id="slug" type="text" bind:value={about.slug} maxlength="80" />
				<span class="hint">/c/{data.collectionSlug}/exhibits/{about.slug}{exhibit.status === 'published' && about.slug !== exhibit.slug ? '. Links to the old address will stop working. QR codes will not.' : ''}</span>
			</div>
		{:else if panel === 'walk'}
			<h2 id="work-title" tabindex="-1">A room to walk through</h2>
			<RoomPanel bind:on={about.room} bind:size={about.room_size} bind:sizes things={data.sizes} preview="/desk/exhibits/{exhibit.id}/preview/room" {dirty} saved={exhibit.room === 1} />
		{:else}
			<h2 id="work-title" tabindex="-1">Check and publish</h2>

			{#if undone.length}
				<section>
					<h3>Still to finish</h3>
					<ul class="rows">
						{#each undone as entry, index (index)}
							<li>
								<button type="button" class="link-btn" onclick={() => go(entry.room.key, entry.block ? `#block-${entry.block.key}` : '#room-title')}>{nameOf(entry.room)}{entry.block ? `, ${PART[entry.block.kind].name.toLowerCase()}` : ''}</button>
								<span class="muted">{entry.what}</span>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
			{#if hidden.length}
				<section>
					<h3>What visitors will not see in full</h3>
					<p class="muted">This is not a problem to fix. It is here so that nothing surprises you.</p>
					<ul class="rows">
						{#each hidden as thing, at (at)}<li>{thing.name}<br /><span class="muted">{thing.note}</span></li>{/each}
					</ul>
				</section>
			{/if}

			{#if exhibit.status === 'draft'}
				<form method="POST" action="?/submit" {@attach enhance(keep)}>
					<h3>Before this is published</h3>
					<p class="muted">{data.secondReview ? 'A second steward will look at it before anyone else can see it.' : 'This will publish it at once.'}</p>
					{#each CHECKLIST as question (question.key)}
						<label class="check"><input type="checkbox" name={question.key} /> <span><strong>{question.title}.</strong> {question.text}</span></label>
					{/each}
					<p class="act">
						<button class="btn" disabled={dirty || empty || undone.length > 0}>{data.secondReview ? 'Send for review' : 'Publish'}</button>
						<span class="muted">{empty ? 'There is nothing in it yet.' : undone.length ? 'Finish or remove the parts listed above first.' : dirty ? 'Save your changes first.' : ''}</span>
					</p>
				</form>
			{:else if exhibit.status === 'review'}
				{#if data.secondReview && data.isSubmitter}
					<h3>Waiting for a second steward</h3>
					<p class="muted">Someone other than you needs to look at it and approve it. It is on their Queue. If you change it now, you are still the one who sent it.</p>
					<form method="POST" action="?/unpublish" {@attach enhance(keep)}><button class="btn quiet" disabled={dirty}>Take it back to a draft</button></form>
				{:else}
					<h3>Approve this exhibit?</h3>
					<p class="muted">Walk through the preview first, as a visitor would. If you change anything yourself, someone else will need to approve it.</p>
					<div class="row">
						<Approve revision={exhibit.revision} disabled={dirty} />
						<form method="POST" action="?/unpublish" {@attach enhance(keep)}><button class="btn quiet" disabled={dirty}>Send back to draft</button></form>
					</div>
				{/if}
			{:else}
				<h3>This exhibit is published</h3>
				<p><a href={publicUrl}>{publicUrl}</a></p>
				{#if data.features.places}<p><a href="/desk/places?tab=markers&target=exhibit:{exhibit.id}">Make a QR code for it</a>, for a sign, a label or a card.</p>{/if}
				<form method="POST" action="?/unpublish" {@attach enhance(keep)}>
					<p class="muted">Taking it down is immediate, and one steward can do it. It becomes a draft again, with everything still in it.</p>
					<button class="btn danger">Take it down</button>
				</form>
			{/if}

			<EmbedPanel path={publicUrl} collection={{ id: exhibit.collection_id, slug: data.collectionSlug }} published={exhibit.status === 'published' && exhibit.access === 'public'} />

			{#if exhibit.status !== 'published'}
				<details class="delete">
					<summary>Delete this exhibit</summary>
					<form method="POST" action="?/remove" {@attach enhance(({ cancel }) => { if (confirm('Delete this exhibit for good? Its items stay in the archive.')) saved = now; else cancel(); })}>
						<p class="muted">The arrangement and the words written for it are lost. The items in it stay in the archive.</p>
						<button class="btn danger">Delete the exhibit</button>
					</form>
				</details>
			{/if}

			{#if data.events.length}
				<details>
					<summary>History</summary>
					<ul class="plain history">
						{#each data.events as event (event.seq)}<li><span class="label">{formatMoment(event.at)}</span> {event.actor_name} · {event.action.replace('exhibit.', '')}</li>{/each}
					</ul>
				</details>
			{/if}
		{/if}
	</div>
</div>

<form method="POST" action="?/save" {@attach enhance(save)} bind:this={saveForm} class={['savebar', { dirty }]}>
	{#each Object.entries(fields) as [name, value] (name)}<input type="hidden" {name} {value} />{/each}
	<p role="status">
		{#if dirty}Not saved yet.{#if hidesOnSave} Saving hides this exhibit until a second steward approves the change.{/if}{:else}Everything is saved.{/if}
	</p>
	{#if dirty}
		<button class="btn quiet" name="then" value="preview">Save and preview</button>
		<button class="btn">Save</button>
	{:else}
		<a class="btn quiet" href="/desk/exhibits/{exhibit.id}/preview">Preview as a visitor</a>
	{/if}
</form>

<p class="visually-hidden" aria-live="polite">{spoken}</p>
<ItemPicker bind:this={picker} address="/desk/exhibits/{exhibit.id}/pick" />

{#snippet cover(accession: string, set: (accession: string) => void, ask: string)}
	{const item = $derived(items.get(accession))}
	<div class="cover">
		{#if accession}
			<span class="cover-art">{#if item?.thumb}<img src="/file/{item.thumb}/desk?size=web" alt="" />{/if}</span>
		{/if}
		<div>
			{#if accession}
				<p>{item?.title ?? accession}</p>
				{#if item?.note}<p class="flag">{item.note}</p>{/if}
			{/if}
			<div class="row">
				<button type="button" class="btn quiet" onclick={async () => { const found = await choosePicture(ask); if (found) set(found); }}>{accession ? 'Choose another' : ask}</button>
				{#if accession}<button type="button" class="btn quiet" onclick={() => set('')}>No picture</button>{/if}
			</div>
		</div>
	</div>
{/snippet}

<style>
	.top {
		align-items: center;
	}
	.top p {
		margin: 0;
	}
	.headline.headline {
		margin: 0.5rem 0 1.75rem;
	}
	.layout {
		display: grid;
		grid-template-columns: 15.5rem minmax(0, 46rem);
		gap: 0 3rem;
		align-items: start;
	}
	.outline {
		position: sticky;
		top: 1rem;
		max-height: calc(100dvh - 7rem);
		overflow-y: auto;
	}
	.outline-toggle {
		display: none;
	}
	.outline .label {
		margin: 1rem 0 0.25rem;
	}
	.step {
		display: flex;
		align-items: baseline;
		gap: 0.6rem;
		width: 100%;
		min-height: 2.75rem;
		padding: 0.6rem 0.75rem;
		font: inherit;
		font-size: 0.98rem;
		line-height: 1.3;
		text-align: left;
		color: var(--ink-2);
		background: none;
		border: 0;
		border-left: 2px solid var(--rule);
		cursor: pointer;
	}
	.step .title {
		flex: 1;
		overflow-wrap: anywhere;
	}
	.step:hover {
		color: var(--ink);
		background: var(--wash);
	}
	.step[aria-current] {
		color: var(--ink);
		border-left-color: var(--accent-text);
		background: var(--wash);
	}
	.add-room {
		margin-bottom: 1rem;
		color: var(--accent-text);
	}
	.flag {
		font-size: 0.85rem;
		color: var(--warn);
	}
	h2 {
		margin-bottom: 1.25rem;
		font-size: 1.75rem;
	}
	h2:focus {
		outline: none;
	}
	h3 {
		margin: 0 0 0.35rem;
	}
	.big {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.45rem;
	}
	.short {
		min-height: 0;
		overflow: hidden;
		resize: none;
	}
	.starts {
		margin-bottom: 2rem;
		padding-bottom: 1.5rem;
		border-bottom: 1px solid var(--rule);
	}
	.starts ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 18rem), 1fr));
		gap: 0 1.5rem;
	}
	.starts button {
		display: grid;
		align-content: start;
		gap: 0.2rem;
		width: 100%;
		height: 100%;
		padding: 0.85rem 0 1rem;
		font: inherit;
		text-align: left;
		color: inherit;
		background: none;
		border: 0;
		border-top: 1px solid var(--rule-2);
		cursor: pointer;
	}
	.starts strong {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 1.2rem;
		font-weight: 400;
	}
	.starts span {
		font-size: 0.93rem;
		line-height: 1.45;
		color: var(--ink-2);
	}
	.starts button:hover strong {
		color: var(--accent-text);
	}
	.looks,
	.who {
		margin: 0 0 1.5rem;
		padding: 0;
		border: 0;
	}
	.looks legend,
	.who legend {
		margin-bottom: 0.4rem;
		font-size: 0.95rem;
		font-weight: 500;
	}
	.looks {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 13rem), 1fr));
		gap: 1rem;
	}
	.looks label {
		display: grid;
		align-content: start;
		gap: 0.5rem;
		padding: 0.4rem;
		border: 1px solid transparent;
		font-size: 0.9rem;
		line-height: 1.4;
		color: var(--ink-2);
		cursor: pointer;
	}
	.looks label:has(:checked) {
		border-color: var(--accent-text);
		box-shadow: inset 0 0 0 1px var(--accent-text);
	}
	.looks label:has(:focus-visible) {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
	}
	.swatch {
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 0.6rem;
		height: 9.5rem;
		padding: 0.9rem;
		overflow: hidden;
		border: 1px solid var(--rule);
	}
	/* The same grounds and inks as the exhibit itself. */
	[data-look='light'] .swatch {
		color: #1b1d1f;
		background: #fbfbf9;
	}
	[data-look='paper'] .swatch {
		color: #211f1a;
		background: #dcd7c9;
	}
	[data-look='dark'] .swatch {
		color: #edebe5;
		background: #17191b;
	}
	.swatch img {
		width: auto;
		max-width: 100%;
		max-height: 5rem;
		align-self: flex-start;
	}
	.pic {
		width: 60%;
		height: 4rem;
		background: currentColor;
		opacity: 0.22;
	}
	.sample {
		font-family: var(--read);
		font-size: 1.1rem;
		line-height: 1.15;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.cover {
		display: flex;
		gap: 1rem;
		align-items: center;
	}
	.cover-art {
		flex: none;
		width: 9rem;
		aspect-ratio: 4 / 3;
		background: var(--wash);
	}
	.cover-art img {
		width: 100%;
		height: 100%;
		object-fit: contain;
	}
	.cover p {
		margin: 0 0 0.5rem;
	}
	.room-head,
	.block-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0 1.5rem;
	}
	.room-head h2 {
		margin: 0;
	}
	.moves {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1.25rem;
	}
	.moves button {
		min-height: 2.75rem;
		font-size: 0.9rem;
		color: var(--ink-2);
	}
	.moves button:disabled {
		opacity: 0.4;
		text-decoration: none;
		cursor: default;
	}
	.room-more {
		margin-bottom: 1.5rem;
	}
	summary {
		display: list-item;
		min-height: 2.75rem;
		padding-block: 0.6rem;
		cursor: pointer;
	}
	.block {
		padding: 0.6rem 1.25rem 1.25rem;
		border: 1px solid var(--rule);
		background: var(--raised);
		scroll-margin: 5rem;
	}
	.block:focus {
		outline: none;
	}
	.block:focus-within {
		border-color: var(--rule-2);
	}
	.block.wrong {
		border-color: var(--warn);
	}
	.block-head {
		margin-bottom: 0.6rem;
	}
	.block-head h3 {
		margin: 0;
		font-family: var(--sans);
		font-size: 1rem;
		font-weight: 500;
	}
	.onward {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
		margin-top: 1.5rem;
	}
	.who select {
		max-width: 20rem;
		margin-top: 0.5rem;
	}
	.work-area section:not(.block, .starts),
	.work-area form {
		margin-bottom: 2rem;
	}
	.rows button {
		min-height: 2.75rem;
		margin-right: 0.75rem;
	}
	.act {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem;
		margin-top: 1rem;
	}
	.history li {
		padding: 0.2rem 0;
		font-size: 0.92rem;
	}
	.savebar {
		position: sticky;
		bottom: 0;
		z-index: 2;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: 0.5rem 0.75rem;
		margin-top: 2.5rem;
		padding: 0.7rem 0;
		background: var(--ground);
		border-top: 1px solid var(--rule);
	}
	.savebar p {
		flex: 1 1 14rem;
		max-width: none;
		margin: 0;
		font-size: 0.92rem;
		color: var(--ink-2);
	}
	.savebar.dirty {
		border-top-color: var(--accent-text);
	}
	.savebar.dirty p {
		color: var(--ink);
	}
	@media (max-width: 60rem) {
		.layout {
			grid-template-columns: minmax(0, 1fr);
		}
		.outline {
			position: static;
			max-height: none;
			margin-bottom: 1.5rem;
		}
		.outline-toggle {
			display: flex;
			justify-content: space-between;
			width: 100%;
			text-align: left;
		}
		.outline-list {
			margin-top: 0.5rem;
		}
		.outline-list.shut {
			display: none;
		}
	}
	@media (max-width: 40rem) {
		.block {
			margin-inline: calc(var(--gutter) * -1);
			padding-inline: var(--gutter);
			border-inline: 0;
		}
		.cover {
			align-items: flex-start;
		}
		.cover-art {
			width: 6rem;
		}
		.savebar p {
			flex-basis: 100%;
		}
		.savebar .btn {
			flex: 1;
		}
	}
</style>
