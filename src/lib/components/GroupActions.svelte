<script lang="ts">
	// What can be done with a group of chosen items on the Items page.
	import { invalidateAll } from '$app/navigation';
	import { send } from '#lib/client/send.ts';
	import { CHECKLIST } from '#lib/shared/vocab.ts';

	interface Chosen {
		id: string;
		status: string;
		record_access: string;
		revision: number;
	}
	interface Result {
		done: number;
		movedToReview: number;
		skipped: { id: string; accession: string; title: string; why: string }[];
	}
	type Action = 'access' | 'series' | 'submit' | 'approve' | 'return';

	let {
		chosen,
		collectionId,
		secondReview,
		circles,
		seriesList,
		clear,
		keep
	}: {
		chosen: Chosen[];
		collectionId: string;
		secondReview: boolean;
		circles: { id: string; name: string }[];
		seriesList: string[];
		clear: () => void;
		keep: () => Promise<void>;
	} = $props();

	let dialog: HTMLDialogElement;
	let action = $state<Action>('access');
	let answers = $state<Record<string, boolean>>({});
	let series = $state('');
	let note = $state('');
	let record = $state('public');
	let file = $state('public');
	let recordCircles = $state<string[]>([]);
	let fileCircles = $state<string[]>([]);
	let working = $state(false);
	let sent = $state(0);
	let problem = $state('');
	let result = $state<Result | null>(null);
	/** Someone about to publish went to choose who can see the items first. */
	let comingBack = $state(false);

	const things = (n: number) => (n === 1 ? '1 item' : `${n.toLocaleString('en-US')} items`);
	const drafts = $derived(chosen.filter((item) => item.status === 'draft').length);
	const waiting = $derived(chosen.filter((item) => item.status === 'review').length);
	const published = $derived(chosen.filter((item) => item.status === 'published').length);
	const target = $derived(action === 'submit' ? drafts : action === 'approve' || action === 'return' ? waiting : chosen.length);
	const picked = $derived(chosen.filter((item) => (action === 'submit' ? item.status === 'draft' : action === 'approve' || action === 'return' ? item.status === 'review' : true)));
	const hidden = $derived(picked.filter((item) => item.record_access === 'stewards').length);
	const open = $derived(picked.filter((item) => item.record_access === 'public').length);
	const TITLES = $derived<Record<Action, string>>({
		access: `Who can see ${things(target)}`,
		series: `Set the series of ${things(target)}`,
		submit: secondReview ? `Send ${things(target)} for review` : `Publish ${things(target)}`,
		approve: `Approve ${things(target)}`,
		return: `Send ${things(target)} back to draft`
	});
	const ready = $derived(
		action === 'submit'
			? CHECKLIST.every((question) => answers[question.key])
			: action === 'access'
				? (record !== 'circle' || recordCircles.length > 0) && (file !== 'circle' || fileCircles.length > 0)
				: true
	);

	function start(next: Action) {
		action = next;
		comingBack = false;
		answers = {};
		problem = '';
		result = null;
		sent = 0;
		dialog.showModal();
	}

	async function go() {
		working = true;
		problem = '';
		// Kept as they were chosen, because the page may refresh while this runs.
		const going = picked.map(({ id, revision }) => ({ id, revision }));
		const ids = going.map((item) => item.id);
		const total: Result = { done: 0, movedToReview: 0, skipped: [] };
		try {
			for (let i = 0; i < ids.length; i += 100) {
				const part = await send<Result>('/desk/api/items/bulk', {
					collectionId,
					ids: ids.slice(i, i + 100),
					action,
					seen: Object.fromEntries(going.slice(i, i + 100).map((item) => [item.id, item.revision])),
					answers: $state.snapshot(answers),
					series: series.trim(),
					note,
					record,
					file,
					recordCircles: $state.snapshot(recordCircles),
					fileCircles: $state.snapshot(fileCircles)
				});
				total.done += part.done;
				total.movedToReview += part.movedToReview;
				total.skipped.push(...part.skipped);
				sent = Math.min(ids.length, i + 100);
			}
			result = total;
		} catch (error) {
			problem = `${(error as Error).message}${total.done ? ` ${things(total.done)} were done before this.` : ''}`;
		}
		working = false;
		await invalidateAll();
	}

	/** The items have changed since they were chosen, so they are read again before anything is published. */
	async function goOn() {
		working = true;
		await keep();
		working = false;
		result = null;
		comingBack = false;
		action = 'submit';
	}

	/** Choosing who can see things usually comes just before sending them for review, so the group stays chosen. */
	function finish() {
		if (!result) return;
		if (action === 'access' || action === 'series') keep();
		else clear();
	}
