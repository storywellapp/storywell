<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import { confirmFirst } from '#lib/client/confirm.ts';
	import Approve from '#lib/components/Approve.svelte';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import NoteForm from '#lib/components/NoteForm.svelte';
	import { formatDay, formatMoment } from '#lib/shared/dates.ts';
	import { GATHERING_KINDS, NOTE_KINDS, noteWords, timeToDay, WIDEST_WORDS, WIDTH, type NoteAudience, type Widest } from '#lib/shared/gatherings.ts';
	import { CHECKLIST, kindLabel } from '#lib/shared/vocab.ts';

	let { data, form }: PageProps = $props();
	const row = $derived(data.gathering);
	const STATUS: Record<string, string> = { draft: 'Draft', review: 'Waiting for review', published: 'Published' };

	// svelte-ignore state_referenced_locally
	let access = $state(data.gathering.access);
	// svelte-ignore state_referenced_locally
	let circle = $state(data.gathering.circle_id ?? '');
	$effect(() => {
		access = data.gathering.access;
		circle = data.gathering.circle_id ?? '';
	});

	const group = $derived(data.circles.find((one) => one.id === row.circle_id)?.name ?? null);
	const PAGE_FOR = $derived({ public: 'Anyone, with the page', circle: `Everyone who can see the page: ${group}`, stewards: 'Everyone who can see the page: stewards' }[row.access]);
	const address = $derived(`/c/${data.collectionSlug}/gatherings/${row.slug}`);
	const at = (place: string) => (form as { at?: string } | null)?.at === place;
	const problem = $derived((form as { problem?: string } | null)?.problem ?? '');
	const says = $derived(form as { saved?: boolean; movedToReview?: boolean; open?: number; noted?: boolean; waiting?: boolean; kept?: boolean; declined?: boolean; itemsAdded?: { added: number; missing: number }; link?: { address: string; ends_at: number; qr: { size: number; d: string } } } | null);

	let editing = $state<string | null>(null);
	let confirmProblem = $state('');
	const keep = () => ({ update }: { update: (options: { reset: boolean }) => Promise<void> }) => update({ reset: false });
	const noteFor = (value: NoteAudience) => (value === 'open' ? (row.access === 'public' ? 'Anyone' : row.access === 'circle' ? (group ?? 'The group') : 'Stewards') : value === 'group' ? (group ?? 'The group') : 'Stewards');
	const ITEM_FOR: Record<string, string> = { public: 'Anyone', circle: 'A circle', stewards: 'Stewards' };
	/** The widest first, so that what a person allowed is what is chosen. */
	const choices = (widest: Widest): Widest[] => (['open', 'group', 'stewards'] as Widest[]).filter((value) => WIDTH[value] <= WIDTH[widest] && (value !== 'group' || group) && (value !== 'open' || !data.waits));
</script>

