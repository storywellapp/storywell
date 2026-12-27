<script lang="ts">
	import type { PageProps } from './$types';
	import { invalidateAll } from '$app/navigation';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import ReadHandwriting from '#lib/components/ReadHandwriting.svelte';
	import ReadWords from '#lib/components/ReadWords.svelte';
	import { makeWebCopy } from '#lib/client/intake.ts';
	import { MOST_AT_ONCE } from '#lib/shared/helpers.ts';
	import { formatBytes } from '#lib/shared/dates.ts';
	import { whatItSays } from '#lib/shared/photo.ts';

	let { data }: PageProps = $props();

	// Published items go back for review, so they are not chosen for you.
	const reviewed = $derived(data.active?.second_review === 1);
	const goesBack = (scan: { status: string }) => reviewed && scan.status === 'published';
	const usual = (scan: PageProps['data']['unread'][number]) => !goesBack(scan) && scan.drafted === 0;
	let changed = $state<Record<string, boolean>>({});
	const isChosen = (scan: PageProps['data']['unread'][number]) => changed[scan.id] ?? usual(scan);
	const chosen = $derived(data.unread.filter(isChosen));
	const chosenPages = $derived(chosen.reduce((sum, scan) => sum + (scan.pages ?? 1), 0));

	/** Handwriting that has no draft yet, and that software may read. */
	const byHand = $derived(chosen.filter((scan) => !scan.refused && scan.drafted < (scan.pages ?? 1)));
	const nextByHand = $derived(byHand.slice(0, MOST_AT_ONCE));
	const handPages = $derived(nextByHand.reduce((sum, scan) => sum + (scan.pages ?? 1) - scan.drafted, 0));

	const onPublished = $derived(data.pictures.filter(goesBack));
	let publishedToo = $state(false);
	const toCopy = $derived(publishedToo ? data.pictures : data.pictures.filter((picture) => !goesBack(picture)));
	let sentBack = $state(0);

	let copying = $state(false);
	let stop = $state(false);
	let at = $state(0);
	let total = $state(0);
	let made = $state(0);
	let failed = $state<string[]>([]);
	let finished = $state(false);

	async function copyAll() {
		const list = [...toCopy];
		copying = true;
		stop = finished = false;
		at = made = sentBack = 0;
		total = list.length;
		failed = [];
		for (const picture of list) {
			if (stop) break;
			at++;
			try {
				const copy = await makeWebCopy(picture);
				if (copy.movedToReview) sentBack++;
				if (copy.made) made++;
				else failed.push(`${picture.accession}, ${picture.name}`);
			} catch {
				failed.push(`${picture.accession}, ${picture.name}`);
			}
		}
		copying = false;
		finished = true;
		await invalidateAll();
	}
</script>

<svelte:head><title>Scans · Desk</title></svelte:head>

<div class="page-head"><h1>Scans</h1><HelpLink topic="scans-and-photographs" /></div>
<p class="lede">Make pictures quick to open, and make their words searchable. Your browser does the work{data.help.engine && data.help.engine !== 'browser' ? `, except for handwriting, which goes to ${data.help.name} when you ask for it` : ', and nothing is sent to anyone else'}.</p>

