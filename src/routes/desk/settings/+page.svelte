<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import EmbedSites from '#lib/components/EmbedSites.svelte';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import ExampleText from '#lib/components/ExampleText.svelte';
	import OwnFields from '#lib/components/OwnFields.svelte';
	import StartingChoice from '#lib/components/StartingChoice.svelte';
	import { FEATURES, readFeatures, type Feature } from '#lib/shared/features.ts';
	import { startingPoint } from '#lib/shared/starting-points.ts';

	let { data, form }: PageProps = $props();
	const features = $derived(readFeatures(data.collection?.features));
	const start = $derived(startingPoint(data.collection?.kind));
	// What someone typed is still there if the page could not save it.
	const typed = $derived((form && 'typed' in form ? form.typed : {}) as Record<string, string | undefined>);
	const PARTS: Record<Feature, [string, string]> = {
		exhibits: ['Exhibits', 'Pictures, recordings and your own words in an order you choose, like the rooms of a show.'],
		stories: ['Stories', 'Pages that lead readers through items, quotes and places.'],
		gatherings: ['Gatherings', 'Pages for meetings, study sessions, actions and events: what happened, and what people learned, hoped and asked.'],
		places: ['Places and tours', 'Sites on a map, walking tours, and QR codes for signs.'],
		interviews: ['Interviews', 'Tools for recording oral histories. If you turn this off, interviews already here stay as items, and narrators can still use their links.'],
		names: ['Names', 'An index of the people in the records, with every spelling.'],
		findings: ['Findings', 'Statements the archive makes, with the evidence for each one.']
	};
	const keep = () => ({ update }: { update: (options: { reset: boolean }) => Promise<void> }) => update({ reset: false });
</script>

<svelte:head><title>Settings · Desk</title></svelte:head>

<div class="page-head"><h1>Settings</h1><HelpLink topic="before-you-start" /></div>

