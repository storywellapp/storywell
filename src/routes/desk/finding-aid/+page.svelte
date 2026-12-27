<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import { GUIDE_PARTS } from '#lib/shared/finding-aid.js';

	let { data, form }: PageProps = $props();
	const keep = () => ({ update }: { update: (options: { reset: boolean }) => Promise<void> }) => update({ reset: false });
	const groups = [...new Set(GUIDE_PARTS.map((part) => part.group))].map((label) => ({ label, parts: GUIDE_PARTS.filter((part) => part.group === label) }));
	const STATUS: Record<string, string> = { none: 'Not started', draft: 'Draft, only stewards can see it', review: 'Waiting for a second steward', published: 'Published' };
	const filled = (parts: { key: string }[]) => parts.filter((part) => data.words[part.key]).length;

	function put(key: string, words: string) {
		const box = document.getElementById(key) as HTMLInputElement | null;
		if (box) {
			box.value = words;
			box.focus();
		}
	}
</script>

<svelte:head><title>Guide to this collection · Desk</title></svelte:head>

<div class="page-head"><h1>Guide to this collection</h1></div>
<p class="lede">One page that tells a visitor what the collection is, who made it, how much there is and how to use it. Archivists call it a finding aid.</p>

{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{:else if form?.saved}<p class="notice good" role="status">{'movedToReview' in form && form.movedToReview ? 'Saved. The guide is out of public view until a second steward reads the change.' : 'Saved.'}</p>{/if}

<section class="ledger first">
	<div class="margin label">Where it stands</div>
	<div class="body">
		<p><strong>{STATUS[data.status]}.</strong> {#if data.status !== 'none'}<a href="/c/{data.collection.slug}/guide">See the page</a>{/if}</p>
		{#if data.missing.length}
			<p>Still missing for a complete guide: {#each data.missing as part, n (part.key)}{n ? ', ' : ''}<a href="#{part.key}">{part.label.toLowerCase()}</a>{/each}. You can publish without {data.missing.length === 1 ? 'it' : 'them'} and add {data.missing.length === 1 ? 'it' : 'them'} later.</p>
			{#if data.missing.some((part) => part.key === 'dates')}<p class="muted">Until there are dates, the file for other archives’ programs says “undated”.</p>{/if}
		{:else}
			<p>All ten parts that archivists ask for are here.</p>
		{/if}
		{#if data.status !== 'none'}
			<div class="row">
				{#if data.status === 'draft'}
					<form method="POST" action="?/submit" {@attach enhance()}><input type="hidden" name="collection" value={data.collection.id} /><button class="btn">{data.secondReview ? 'Send for review' : 'Publish the guide'}</button></form>
				{:else}
					{#if data.status === 'review' && !data.isSubmitter}
						<!-- An ordinary form, so if the words changed the page comes back with the new ones. -->
						<form method="POST" action="?/approve"><input type="hidden" name="collection" value={data.collection.id} /><input type="hidden" name="seen" value={data.revision} /><button class="btn">Approve and publish</button></form>
					{/if}
					<form method="POST" action="?/unpublish" {@attach enhance()}><input type="hidden" name="collection" value={data.collection.id} /><button class="btn quiet">{data.status === 'review' ? 'Back to draft' : 'Take it down'}</button></form>
				{/if}
			</div>
		{/if}
	</div>
</section>

<form method="POST" action="?/save" {@attach enhance(keep)}>
	<input type="hidden" name="collection" value={data.collection.id} />
	{#each groups as group, index (group.label)}
		<section class="ledger">
			<div class="margin label">{group.label}</div>
			<div class="body fields">
				<details open={index === 0}>
					<summary>{index === 0 ? 'Fill in what you can' : `${filled(group.parts)} of ${group.parts.length} filled in, all optional`}</summary>
					{#each group.parts as part (part.key)}
						<div class="field">
							<label for={part.key}>{part.label}</label>
							{#if part.rows === 1}
								<input id={part.key} name={part.key} type="text" value={data.words[part.key]} maxlength={part.limit} placeholder={data.defaults[part.key] ?? ''} />
							{:else}
								<textarea id={part.key} name={part.key} rows={part.rows} maxlength={part.limit} placeholder={data.defaults[part.key] ?? ''}>{data.words[part.key]}</textarea>
							{/if}
							<span class="hint">{part.help}</span>
							{#if data.hints[part.key] && !data.words[part.key]}
								<button type="button" class="link-btn use" onclick={() => put(part.key, data.hints[part.key])}>From the items here: {data.hints[part.key]}. Put this in the box</button>
							{/if}
						</div>
						{#if part.key === 'creator'}
							<div class="field short">
								<label for="creator_kind">That is</label>
								<select id="creator_kind" name="creator_kind" value={data.words.creator_kind}>
									<option value="">Not sure, or several</option>
									<option value="person">One person</option>
									<option value="family">A family</option>
									<option value="group">An organization or group</option>
								</select>
							</div>
						{/if}
					{/each}
				</details>
			</div>
		</section>
	{/each}
	<div class="save">
		<button class="btn">Save the guide</button>
		{#if data.status === 'published' && data.secondReview}<p class="muted hint">A change to a published guide needs a second steward, so the page is hidden until someone approves.</p>{/if}
	</div>
</form>

<section class="ledger" id="series">
	<div class="margin label">Series</div>
	<div class="body fields">
		<p class="muted">A series is the group you name in “Part of” on an item. Here you can say what each one holds. Items appear under their series by themselves.</p>
		{#each data.series as one (one.slug)}
			<details class="series">
				<summary>{one.name} <span class="muted">{one.n === 1 ? '1 item' : `${one.n} items`}{one.description ? '' : ', not described yet'}</span></summary>
				<form method="POST" action="?/series" {@attach enhance(keep)}>
					<input type="hidden" name="collection" value={data.collection.id} />
					<input type="hidden" name="name" value={one.name} />
					<div class="field"><label for="d-{one.slug}">What is in it</label><textarea id="d-{one.slug}" name="description" rows="3" maxlength="8000">{one.description}</textarea></div>
					<div class="pair">
						<div class="field"><label for="t-{one.slug}">Dates</label><input id="t-{one.slug}" name="dates" type="text" value={one.dates} maxlength="120" placeholder="1893-1910" /></div>
						<div class="field"><label for="e-{one.slug}">How much there is</label><input id="e-{one.slug}" name="extent" type="text" value={one.extent} maxlength="300" placeholder="14 letters" /></div>
					</div>
					<label class="check"><input type="checkbox" name="named" checked={one.named} /> <span>Name this series in the guide even while nothing in it is open. Leave this off if the name alone would say too much.</span></label>
					<button class="btn quiet">Save {one.name}</button>
				</form>
			</details>
		{:else}
			<p class="muted">No item names a series yet.</p>
		{/each}
	</div>
</section>

<style>
	.fields {
		max-width: 44rem;
	}
	summary {
		min-height: 2.75rem;
		padding-block: 0.6rem;
		cursor: pointer;
		text-decoration: underline;
		text-decoration-color: var(--rule-2);
		text-underline-offset: 0.18em;
	}
	.series {
		border-top: 1px solid var(--rule);
	}
	.series form {
		padding-bottom: 1.25rem;
	}
	.short {
		max-width: 18rem;
	}
	.use {
		min-height: 2.5rem;
		font-size: 0.93rem;
		text-align: left;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
	}
	.save {
		position: sticky;
		bottom: 0;
		z-index: 1;
		padding-block: 0.9rem;
		background: var(--ground);
		border-top: 1px solid var(--rule);
	}
	.save p {
		margin: 0.4rem 0 0;
	}
</style>