<section class="ledger">
	<div class="margin label">Web copies</div>
	<div class="body">
		{#if finished}
			<p class={['notice', { good: failed.length === 0 }]} role="status">
				{stop ? 'Stopped. ' : ''}{made} {made === 1 ? 'picture is' : 'pictures are'} done.
				{#if failed.length}This browser could not open {failed.length === 1 ? 'one picture' : `${failed.length} pictures`}: {failed.join('; ')}. Save each as a JPEG with other software, and add that copy on its item page.{/if}
				{#if sentBack}{sentBack} {sentBack === 1 ? 'item has' : 'items have'} gone back for review. Another steward can <a href="/desk/items?status=review">approve them together in Items</a>.{/if}
			</p>
		{/if}
		{#if copying}
			<p aria-live="polite">Making copy {at} of {total}</p>
			<progress value={at - 1} max={total} aria-label="Copies made"></progress>
			<p class="label">Keep this page open.</p>
			<button type="button" class="btn quiet" disabled={stop} onclick={() => (stop = true)}>Stop after this one</button>
		{:else if data.pictures.length}
			<p>{data.pictures.length} {data.pictures.length === 1 ? 'picture needs' : 'pictures need'} a copy that is quick to open and carries no location. The originals stay exactly as they are.</p>
			{#if onPublished.length}
				<p>
					{onPublished.length} of them {onPublished.length === 1 ? 'is' : 'are'} on published items. A new copy sends its item back for review, and visitors cannot see the item until a second steward approves it. That steward can approve many at once in Items.
				</p>
				<label class="check"><input type="checkbox" bind:checked={publishedToo} /> <span>Make copies for published items too</span></label>
			{/if}
			<button type="button" class="btn" disabled={toCopy.length === 0} onclick={copyAll}>Make {toCopy.length === 1 ? 'the copy' : `${toCopy.length} copies`}</button>
			<details>
				<summary>See which</summary>
				<ul class="rows">
					{#each data.pictures as picture (picture.id)}
						<li><a href="/desk/items/{picture.item_id}">{picture.title}</a> <span class="label">{picture.accession} · {picture.name} · {formatBytes(picture.size)}{#if picture.location === 1}&#32;· carries a location{/if}{#if picture.status === 'published'}&#32;· Published{/if}</span></li>
					{/each}
				</ul>
			</details>
		{:else if !finished}
			<p class="muted">Every picture is ready for visitors.</p>
		{/if}
	</div>
</section>

{#if data.keptBack.length}
	<section class="ledger" id="kept-back">
		<div class="margin label">Kept back</div>
		<div class="body">
			<p>These files are on published items, and visitors cannot open them. Each one says where it was made, or may do. On the item’s page you can add a copy of a picture, or let visitors have the original if the place is no secret.</p>
			<ul class="rows list">
				{#each data.keptBack as file (file.id)}
					<li><span><a href="/desk/items/{file.item_id}">{file.title}</a> <span class="label">{file.accession} · {file.name} · {whatItSays(file.mime, file.location ?? 2)}</span></span></li>
				{/each}
			</ul>
		</div>
	</section>
{/if}

<section class="ledger">
	<div class="margin label">Words to read</div>
	<div class="body">
		{#if data.unread.length}
			<p>Search cannot find the words in these scans yet. Software can read English print and typewriting. It can also draft a reading of handwriting, which a person then checks.</p>
			{#if reviewed && data.unread.some((scan) => scan.status === 'published')}
				<p>Adding words to a published item sends it back for review, and visitors cannot see it until a second steward approves it. Those are not ticked for you.</p>
			{/if}
			<ReadWords scans={chosen.map((scan) => ({ ...scan, label: scan.accession }))} button={chosenPages ? `Read ${chosenPages} ${chosenPages === 1 ? 'page' : 'pages'}` : 'Read the ones you choose'} ondone={invalidateAll} />
			<div class="hand">
				{#if data.help.engine}
					<ReadHandwriting scans={nextByHand.map((scan) => ({ ...scan, label: scan.accession }))} help={data.help} button={handPages ? `Draft the handwriting on ${handPages} ${handPages === 1 ? 'page' : 'pages'}` : 'Draft the handwriting on the ones you choose'} ondone={invalidateAll} />
					<p class="muted">
						Use the first button for print and typewriting, and the second for writing by hand.
						{data.help.engine === 'browser' ? 'Both happen in your browser.' : `Handwriting goes to ${data.help.name}. This month ${data.help.used} of ${data.help.limit} pages are used.`}
						{#if byHand.length > MOST_AT_ONCE}The second takes the first {MOST_AT_ONCE} scans at a time.{/if}
						<a href="/desk/settings/helpers">Change this</a>
					</p>
				{:else}
					<p class="muted">Reading handwriting is off. <a href="/desk/settings/helpers">Set it up</a></p>
				{/if}
			</div>
			<ul class="rows list">
				{#each data.unread as scan (scan.id)}
					<li>
						<label class="check">
							<input type="checkbox" checked={isChosen(scan)} onchange={(event) => (changed[scan.id] = event.currentTarget.checked)} />
							<span>
								{scan.title}
								<span class="label">{scan.accession} · {scan.name}{#if (scan.pages ?? 1) > 1}&#32;· {scan.pages} pages{/if}{#if scan.read}&#32;· {scan.read} read so far{/if}{#if scan.drafted}&#32;· {scan.drafted === 1 ? 'a handwriting draft' : `${scan.drafted} handwriting drafts`}{/if}{#if data.help.engine && scan.refused}&#32;· not for handwriting software{/if}{#if scan.status === 'published'}&#32;· Published{/if}</span>
							</span>
						</label>
						<a class="type" href="/desk/items/{scan.item_id}/words">Type it out<span class="visually-hidden"> {scan.title}</span></a>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="muted">There are no scans waiting to be read.</p>
		{/if}
	</div>
</section>

<section class="ledger">
	<div class="margin label">Words to check</div>
	<div class="body">
		{#if data.drafts.length}
			<p>These are drafts of handwriting. Visitors cannot see or search them until one of you has checked them against the picture.</p>
			<ul class="rows list">
				{#each data.drafts as item (item.id)}
					<li>
						<span>{item.title} <span class="label">{item.accession} · {item.pages} {item.pages === 1 ? 'page' : 'pages'}, by hand</span></span>
						<a class="type" href="/desk/items/{item.id}/words">Compare<span class="visually-hidden"> {item.title}, handwriting</span></a>
					</li>
				{/each}
			</ul>
		{/if}
		{#if data.unchecked.length}
			<p>Software read these printed pages. Compare them with the picture, correct what is wrong, and mark them as checked. Until then, readers are told they may contain mistakes.</p>
			<ul class="rows list">
				{#each data.unchecked as item (item.id)}
					<li>
						<span>{item.title} <span class="label">{item.accession} · {item.pages} {item.pages === 1 ? 'page' : 'pages'}</span></span>
						<a class="type" href="/desk/items/{item.id}/words">Compare<span class="visually-hidden"> {item.title}</span></a>
					</li>
				{/each}
			</ul>
		{:else if !data.drafts.length}
			<p class="muted">Nothing is waiting to be checked.</p>
		{/if}
	</div>
</section>

<style>
	.lede {
		margin-bottom: 2rem;
	}
	progress {
		display: block;
		width: 100%;
		max-width: 32rem;
		height: 0.4rem;
		margin-bottom: 0.5rem;
		accent-color: var(--accent);
	}
	summary {
		cursor: pointer;
		padding-block: 0.7rem;
	}
	.list {
		margin-top: 1.25rem;
	}
	.list > li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.4rem 0;
	}
	.list .label {
		display: block;
		overflow-wrap: anywhere;
	}
	.hand {
		margin-top: 1rem;
	}
	.hand p {
		margin-top: 0.5rem;
		max-width: 44rem;
	}
	.type {
		flex: none;
		padding-block: 0.7rem;
	}
	.notice {
		margin-bottom: 1rem;
	}
</style>
