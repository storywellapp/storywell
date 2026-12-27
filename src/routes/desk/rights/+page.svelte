<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import ItemThumb from '#lib/components/ItemThumb.svelte';
	import { permissionLabel, purposeLabel } from '#lib/shared/basis.ts';
	import { formatChosenDay, formatDay } from '#lib/shared/dates.ts';
	import { rightsLabel } from '#lib/shared/vocab.ts';

	let { data, form }: PageProps = $props();
	let marked = $state<string[]>([]);
	const all = $derived(marked.length > 0 && marked.length === data.gaps.length);
	const attention = (id: string) => (data.waiting.ending.includes(id) ? 'Ends soon, or has ended' : data.waiting.unanswered.includes(id) ? 'No answer for a month' : '');
</script>

<svelte:head><title>Rights · Desk</title></svelte:head>

<div class="page-head"><h1>Rights</h1><HelpLink topic="things-that-are-not-yours" /></div>
<p class="lede">Why each thing may be shown, what its owner said, and what you have told people who want to use it.</p>
{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}

<section class="ledger" id="owners">
	<div class="margin label">Owners you asked</div>
	<div class="body">
		{#if data.waiting.withoutLetter}<p class="notice">{data.waiting.withoutLetter === 1 ? 'One published item is' : `${data.waiting.withoutLetter} published items are`} marked “The owner said yes”, with no owner written down. {data.waiting.withoutLetter === 1 ? 'Its' : 'Their'} files stay closed until you choose one.</p>{/if}
		<ul class="rows">
			{#each data.permissions as permission (permission.id)}
				<li class="spread">
					<span><a href="/desk/rights/{permission.id}">{permission.owner}</a> {#if attention(permission.id)}<span class="tag warn">{attention(permission.id)}</span>{/if}</span>
					<span class="label">{permissionLabel(permission.state)}{#if permission.state === 'given' && permission.ends_at}, until {formatChosenDay(permission.ends_at)}{/if} · {permission.items} {permission.items === 1 ? 'item' : 'items'}{#if permission.state === 'given' && !permission.letter} · no letter kept{/if}</span>
				</li>
			{:else}
				<li class="muted">Nobody yet. When something belongs to somebody else, write down who, ask them, and keep the answer here.</li>
			{/each}
		</ul>
		<form method="POST" action="?/add" {@attach enhance()} class="row add">
			<input type="hidden" name="collection" value={data.active?.id} />
			<input name="owner" type="text" required maxlength="300" aria-label="Who owns it" placeholder="A person, a newspaper, a library" />
			<button class="btn quiet">Add an owner</button>
		</form>
	</div>
</section>

<section class="ledger" id="gaps">
	<div class="margin label">No reason written down</div>
	<div class="body">
		{#if form && 'given' in form}<p class="notice good">Saved for {form.given} {form.given === 1 ? 'item' : 'items'}.</p>{/if}
		{#if data.gaps.length}
			<p class="muted">{data.waiting.withoutReason === 1 ? 'One published item does' : `${data.waiting.withoutReason} published items do`} not say why {data.waiting.withoutReason === 1 ? 'it' : 'they'} may be here. Nothing is hidden because of this. Mark the ones with the same reason and save them together. For anything that belongs to somebody else, open the item.</p>
			<form method="POST" action="?/reason" {@attach enhance(() => async ({ update }) => { await update({ reset: false }); marked = []; })}>
				<input type="hidden" name="collection" value={data.active?.id} />
				<label class="check"><input type="checkbox" checked={all} onchange={() => (marked = all ? [] : data.gaps.map((gap) => gap.id))} /> <span>Mark all {data.gaps.length} shown here</span></label>
				<ul class="plain gaps">
					{#each data.gaps as gap (gap.id)}
						<li>
							<label><input type="checkbox" name="item" value={gap.id} bind:group={marked} /> <span class="small"><ItemThumb thumb={gap.thumb} title={gap.title} kind="photograph" shape={1} /></span> <span class="visually-hidden">{gap.title}</span></label>
							<span><a href="/desk/items/{gap.id}#why">{gap.title}</a><br /><span class="label">{gap.accession} · {rightsLabel(gap.rights)}{#if gap.source_url} · has a source elsewhere{/if}</span></span>
						</li>
					{/each}
				</ul>
				<div class="row">
					<button class="btn quiet" name="basis" value="ours" disabled={!marked.length}>They are ours</button>
					<button class="btn quiet" name="basis" value="free" disabled={!marked.length}>Nobody needs to be asked</button>
					<button class="btn quiet" name="basis" value="elsewhere" disabled={!marked.length}>We only point to them</button>
				</div>
			</form>
		{:else}
			<p class="muted">Every published item has one.</p>
		{/if}
	</div>
</section>

<section class="ledger" id="given">
	<div class="margin label">What you told people</div>
	<div class="body">
		<ul class="rows">
			{#each data.permits as permit (permit.id)}
				<li class="spread">
					<span>
						<strong>{permit.who || 'Someone'}</strong>{#if permit.purpose}, {purposeLabel(permit.purpose).toLowerCase()}{/if}
						{#if permit.item_id}<br /><a href="/desk/items/{permit.item_id}">{permit.title}</a>{/if}
						{#if permit.request_id}<br /><a class="label" href="/desk/requests/{permit.request_id}">Read the question</a>{/if}
					</span>
					<span class="answer">
						<span class="label">{permit.answer === 'no' ? 'No' : permit.taken_back_at ? 'Taken back' : permit.stands ? 'Yes' : 'Ended'} · {formatDay(permit.given_at)}{#if permit.stands && permit.ends_at} · until {formatChosenDay(permit.ends_at)}{/if}</span>
						{#if permit.stands}
							<details>
								<summary>Take it back</summary>
								<form method="POST" action="?/takeBack" {@attach enhance()}>
									<input type="hidden" name="collection" value={data.active?.id} /><input type="hidden" name="permit" value={permit.id} />
									<p class="muted">Their page will say so, and any files on it close. It does not undo a book that is printed already.</p>
									<button class="btn danger">Take it back</button>
								</form>
							</details>
						{/if}
					</span>
				</li>
			{:else}
				<li class="muted">Nobody has asked to use anything yet. The question is on every item’s page, under “Use this”.</li>
			{/each}
		</ul>
	</div>
</section>

<section class="ledger" id="uses">
	<div class="margin label">Where things were used</div>
	<div class="body">
		<ul class="rows">
			{#each data.uses as use (use.id)}
				<li class="spread">
					<span>{#if use.url}<a href={use.url} rel="noopener noreferrer">{use.title}</a>{:else}{use.title}{/if}{#if use.by_whom}, {use.by_whom}{/if}{#if use.year}, {use.year}{/if}<br /><a class="label" href="/desk/items/{use.item_id}#uses">{use.accession} · {use.item_title}</a></span>
					<form method="POST" action="?/use" {@attach enhance()} class="row">
						<input type="hidden" name="use" value={use.id} />
						{#if use.status === 'review'}{#if use.created_by !== data.me || !data.secondReview}<button class="btn quiet" name="step" value="approve">Approve</button>{:else}<span class="label">Waiting for a second steward</span>{/if}{/if}
						<button class="link-btn" name="step" value="remove" aria-label="Remove {use.title}">Remove</button>
					</form>
				</li>
			{:else}
				<li class="muted">When a book, a film or a class uses something from here, add it on the item’s own page. Visitors can then see where it went.</li>
			{/each}
		</ul>
	</div>
</section>

<style>
	.add {
		margin-top: 1rem;
	}
	.add input[type='text'] {
		flex: 1 1 16rem;
		width: auto;
	}
	.gaps {
		max-height: 30rem;
		margin: 0.75rem 0 1rem;
		overflow: auto;
		border-block: 1px solid var(--rule);
	}
	.gaps li {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 0.9rem;
		align-items: center;
		padding: 0.5rem 0;
	}
	.gaps label {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		min-height: 2.75rem;
	}
	.gaps .small {
		width: 3rem;
	}
	/* The name of the kind has no room on a picture this small. The title is beside it. */
	.gaps .small :global(.face > :not(img, svg)) {
		display: none;
	}
	.answer {
		text-align: right;
	}
	.warn {
		color: var(--warn);
	}
</style>
