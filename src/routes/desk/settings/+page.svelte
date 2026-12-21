<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '$app/forms';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { readFeatures } from '#lib/shared/features.ts';

	let { data, form }: PageProps = $props();
	const features = $derived(readFeatures(data.collection?.features));
	const keep = () => ({ update }: { update: (options: { reset: boolean }) => Promise<void> }) => update({ reset: false });
</script>

<svelte:head><title>Settings · Desk</title></svelte:head>

<div class="page-head"><h1>Settings</h1><HelpLink topic="before-you-start" /></div>

{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{:else if form?.saved}<p class="notice good" role="status">Saved.</p>{/if}
{#if form?.link}
	<div class="made">
		<p class="muted">Send this to the collection’s first steward.</p>
		<CopyLink value={form.link} />
	</div>
{/if}

{#if data.collection}
	<section class="ledger first" id="collection">
		<div class="margin label">This collection</div>
		<div class="body fields">
			<form method="POST" action="?/collection" use:enhance={keep}>
				<input type="hidden" name="collection" value={data.collection.id} />
				<div class="field"><label for="title">Title</label><input id="title" name="title" type="text" value={data.collection.title} required /></div>
				<div class="field"><label for="summary">One-line summary</label><input id="summary" name="summary" type="text" value={data.collection.summary} /></div>
				<div class="field"><label for="statement">What this collection is</label><textarea id="statement" name="statement" rows="5">{data.collection.statement}</textarea></div>
				<div class="field"><label for="language_note">A note on language</label><textarea id="language_note" name="language_note" rows="3">{data.collection.language_note}</textarea><span class="hint">Tell readers how you handle harmful words in old records.</span></div>
				<label class="check"><input type="checkbox" name="listed" checked={data.collection.listed === 1} /> <span>Show this collection on the home page.</span></label>
				<label class="check"><input type="checkbox" name="second_review" checked={data.collection.second_review === 1} /> <span>Publishing takes two stewards. Turn this off only if there is one steward. The change is recorded.</span></label>
				<fieldset class="parts">
					<legend class="field-label">Parts this collection uses</legend>
					<label class="check"><input type="checkbox" name="stories" checked={features.stories} /> <span><strong>Stories.</strong> Pages that lead readers through items, quotes and places.</span></label>
					<label class="check"><input type="checkbox" name="places" checked={features.places} /> <span><strong>Places and tours.</strong> Sites on a map, walking tours, and QR codes for signs.</span></label>
				</fieldset>
				<p><button class="btn quiet">Save collection</button></p>
			</form>
		</div>
	</section>

	<section class="ledger" id="transcripts">
		<div class="margin label">Transcripts</div>
		<div class="body fields">
			<form method="POST" action="?/transcripts" use:enhance={keep}>
				<input type="hidden" name="collection" value={data.collection.id} />
				<label class="check"><input type="checkbox" name="machine_transcripts" checked={data.collection.machine_transcripts === 1} /> <span><strong>Let software write first drafts of interview transcripts.</strong> This is off unless you turn it on, and the change is recorded.</span></label>
				<div class="muted small explain">
					<p>When a steward asks for a draft, the sound of that interview is sent to speech recognition run by Cloudflare, in the same Cloudflare account that stores this archive. It comes back as text for a person to correct.</p>
					<p>
						Cloudflare says it does not keep the sound or the words after the answer is sent, and does not train AI with them. You can read this for yourself in
						<a href="https://developers.cloudflare.com/workers-ai/platform/data-usage/" rel="noreferrer">what Cloudflare says about data</a>.
					</p>
					<p>Even when this is on, nothing is sent unless that narrator has said yes and a steward presses the button. Parts a narrator has marked private are never sent. Visitors cannot read or search a draft until a steward has checked it.</p>
				</div>
				<p><button class="btn quiet">Save</button></p>
			</form>
		</div>
	</section>

	<section class="ledger" id="charter">
		<div class="margin label">How it is run</div>
		<div class="body fields">
			<p class="muted">Write these down before you publish anything. They appear on the collection’s public About page, so the community can hold the stewards to them.</p>
			<form method="POST" action="?/charter" use:enhance={keep}>
				<input type="hidden" name="collection" value={data.collection.id} />
				<div class="field"><label for="answers_to">Who the stewards answer to</label><textarea id="answers_to" name="answers_to" rows="2">{data.collection.answers_to}</textarea><span class="hint">For example: the descendants’ coalition, at its monthly meeting.</span></div>
				<div class="field"><label for="collects">What we collect</label><textarea id="collects" name="collects" rows="3">{data.collection.collects}</textarea></div>
				<div class="field"><label for="declines">What we do not collect</label><textarea id="declines" name="declines" rows="3">{data.collection.declines}</textarea><span class="hint">Saying no is part of care. For example: photographs of the dead, or records that name living people without their consent.</span></div>
				<div class="field"><label for="decides">How we decide</label><textarea id="decides" name="decides" rows="4">{data.collection.decides}</textarea><span class="hint">Who decides what is published or removed, and how you settle disagreements.</span></div>
				<p><button class="btn quiet">Save</button></p>
			</form>
			{#if data.collection.guide_dismissed}
				<form method="POST" action="?/showGuide" use:enhance={keep}>
					<input type="hidden" name="collection" value={data.collection.id} />
					<button class="link-btn">Show the getting-started list again</button>
				</form>
			{/if}
		</div>
	</section>

	<section class="ledger" id="agreement">
		<div class="margin label">Deposit agreement</div>
		<div class="body fields">
			<form method="POST" action="?/agreement" use:enhance={keep}>
				<input type="hidden" name="collection" value={data.collection.id} />
				<p class="muted">Version {data.agreement?.version}. Saving makes a new version. Past deposits keep the version they agreed to. This is a starting point, not legal advice.</p>
				<div class="field"><label for="body" class="visually-hidden">Agreement</label><textarea id="body" name="body" rows="14">{data.agreement?.body}</textarea></div>
				<button class="btn quiet">Save as a new version</button>
			</form>
		</div>
	</section>
{/if}

{#if data.isOwner}
	<section class="ledger">
		<div class="margin label">The whole archive</div>
		<div class="body fields">
			<form method="POST" action="?/site" use:enhance={keep}>
				<div class="field"><label for="name">Name</label><input id="name" name="name" type="text" value={data.site.name} required /></div>
				<div class="field"><label for="tagline">One line about it</label><input id="tagline" name="tagline" type="text" value={data.site.tagline} /></div>
				<div class="field"><label for="contact">Public contact <span class="muted">(optional)</span></label><input id="contact" name="contact" type="text" value={data.site.contact} /></div>
				<div class="field"><label for="accent">Accent color</label><input id="accent" name="accent" type="text" value={data.site.accent} pattern="#[0-9a-fA-F]{'{6}'}" /><span class="hint">A hex color, such as #a63d2f.</span></div>
				<label class="check"><input type="checkbox" name="ai_crawlers" checked={data.site.aiCrawlers} /> <span>Let AI companies’ crawlers read public pages. Off by default. Respectful crawlers honor this; others can ignore it.</span></label>
				<p><button class="btn quiet">Save</button></p>
			</form>
		</div>
	</section>

	<section class="ledger">
		<div class="margin label">New collection</div>
		<div class="body fields">
			<form method="POST" action="?/newCollection" use:enhance>
				<div class="field"><label for="new-title">Title</label><input id="new-title" name="title" type="text" required /></div>
				<div class="field"><label for="prefix">Number prefix <span class="muted">(optional)</span></label><input id="prefix" name="prefix" type="text" maxlength="6" /><span class="hint">Items are numbered like HS-0001. Leave blank to choose from the title.</span></div>
				<label class="check"><input type="checkbox" name="self_steward" /> <span>I will be a steward of this collection. Leave this off if you are setting it up for others: you will get a link to send to its first steward, and you will not be able to see inside it.</span></label>
				<p><button class="btn quiet">Make the collection</button></p>
			</form>
			{#each data.orphans as orphan (orphan.id)}
				<form method="POST" action="?/inviteSteward" use:enhance class="spread orphan">
					<input type="hidden" name="id" value={orphan.id} />
					<span>{orphan.title} <span class="label">no steward yet</span></span>
					<button class="link-btn">New invitation</button>
				</form>
			{/each}
		</div>
	</section>
{/if}

<style>
	.first {
		margin-top: 1rem;
	}
	.parts {
		margin: 1.25rem 0 0.5rem;
		padding: 0;
		border: 0;
	}
	.parts legend {
		margin-bottom: 0.35rem;
	}
	.explain {
		margin: 0.25rem 0 0.75rem 1.9rem;
	}
	.explain p {
		margin: 0 0 0.5rem;
	}
	.fields {
		max-width: 44rem;
	}
	.notice {
		margin-block: 0.75rem;
	}
	.made {
		max-width: 44rem;
	}
	.orphan {
		margin-top: 0.75rem;
	}
</style>