</script>

<div class="bar" role="group" aria-label="With the chosen items">
	<p><strong>{things(chosen.length)} chosen</strong> <button class="link-btn" onclick={clear}>Clear</button></p>
	<div class="row">
		<button class="btn quiet" onclick={() => start('access')}>Who can see them</button>
		<button class="btn quiet" onclick={() => start('series')}>Set the series</button>
		{#if waiting}<button class="btn quiet" onclick={() => start('return')}>Send back {waiting === chosen.length ? '' : waiting.toLocaleString('en-US')}</button>{/if}
		{#if drafts}<button class="btn" onclick={() => start('submit')}>{secondReview ? 'Send for review' : 'Publish'}{drafts === chosen.length ? '' : ` (${drafts.toLocaleString('en-US')})`}</button>{/if}
		{#if waiting}<button class="btn" onclick={() => start('approve')}>Approve{waiting === chosen.length ? '' : ` (${waiting.toLocaleString('en-US')})`}</button>{/if}
	</div>
</div>

<dialog bind:this={dialog} aria-labelledby="group-title" oncancel={(event) => working && event.preventDefault()} onclose={finish}>
	<h2 id="group-title">{TITLES[action]}</h2>
	{#if result}
		<div role="status">
			<p>
				{#if result.done === 0}Nothing was changed.{:else}{things(result.done)}
					{action === 'approve' ? 'published' : action === 'submit' ? (secondReview ? 'sent for review' : 'published') : action === 'return' ? 'sent back to draft' : 'changed'}.{/if}
				{#if action === 'submit' && secondReview && result.done}Another steward can now approve them from this page.{/if}
				{#if result.movedToReview}{things(result.movedToReview)} went back for review and left public view until a second steward approves.{/if}
			</p>
			{#if result.skipped.length}
				<p><strong>{things(result.skipped.length)} left alone:</strong></p>
				<ul class="skipped">
					{#each result.skipped.slice(0, 100) as item (item.id)}
						<li><a href="/desk/items/{item.id}">{item.title}</a> <span class="number">{item.accession}</span><br /><span class="muted">{item.why}</span></li>
					{/each}
				</ul>
				{#if result.skipped.length > 100}<p class="muted">And {things(result.skipped.length - 100)} more.</p>{/if}
			{/if}
		</div>
		<div class="row">
			{#if comingBack}<button class="btn" disabled={working} onclick={goOn}>{secondReview ? 'Go on and send them for review' : 'Go on to publish'}</button>{/if}
			<button class={['btn', { quiet: comingBack }]} disabled={working} onclick={() => dialog.close()}>Close</button>
		</div>
	{:else}
		{#if action === 'submit'}
			<p>Your answers are saved with every one of these items. If an answer is not true for one of them, take that one out of the group first.</p>
			{#each CHECKLIST as question (question.key)}
				<label class="check"><input type="checkbox" bind:checked={answers[question.key]} /> <span><strong>{question.title}.</strong> {question.text}</span></label>
			{/each}
		{:else if action === 'approve'}
			<p>You are the second person to look at these. Open any you are unsure about before you approve the group.</p>
		{:else if action === 'return'}
			<div class="field"><label for="group-note">Why <span class="muted">(kept in the history)</span></label><textarea id="group-note" rows="3" bind:value={note}></textarea></div>
		{:else if action === 'series'}
			<div class="field">
				<label for="group-series">Series, album or box</label>
				<input id="group-series" type="text" maxlength="200" list="group-series-list" bind:value={series} />
				<datalist id="group-series-list">{#each seriesList as name}<option value={name}></option>{/each}</datalist>
				<span class="hint">Leave it empty to take them out of their series.</span>
			</div>
		{:else}
			<fieldset>
				<legend>Who can find these records once they are published?</legend>
				{#each [['public', 'Anyone', 'Listed publicly and found in search.'], ['circle', 'Chosen circles', 'Only people in the circles you pick.'], ['stewards', 'Stewards only', 'Hidden from everyone else.']] as [value, title, hint]}
					<label class="check"><input type="radio" name="group-record" {value} bind:group={record} /> <span><strong>{title}.</strong> <span class="muted">{hint}</span></span></label>
				{/each}
				{#if record === 'circle'}{@render circleList('record')}{/if}
			</fieldset>
			<fieldset>
				<legend>Who can open the files and read their text?</legend>
				{#each [['public', 'Anyone', 'Open and downloadable.'], ['circle', 'Chosen circles', 'Others see the record and can ask for access.'], ['stewards', 'Stewards only', 'Others see the record and can ask for access.'], ['none', 'Not online', 'A catalog entry only.']] as [value, title, hint]}
					<label class="check"><input type="radio" name="group-file" {value} bind:group={file} /> <span><strong>{title}.</strong> <span class="muted">{hint}</span></span></label>
				{/each}
				{#if file === 'circle'}{@render circleList('file')}{/if}
			</fieldset>
			<p class="muted">Files never reach further than their record. What a depositor or a narrator agreed to still holds.</p>
		{/if}
		{#if (action === 'submit' && !secondReview) || action === 'approve' || action === 'submit'}
			<p class="notice">
				{#if hidden === picked.length}
					Visitors will not see {picked.length === 1 ? 'it' : 'any of them'} yet, because {picked.length === 1 ? 'it is' : 'they are'} still set to “Stewards only”.
				{:else}
					Once published, anyone can see {open === picked.length ? (picked.length === 1 ? 'this record' : 'all of these records') : `${open.toLocaleString('en-US')} of these records`}.
					{#if hidden}Visitors will not see {things(hidden)}, still set to “Stewards only”.{/if}
				{/if}
				{#if hidden && action === 'submit'}<button type="button" class="link-btn" onclick={() => ((action = 'access'), (comingBack = true))}>Choose who can see them</button>{/if}
			</p>
		{:else if published && secondReview && (action === 'series' || action === 'access')}
			<p class="notice">
				{things(published)} {published === 1 ? 'is' : 'are'} published.
				{action === 'series' ? 'They go back for review and leave public view until a second steward approves.' : 'Any that you open to more people go back for review and leave public view until a second steward approves.'}
			</p>
		{/if}
		{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
		{#if working}<p aria-live="polite" class="label">{sent.toLocaleString('en-US')} of {target.toLocaleString('en-US')}</p><progress value={sent} max={target}></progress>{/if}
		<div class="row foot">
			<button class="btn" disabled={!ready || working} onclick={go}>{working ? 'Working' : action === 'submit' ? (secondReview ? 'Send for review' : 'Publish') : action === 'approve' ? 'Approve and publish' : action === 'return' ? 'Send back' : 'Save'}</button>
			<button class="btn quiet" disabled={working} onclick={() => dialog.close()}>Cancel</button>
		</div>
	{/if}
</dialog>

{#snippet circleList(scope: 'record' | 'file')}
	<div class="circles">
		{#each circles as circle (circle.id)}
			<label class="check">
				{#if scope === 'record'}<input type="checkbox" value={circle.id} bind:group={recordCircles} />{:else}<input type="checkbox" value={circle.id} bind:group={fileCircles} />{/if}
				{circle.name}
			</label>
		{:else}
			<p class="muted"><a href="/desk/people">Make a circle</a> first.</p>
		{/each}
	</div>
{/snippet}

<style>
	.bar {
		position: sticky;
		bottom: 0;
		z-index: 2;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 1.5rem;
		margin-top: 1.5rem;
		padding: 0.75rem 0;
		background: var(--ground);
		border-top: 1px solid var(--ink-3);
	}
	.bar p {
		margin: 0;
	}
	.bar .link-btn {
		min-height: 2.75rem;
		padding-inline: 0.5rem;
	}
	dialog {
		width: min(40rem, calc(100vw - 2rem));
		max-height: calc(100dvh - 2rem);
		overflow-y: auto;
		padding: clamp(1.1rem, 4vw, 2rem);
		color: var(--ink);
		background: var(--ground);
		border: 1px solid var(--rule-2);
		border-radius: var(--r);
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 0.45);
	}
	dialog h2 {
		margin-bottom: 1rem;
	}
	fieldset {
		margin: 0 0 1rem;
		padding: 0;
		border: 0;
	}
	legend {
		padding: 0;
		font-weight: 500;
	}
	.check {
		min-height: 2.75rem;
		align-items: center;
	}
	.check input {
		margin: 0;
	}
	.circles {
		padding-left: 1.8rem;
	}
	.skipped {
		max-height: 16rem;
		overflow-y: auto;
		padding-left: 1.1rem;
	}
	.foot {
		margin-top: 1.25rem;
	}
	progress {
		width: 100%;
		height: 0.35rem;
		accent-color: var(--accent);
	}
	@media (max-width: 44rem) {
		.bar .row {
			width: 100%;
		}
		.bar .btn {
			flex: 1 1 auto;
		}
	}
</style>