<svelte:head><title>{row.title} · Gatherings · Desk</title></svelte:head>
<datalist id="topics">{#each data.topics as topic (topic)}<option value={topic}></option>{/each}</datalist>
<datalist id="series-list">{#each data.series as name (name)}<option value={name}></option>{/each}</datalist>

<div class="screen">
	<div class="spread top">
		<p class="number"><a href="/desk/gatherings">Gatherings</a> · {STATUS[row.status]}</p>
		<div class="row">
			<HelpLink topic="work-happening-now" />
			<a class="btn quiet" href={address}>{row.status === 'published' ? 'Open the page' : 'Preview'}</a>
		</div>
	</div>
	<h1>{row.title}</h1>

	{#if problem && !(form as { at?: string }).at}<p class="notice" role="alert">{problem}</p>{/if}
	{#if says?.movedToReview}<p class="notice">This page has gone back for review, and it is hidden until a second steward approves the change.</p>{:else if says?.saved}<p class="notice good" role="status">Saved.</p>{/if}
	{#if says?.open}<p class="notice">{says.open} {says.open === 1 ? 'item from this gathering is' : 'items from this gathering are'} public already. The day you chose holds back what is not public yet. To hide {says.open === 1 ? 'that one' : 'those'}, open {says.open === 1 ? 'it' : 'each'} below and take it down.</p>{/if}

	{#if data.sent.length}
		<section class="ledger" id="sent">
			<div class="margin label">New from people who were there</div>
			<div class="body">
				{#if at('sent') && problem}<p class="notice" role="alert">{problem}</p>{/if}
				<p class="muted">Nobody else sees any of this until you decide. You can show it to fewer people than they allowed, and never to more.</p>
				{#each data.sent as one (one.id)}
					<article class="sent">
						<h2 class="h3">{one.name || 'No name given'}</h2>
						<p class="label">{formatMoment(one.created_at)}. May be seen by: {WIDEST_WORDS[one.widest].toLowerCase()}.</p>
						{#each one.notes as note (note.id)}
							<blockquote><span class="label">{noteWords(note.kind).title}</span><p>{note.body}</p></blockquote>
						{/each}
						{#if one.items.length}
							<ul class="plain pictures">
								{#each one.items as item (item.id)}
									<li><a href="/desk/items/{item.id}">{#if item.thumb}<img src="/file/{item.thumb}/thumb" alt="" loading="lazy" />{:else}<span class="blank"><Icon name={item.mime?.startsWith('audio/') ? 'voice' : 'scan'} size={28} /></span>{/if}<span>{item.title}</span></a></li>
								{/each}
							</ul>
							<p class="muted">Open each one first. On its page you can cover faces, write what it shows and play a recording.</p>
						{/if}
						<form method="POST" action="?/keep" {@attach enhance()}>
							<input type="hidden" name="contribution" value={one.id} />
							<div class="field">
								<label for="audience-{one.id}">Who may see it</label>
								<select id="audience-{one.id}" name="audience">
									{#each choices(one.widest) as value (value)}<option {value}>{value === 'group' ? `Only ${group}` : WIDEST_WORDS[value]}</option>{/each}
								</select>
								{#if one.widest === 'open' && data.waits}<span class="hint">They said anyone may see it. This gathering stays off the public site for now, so keep it for {group ?? 'stewards'} today and open it later.</span>{/if}
							</div>
							<fieldset class="four">
								<legend class="field-label">Unless it is for stewards only, check these</legend>
								{#each CHECKLIST as question (question.key)}<label class="check"><input type="checkbox" name={question.key} /> <span><strong>{question.title}.</strong> {question.text}</span></label>{/each}
							</fieldset>
							{#if at(one.id) && problem}<p class="notice" role="alert">{problem}</p>{/if}
							<button class="btn">Keep it</button>
						</form>
						<details>
							<summary>Do not keep it</summary>
							<form method="POST" action="?/decline" {@attach enhance(({ cancel }) => { if (!confirm('Delete everything this person sent?')) cancel(); })}>
								<input type="hidden" name="contribution" value={one.id} />
								<p class="muted">Their notes and files are deleted for good.</p>
								<button class="btn danger">Delete what they sent</button>
							</form>
						</details>
					</article>
				{/each}
			</div>
		</section>
	{/if}

	<section class="ledger" id="notes">
		<div class="margin label">What people took away</div>
		<div class="body">
			{#if at('notes') && problem}<p class="notice" role="alert">{problem}</p>{/if}
			{#if at('notes') && says?.noted}<p class="notice good" role="status">{says.waiting ? 'Saved. A second steward reads it before anyone else can see it.' : 'Saved.'}</p>{/if}
			<NoteForm {group} pageFor={PAGE_FOR} />
			{#each NOTE_KINDS as kind (kind.key)}
				{const list = $derived(data.notes.filter((note) => note.kind === kind.key))}
				{#if list.length}
					<h2 class="h3 kind">{kind.title}</h2>
					<ul class="rows notes">
						{#each list as note (note.id)}
							<li>
								{#if editing === note.id}
									<NoteForm {note} {group} pageFor={PAGE_FOR} widest={data.dealtWith.find((one) => one.id === note.contribution_id)?.widest ?? 'open'} done={() => (editing = null)} />
									<form method="POST" action="?/removeNote" {@attach enhance(({ cancel }) => { if (!confirm('Delete this note?')) cancel(); })}><input type="hidden" name="id" value={note.id} /><button class="btn quiet">Delete the note</button></form>
								{:else}
									<p class="said">{note.body}</p>
									{#if note.outcome}<p class="outcome"><strong>{note.kind === 'question' ? 'Answer:' : 'What came of it:'}</strong> {note.outcome}</p>{/if}
									<p class="label">
										{[note.topic, note.said_by, note.who && `${note.who} does it`, note.due_on, note.settled_at !== null ? (note.kind === 'question' ? 'Answered' : 'Done') : ''].filter(Boolean).join(' · ')}
										<span class="tag">{noteFor(note.access)}</span>
									</p>
									<div class="row">
										<button type="button" class="btn quiet small" onclick={() => (editing = note.id)}>Change<span class="visually-hidden"> the note “{note.body.slice(0, 40)}”</span></button>
										{#if note.status === 'review'}
											{#if note.submitted_by === data.me}<span class="muted">Waiting for a second steward</span>{:else}
												<form method="POST" action="?/approveNote" {@attach enhance()}><input type="hidden" name="id" value={note.id} /><input type="hidden" name="seen" value={note.updated_at} /><button class="btn small">Approve this note</button></form>
												<span class="muted">Written by {note.writer ?? 'someone who has left'}</span>
											{/if}
										{/if}
									</div>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
			{/each}
		</div>
	</section>

	<section class="ledger" id="ask">
		<div class="margin label">Ask the people who were there</div>
		<div class="body">
			<p>Make a page where people can answer the same questions, send pictures and record their voice from a phone. They need no account and no name. Each of them says how far it may go, and can take it back.</p>
			{#if says?.link}
				<div class="made">
					<svg viewBox="-2 -2 {says.link.qr.size + 4} {says.link.qr.size + 4}" role="img" aria-label="QR code for the page" shape-rendering="crispEdges"><rect x="-2" y="-2" width={says.link.qr.size + 4} height={says.link.qr.size + 4} fill="#fff" /><path d={says.link.qr.d} fill="#111" /></svg>
					<div>
						<CopyLink value={says.link.address} hint="This link is shown once. Send it to the group, or print the sheet now. It works until {formatDay(says.link.ends_at)}." />
						<button type="button" class="btn quiet" onclick={() => print()}>Print a sheet for the wall</button>
					</div>
				</div>
			{/if}
			<form method="POST" action="?/link" {@attach enhance()}>
				<div class="field"><label for="words">What do you want to say to them? <span class="muted">(optional)</span></label><textarea id="words" name="words" rows="2" placeholder="Thank you for coming on Thursday. What stayed with you?"></textarea></div>
				<label class="check"><input type="checkbox" name="allow_files" checked /> <span>They can send pictures, films and recordings too.</span></label>
				<div class="field days"><label for="days">Works for how many days</label><input id="days" name="days" type="number" min="1" max="60" value={data.linkDays} /></div>
				{#if !group}<p class="muted">People can choose “only this group” once you have chosen a circle below, under Who sees this.</p>{/if}
				<button class="btn quiet">Make the link</button>
			</form>
			{#if data.links.length}
				<ul class="rows">
					{#each data.links as link (link.id)}
						<li class="spread">
							<span>{link.open ? `Open until ${formatDay(link.ends_at)}` : 'Ended'} · used {link.uses} {link.uses === 1 ? 'time' : 'times'}</span>
							{#if link.open}<form method="POST" action="?/endLink" {@attach enhance()}><input type="hidden" name="id" value={link.id} /><button class="btn quiet small">End it now</button></form>{/if}
						</li>
					{/each}
				</ul>
			{/if}
			{#if data.dealtWith.length}
				<details>
					<summary>What people have sent so far ({data.dealtWith.length})</summary>
					<ul class="rows">
						{#each data.dealtWith as one (one.id)}<li>{one.name || 'No name given'} <span class="label">{formatDay(one.created_at)} · {one.taken_back_at ? 'Taken back by them' : `May be seen by: ${WIDEST_WORDS[one.widest].toLowerCase()}`}</span></li>{/each}
					</ul>
				</details>
			{/if}
		</div>
	</section>

	<section class="ledger" id="items">
		<div class="margin label">Pictures and recordings</div>
		<div class="body">
			{#if at('items') && problem}<p class="notice" role="alert">{problem}</p>{/if}
			{#if at('items') && says?.itemsAdded}<p class="notice good" role="status">{says.itemsAdded.added} added.{#if says.itemsAdded.missing} {says.itemsAdded.missing} not found in this collection.{/if}</p>{/if}
			{#if data.items.length}
				<ul class="rows items">
					{#each data.items as item, index (item.id)}
						<li>
							<a class="face" href="/desk/items/{item.id}" tabindex="-1" aria-hidden="true">{#if item.thumb}<img src="/file/{item.thumb}/thumb" alt="" loading="lazy" />{:else}<Icon name={item.mime?.startsWith('audio/') ? 'voice' : 'scan'} size={24} />{/if}</a>
							<div class="what"><a href="/desk/items/{item.id}">{item.title}</a><span class="label">{item.accession} · {kindLabel(item.kind)} · {STATUS[item.status] ?? 'Taken down'} · {ITEM_FOR[item.record_access]}{item.contribution_id ? ' · sent by someone who was there' : ''}</span></div>
							<div class="row">
								<form method="POST" action="?/moveItem" {@attach enhance()}><input type="hidden" name="item" value={item.id} /><button class="btn quiet small" name="step" value="-1" disabled={index === 0} aria-label="Move {item.title} earlier">↑</button><button class="btn quiet small" name="step" value="1" disabled={index === data.items.length - 1} aria-label="Move {item.title} later">↓</button></form>
								{#if !item.contribution_id}<form method="POST" action="?/removeItem" {@attach enhance()}><input type="hidden" name="item" value={item.id} /><button class="btn quiet small">Take off<span class="visually-hidden"> {item.title}</span></button></form>{/if}
							</div>
						</li>
					{/each}
				</ul>
				<p class="muted">Drafts do not show on the page until they are published.</p>
			{/if}
			<div class="row"><a class="btn quiet" href="/desk/add?gathering={row.id}">Add pictures or recordings</a></div>
			<details>
				<summary>Put items on this page that are in the archive already</summary>
				<form method="POST" action="?/items" {@attach enhance()}>
					<div class="field"><label for="numbers">Their numbers</label><input id="numbers" name="numbers" type="text" placeholder="HS-0004, HS-0005" /></div>
					<button class="btn quiet">Add them</button>
				</form>
			</details>
		</div>
	</section>

	<form method="POST" action="?/save" {@attach enhance(keep)}>
		<section class="ledger" id="details">
			<div class="margin label">What happened</div>
			<div class="body fields">
				<div class="field"><label for="title">What was it?</label><input id="title" name="title" type="text" value={row.title} required /></div>
				<div class="pair">
					<div class="field"><label for="kind">Kind</label><select id="kind" name="kind" value={row.kind}>{#each GATHERING_KINDS as [key, label] (key)}<option value={key}>{label}</option>{/each}</select></div>
					<div class="field"><label for="date_text">When</label><input id="date_text" name="date_text" type="text" value={row.date_text} placeholder="March 4, 2026" /></div>
					<div class="field"><label for="place">Where</label><input id="place" name="place" type="text" value={row.place} /><span class="hint">Everyone who can see the page sees this. “A home in East Point” is enough.</span></div>
					<div class="field"><label for="people_count">How many people came</label><input id="people_count" name="people_count" type="text" inputmode="numeric" value={row.people_count ?? ''} /></div>
				</div>
				<div class="field"><label for="series">Part of</label><input id="series" name="series" type="text" list="series-list" value={row.series} placeholder="Thursday study circle" /><span class="hint">A program or campaign. Everything with the same words here belongs together.</span></div>
				<div class="field"><label for="summary">In one sentence</label><input id="summary" name="summary" type="text" value={row.summary} placeholder="Forty tenants compared their leases and chose three repairs to ask for." /></div>
				<div class="field"><label for="body">The whole story</label><textarea id="body" name="body" rows="8" value={row.body}></textarea><span class="hint">Leave names out unless each person agreed. **Two stars** make words bold, and a line that starts with ## is a heading.</span></div>
				<div class="pair">
					<div class="field"><label for="cover">Cover item <span class="muted">(optional)</span></label><input id="cover" name="cover" type="text" value={data.cover} placeholder="HS-0004" /></div>
					<div class="field"><label for="slug">Address</label><input id="slug" name="slug" type="text" value={row.slug} /></div>
				</div>
			</div>
		</section>

		<section class="ledger" id="who">
			<div class="margin label">Who sees this</div>
			<div class="body fields">
				<div class="field">
					<label for="circle">The group</label>
					<select id="circle" name="circle" bind:value={circle}><option value="">No group yet</option>{#each data.circles as one (one.id)}<option value={one.id}>{one.name} ({one.members} {one.members === 1 ? 'person' : 'people'})</option>{/each}</select>
					<span class="hint">Plans, and who does what by when, are for these people only, even on a public page. <a href="/desk/people#circles">Make a circle, or let another organization in</a>.</span>
				</div>
				<fieldset>
					<legend class="field-label">Who can see the page</legend>
					<label class="check"><input type="radio" name="access" value="stewards" bind:group={access} /> <span>Stewards only</span></label>
					<label class="check"><input type="radio" name="access" value="circle" bind:group={access} disabled={!circle} /> <span>The group</span></label>
					<label class="check"><input type="radio" name="access" value="public" bind:group={access} /> <span>Anyone</span></label>
				</fieldset>
				<div class="field"><label for="wait_until">Keep it off the public site until <span class="muted">(optional)</span></label><input id="wait_until" name="wait_until" type="date" value={timeToDay(row.wait_until)} /><span class="hint">Before that day nobody can make this page, or anything on it, public. Nothing opens by itself on the day.</span></div>
				<button class="btn">Save</button>
			</div>
		</section>
	</form>

	<section class="ledger" id="publish">
		<div class="margin label">Publishing</div>
		<div class="body fields">
			{#if at('publish') && problem}<p class="notice" role="alert">{problem}</p>{/if}
			{#if data.blocked}
				<h2 class="h3">Not yet</h2>
				<p>{data.blocked}</p>
			{:else if row.status === 'draft'}
				<form method="POST" action="?/submit" {@attach enhance()}>
					<h2 class="h3">Before {row.access === 'public' ? 'anyone' : row.access === 'circle' ? group : 'every steward'} can see it</h2>
					{#each CHECKLIST as question (question.key)}<label class="check"><input type="checkbox" name={question.key} /> <span><strong>{question.title}.</strong> {question.text}</span></label>{/each}
					<p class="muted">Think of the people in the pictures, too. Could an employer, a landlord, the police or an immigration officer use this page against somebody? <a href="/desk/guide#keeping-people-safe">What to look for</a></p>
					<button class="btn">{data.secondReview ? 'Send for review' : 'Publish'}</button>
				</form>
			{:else if row.status === 'review'}
				{#if data.secondReview && row.submitted_by === data.me}
					<h2 class="h3">Waiting for a second steward</h2>
					<p class="muted">Someone other than the person who sent this needs to approve it.</p>
				{:else}
					<h2 class="h3">Approve this page?</h2>
					<p class="muted">Read it through on the preview, with all its notes.</p>
					<div class="row"><Approve revision={row.revision} /><form method="POST" action="?/unpublish" {@attach enhance()}><button class="btn quiet">Send back to draft</button></form></div>
				{/if}
			{:else}
				<form method="POST" action="?/unpublish" {@attach enhance()}><p class="muted">Taking it down is immediate, and one steward can do it.</p><button class="btn danger">Take it down</button></form>
			{/if}
			{#if row.status !== 'published'}
				<details>
					<summary>Delete this page</summary>
					{#if confirmProblem}<p class="notice" role="alert">{confirmProblem}</p>{/if}
					<form method="POST" action="?/remove" {@attach enhance(confirmFirst((message) => (confirmProblem = message)))}>
						<p class="muted">The page and its notes are deleted, with everything people sent that was never published. Your own items stay in the archive.</p>
						<button class="btn danger">Delete it for good</button>
					</form>
				</details>
			{/if}
		</div>
	</section>

	{#if data.events.length}
		<section class="ledger">
			<div class="margin label">History</div>
			<div class="body">
				<ul class="plain history">{#each data.events as event (event.seq)}<li><span class="label">{formatMoment(event.at)}</span> {event.actor_name} · {event.action.replace('gathering.', '').replaceAll('_', ' ')}</li>{/each}</ul>
			</div>
		</section>
	{/if}
</div>

{#if says?.link}
	<div class="wall" aria-hidden="true">
		<p class="for">{row.title}</p>
		<p class="what">Were you here? Tell us what stayed with you.</p>
		<svg viewBox="-2 -2 {says.link.qr.size + 4} {says.link.qr.size + 4}" shape-rendering="crispEdges"><path d={says.link.qr.d} fill="#111" /></svg>
		<p>Point your phone’s camera at the square. Write a few words, or send a picture or your voice.</p>
		<p>You do not need an account, and you do not have to give a name. You say who may see it, and you can take it back.</p>
		<p class="until">Open until {formatDay(says.link.ends_at)}</p>
	</div>
{/if}

<style>
	.top {
		align-items: center;
	}
	.top a:not(.btn) {
		color: inherit;
	}
	h1 {
		margin-bottom: 1.5rem;
	}
	.h3 {
		font-size: 1.2rem;
		margin: 0 0 0.4rem;
	}
	.kind {
		margin-top: 2rem;
	}
	.sent {
		padding: 1.25rem;
		margin-top: 1rem;
		background: var(--wash);
		border-radius: var(--r);
	}
	.sent blockquote {
		margin: 0.9rem 0;
		padding: 0;
		border: 0;
	}
	.sent blockquote p,
	.said {
		margin: 0.15rem 0;
		white-space: pre-line;
		overflow-wrap: anywhere;
	}
	.said {
		font-size: 1.05rem;
	}
	.outcome {
		margin: 0.4rem 0;
	}
	.pictures {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr));
		gap: 0.8rem;
		margin: 1rem 0;
	}
	.pictures a {
		display: grid;
		gap: 0.35rem;
		font-size: 0.9rem;
	}
	.pictures img,
	.blank {
		display: grid;
		place-items: center;
		width: 100%;
		aspect-ratio: 4 / 3;
		object-fit: cover;
		background: var(--raised);
	}
	.four {
		display: grid;
		gap: 0.6rem;
		margin: 1.25rem 0;
		padding: 0;
		border: 0;
	}
	.sent .notice {
		background: var(--raised);
	}
	.sent details {
		margin-top: 1rem;
	}
	.notes li {
		display: grid;
		gap: 0.35rem;
		padding-block: 0.9rem;
	}
	.notes li p {
		margin: 0;
	}
	.items li {
		display: grid;
		grid-template-columns: 4rem minmax(0, 1fr) auto;
		align-items: center;
		gap: 0.9rem;
	}
	.face {
		display: grid;
		place-items: center;
		width: 4rem;
		height: 3.2rem;
		background: var(--wash);
	}
	.face img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.what {
		display: grid;
	}
	@media (max-width: 36rem) {
		.items li {
			grid-template-columns: 4rem minmax(0, 1fr);
		}
		.items li .row {
			grid-column: 2;
		}
	}
	.small {
		min-height: 2.3rem;
		padding: 0.3rem 0.8rem;
	}
	.days input {
		max-width: 7rem;
	}
	.made {
		display: grid;
		grid-template-columns: 9rem minmax(0, 1fr);
		gap: 1.25rem;
		align-items: center;
		margin: 1rem 0 1.5rem;
	}
	.made svg {
		width: 100%;
	}
	@media (max-width: 36rem) {
		.made {
			grid-template-columns: 1fr;
		}
		.made svg {
			max-width: 12rem;
		}
	}
	.pair {
		display: grid;
		align-items: start;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: 0 1rem;
	}
	.history li {
		padding: 0.25rem 0;
	}
	.wall {
		display: none;
	}
	@media print {
		.screen {
			display: none;
		}
		.wall {
			display: grid;
			justify-items: center;
			gap: 0.8rem;
			max-width: 34rem;
			margin: 0 auto;
			text-align: center;
			color: #111;
			font-size: 1.15rem;
		}
		.wall p {
			margin: 0;
		}
		.wall svg {
			width: 60%;
		}
		.for {
			font-size: 1.2rem;
		}
		.what {
			font-size: 2.2rem;
			font-weight: 700;
			line-height: 1.1;
		}
		.until {
			color: #444;
		}
	}
</style>