{#if form?.problem}<p class="notice says" role="alert">{form.problem}</p>{:else if form?.asked}<p class="notice says" role="status">This field stays private until a second steward reads what is in it and agrees. They will find it in the Queue.</p>{:else if form?.saved}<p class="notice good says" role="status">Saved.</p>{/if}
{#if form?.link}
	<div class="made">
		<p class="muted">Send this to the collection’s first steward.</p>
		<CopyLink value={form.link} />
	</div>
{/if}

{#if data.collection}
	<nav class="jump" aria-label="On this page">
		<a href="#keeping">What you are keeping</a>
		<a href="#collection">This collection</a>
		<a href="#charter">How it is run</a>
		<a href="#fields">Fields</a>
		<a href="/desk/finding-aid">Guide to this collection</a>
		<a href="#agreement">Deposit agreement</a>
		<a href="/desk/settings/helpers">Help from software</a>
		{#if data.isOwner}<a href="/desk/settings/mail">Email alerts</a><a href="#look">How the archive looks</a><a href="#archive">The whole archive</a><a href="/desk/settings/languages">Languages</a><a href="/desk/settings/meaning">Search by meaning</a>{/if}
	</nav>

	<section class="ledger first" id="keeping">
		<div class="margin label">What you are keeping</div>
		<div class="body fields">
			<p>{start.label}. <span class="muted">This decides the advice and the examples you see. It does not limit what you can do.</span></p>
			<details>
				<summary>Change this</summary>
				<form method="POST" action="?/starting" {@attach enhance(keep)}>
					<input type="hidden" name="collection" value={data.collection.id} />
					{#key data.collection.kind}<StartingChoice kind={data.collection.kind} askReview={false} />{/key}
					<label class="check"><input type="checkbox" name="usual_parts" /> <span>Also switch on the parts that people keeping this usually want, and switch off the others. Nothing is deleted.</span></label>
					<p><button class="btn quiet">Save what you are keeping</button></p>
				</form>
			</details>
		</div>
	</section>

	<section class="ledger" id="collection">
		<div class="margin label">This collection</div>
		<div class="body fields">
			<form method="POST" action="?/collection" {@attach enhance(keep)}>
				<input type="hidden" name="collection" value={data.collection.id} />
				<div class="field"><label for="title">Title</label><input id="title" name="title" type="text" value={data.collection.title} required /></div>
				<div class="field"><label for="summary">One-line summary</label><input id="summary" name="summary" type="text" value={data.collection.summary} /></div>
				<div class="field"><label for="statement">What this collection is</label><textarea id="statement" name="statement" rows="5" value={typed.statement ?? data.collection.statement}></textarea><ExampleText text={start.examples.statement} target="statement" /></div>
				<div class="field"><label for="language_note">A note on language</label><textarea id="language_note" name="language_note" rows="3">{data.collection.language_note}</textarea><span class="hint">Tell readers how you handle harmful words in old records.</span></div>
				<div class="field"><label for="usual_language">Usual language <span class="muted">(optional)</span></label><input id="usual_language" name="usual_language" type="text" value={data.collection.usual_language} maxlength="20" /><span class="hint">New items start with this, for example English. Leave it empty and they start with none, which suits pictures and objects.</span></div>
				<label class="check"><input type="checkbox" name="listed" checked={data.collection.listed === 1} /> <span>Show this collection on the home page.</span></label>
				<label class="check"><input type="checkbox" name="second_review" checked={data.collection.second_review === 1} /> <span>Publishing takes two stewards. {start.mayPublishAlone ? 'Turn this off if you look after this by yourself.' : 'Turn this off only if there is one steward.'} The change is recorded.</span></label>
				<fieldset class="parts">
					<legend class="field-label">Parts this collection uses</legend>
					<p class="muted small">A part you turn off disappears from the website and from the Desk. Nothing in it is deleted, and it comes back when you turn it on.</p>
					<input type="hidden" name="parts" value="1" />
					{#each FEATURES as key (key)}
						<label class="check"><input type="checkbox" name={key} checked={features[key]} /> <span><strong>{PARTS[key][0]}.</strong> {PARTS[key][1]}</span></label>
					{/each}
				</fieldset>
				<p><button class="btn quiet">Save collection</button></p>
			</form>
		</div>
	</section>

	<section class="ledger" id="transcripts">
		<div class="margin label">Transcripts</div>
		<div class="body fields">
			<form method="POST" action="?/transcripts" {@attach enhance(keep)}>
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

	<section class="ledger" id="helpers">
		<div class="margin label">Help from software</div>
		<div class="body">
			<p>Software can also draft a reading of handwriting, describe pictures, and suggest names and dates. All of it is off unless you turn it on. <a href="/desk/settings/helpers">Choose what it may do</a></p>
		</div>
	</section>

	<section class="ledger" id="charter">
		<div class="margin label">How it is run</div>
		<div class="body fields">
			<p class="muted">Write these down before you publish anything. They appear on the collection’s public About page, so the community can hold the stewards to them.</p>
			<form method="POST" action="?/charter" {@attach enhance(keep)}>
				<input type="hidden" name="collection" value={data.collection.id} />
				<div class="field"><label for="answers_to">Who the stewards answer to</label><textarea id="answers_to" name="answers_to" rows="2" value={typed.answers_to ?? data.collection.answers_to}></textarea><ExampleText text={start.examples.answers_to} target="answers_to" /></div>
				<div class="field"><label for="collects">What we collect</label><textarea id="collects" name="collects" rows="3" value={typed.collects ?? data.collection.collects}></textarea><ExampleText text={start.examples.collects} target="collects" /></div>
				<div class="field"><label for="declines">What we do not collect</label><textarea id="declines" name="declines" rows="3" value={typed.declines ?? data.collection.declines}></textarea><span class="hint">Saying no is part of care.</span><ExampleText text={start.examples.declines} target="declines" /></div>
				<div class="field"><label for="decides">How we decide</label><textarea id="decides" name="decides" rows="4" value={typed.decides ?? data.collection.decides}></textarea><span class="hint">Who decides what is published or removed, and how you settle disagreements.</span><ExampleText text={start.examples.decides} target="decides" /></div>
				<p><button class="btn quiet">Save</button></p>
			</form>
			{#if data.collection.guide_dismissed}
				<form method="POST" action="?/showGuide" {@attach enhance(keep)}>
					<input type="hidden" name="collection" value={data.collection.id} />
					<button class="link-btn">Show the getting-started list again</button>
				</form>
			{/if}
		</div>
	</section>

	<section class="ledger" id="using">
		<div class="margin label">When people want to use things</div>
		<div class="body fields">
			<p class="muted">These are on the page <a href="/c/{data.collection.slug}/using">Using what is here</a>, which every item links to.</p>
			<form method="POST" action="?/using" {@attach enhance(keep)}>
				<input type="hidden" name="collection" value={data.collection.id} />
				<div class="field"><label for="use_words">What you want people to read first <span class="muted">(optional)</span></label><textarea id="use_words" name="use_words" rows="4" placeholder="Teachers may use anything here in class. For books and films, please write to us two months ahead.">{data.collection.use_words}</textarea></div>
				<div class="field"><label for="legal_contact">Name and address for formal notices about rights <span class="muted">(optional)</span></label><textarea id="legal_contact" name="legal_contact" rows="3">{data.collection.legal_contact}</textarea><span class="hint">In the United States, an archive that lets the public send things in can be protected from claims over what they send, if it has registered a contact with the <a href="https://www.copyright.gov/dmca-directory/" rel="noreferrer">Copyright Office</a> and shows the same one here. It costs $6 and lasts three years. Anyone can read what you write.</span></div>
				<p><button class="btn quiet">Save</button></p>
			</form>
		</div>
	</section>

	<section class="ledger" id="safer">
		<div class="margin label">Hidden details in files</div>
		<div class="body fields">
			<form method="POST" action="?/safer" {@attach enhance(keep)}>
				<input type="hidden" name="collection" value={data.collection.id} />
				<label class="check"><input type="checkbox" name="clean_files" checked={data.collection.clean_files === 1} /> <span><strong>Take hidden details out of pictures and films before they are kept.</strong> <span class="muted">A phone writes the place, the time and its own model into every picture. For most archives that is worth keeping, and visitors never get the place. For work happening now, what is not kept cannot be demanded or stolen. What is taken out is gone for good.</span></span></label>
				<p><button class="btn quiet">Save</button></p>
			</form>
		</div>
	</section>

	<section class="ledger" id="fields">
		<div class="margin label">Fields</div>
		<div class="body fields">
			<OwnFields collectionId={data.collection.id} fields={data.fields} suggested={start.fields} secondReview={data.collection.second_review === 1} />
		</div>
	</section>

	{#key data.collection.id}<EmbedSites collection={data.collection} />{/key}

	<section class="ledger" id="agreement">
		<div class="margin label">Deposit agreement</div>
		<div class="body fields">
			<form method="POST" action="?/agreement" {@attach enhance(keep)}>
				<input type="hidden" name="collection" value={data.collection.id} />
				<p class="muted">Version {data.agreement?.version}. Saving makes a new version. Past deposits keep the version they agreed to. This is a starting point, not legal advice.</p>
				<div class="field"><label for="body" class="visually-hidden">Agreement</label><textarea id="body" name="body" rows="14">{data.agreement?.body}</textarea></div>
				<button class="btn quiet">Save as a new version</button>
			</form>
		</div>
	</section>
{/if}

{#if data.isOwner}
	<section class="ledger" id="look">
		<div class="margin label">How the archive looks</div>
		<div class="body fields">
			<p>Colors, typefaces, the logo and what the home page shows are on a page of their own, where you can watch the home page change as you choose.</p>
			<p><a class="btn quiet" href="/desk/look">Change the look</a></p>
		</div>
	</section>

	<section class="ledger" id="archive">
		<div class="margin label">The whole archive</div>
		<div class="body fields">
			<form method="POST" action="?/site" {@attach enhance(keep)}>
				<div class="field"><label for="name">Name</label><input id="name" name="name" type="text" value={data.site.name} required /></div>
				<div class="field"><label for="tagline">One line about it</label><input id="tagline" name="tagline" type="text" value={data.site.tagline} /></div>
				<div class="field"><label for="contact">Public contact <span class="muted">(optional)</span></label><input id="contact" name="contact" type="text" value={data.site.contact} /></div>
				<div class="field">
					<label for="time-zone">Time zone</label>
					<select id="time-zone" name="time_zone" value={data.site.timeZone || 'UTC'}>
						{#each data.timeZones as [value, label] (value)}<option {value}>{label}</option>{/each}
					</select>
					<span class="hint">Dates and times in the Desk are shown as they are there.</span>
				</div>
				<label class="check"><input type="checkbox" name="ai_crawlers" checked={data.site.aiCrawlers} /> <span>Let AI companies’ crawlers read public pages. Off by default. Respectful crawlers honor this; others can ignore it.</span></label>
				<p><button class="btn quiet">Save</button></p>
			</form>
		</div>
	</section>

	<section class="ledger" id="languages">
		<div class="margin label">Languages</div>
		<div class="body">
			<p class="muted">The menus and buttons visitors see are in {data.site.languages.offered.length > 1 ? `${data.site.languages.offered.length} languages` : 'English'}. Titles, descriptions and tours can be translated too.</p>
			<p class="row"><a class="btn quiet" href="/desk/settings/languages">Choose the languages</a>{#if data.site.languages.offered.length > 1}<a class="btn quiet" href="/desk/translations">Translate what you wrote</a>{/if}</p>
		</div>
	</section>

	<section class="ledger" id="meaning">
		<div class="margin label">Search by meaning</div>
		<div class="body">
			<p class="muted">Lets people find a record when they do not have the words that are in it. It is {data.site.meaning ? 'on' : 'off'}.</p>
			<p><a class="btn quiet" href="/desk/settings/meaning">{data.site.meaning ? 'See how far it is' : 'Read about it, and choose'}</a></p>
		</div>
	</section>

	<section class="ledger" id="new-collection">
		<div class="margin label">New collection</div>
		<div class="body fields">
			<form method="POST" action="?/newCollection" {@attach enhance()}>
				<div class="field"><label for="new-title">Title</label><input id="new-title" name="title" type="text" required /></div>
				<div class="field"><label for="prefix">Number prefix <span class="muted">(optional)</span></label><input id="prefix" name="prefix" type="text" maxlength="6" /><span class="hint">Items are numbered like HS-0001. Leave blank to choose from the title.</span></div>
				<StartingChoice />
				<label class="check"><input type="checkbox" name="self_steward" /> <span>I will be a steward of this collection. Leave this off if you are setting it up for others: you will get a link to send to its first steward, and you will not be able to see inside it.</span></label>
				<p><button class="btn quiet">Make the collection</button></p>
			</form>
			{#each data.orphans as orphan (orphan.id)}
				<form method="POST" action="?/inviteSteward" {@attach enhance()} class="spread orphan">
					<input type="hidden" name="id" value={orphan.id} />
					<span>{orphan.title} <span class="label">no steward yet</span></span>
					<button class="link-btn">New invitation</button>
				</form>
			{/each}
		</div>
	</section>

	<section class="ledger" id="bring-in">
		<div class="margin label">Bring in a copy</div>
		<div class="body">
			<p class="muted">Turn a complete copy, made in Safekeeping here or in another Storywell archive, back into a working collection.</p>
			<p><a class="btn quiet" href="/desk/bring-in">Bring in a copy</a></p>
		</div>
	</section>
{/if}

<p class="muted version">Storywell {data.version}. <a href="https://github.com/storywellapp/storywell/releases">What changed in each version</a></p>

<style>
	.first {
		margin-top: 1rem;
	}
	/* The page is long, so what happened stays in view wherever the button was. */
	.says {
		position: sticky;
		top: 0.5rem;
		z-index: 2;
	}
	.jump {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1.25rem;
		margin-top: 0.25rem;
	}
	.jump a {
		display: inline-flex;
		align-items: center;
		min-height: 2.75rem;
		font-size: 0.95rem;
	}
	.ledger {
		scroll-margin-top: 1rem;
	}
	summary {
		display: flex;
		align-items: center;
		min-height: 2.75rem;
		cursor: pointer;
		text-decoration: underline;
		text-decoration-color: var(--rule-2);
		text-underline-offset: 0.18em;
	}
	.small {
		margin: 0;
		font-size: 0.93rem;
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
	.version {
		margin-top: 2.5rem;
		font-size: 0.93rem;
	}
</style>
