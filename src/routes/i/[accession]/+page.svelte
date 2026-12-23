<script lang="ts">
	import type { PageProps } from './$types';
	import CiteItem from '#lib/components/CiteItem.svelte';
	import EmbedDiscovery from '#lib/components/EmbedDiscovery.svelte';
	import FileViewer from '#lib/components/FileViewer.svelte';
	import { pagesBefore } from '#lib/shared/pages.ts';
	import InterviewPlayer from '#lib/components/InterviewPlayer.svelte';
	import ScanView from '#lib/components/ScanView.svelte';
	import ZoomView from '#lib/components/ZoomView.svelte';
	import { formatDay } from '#lib/shared/dates.ts';
	import { rightsPage, rightsUse } from '#lib/shared/rights.ts';
	import { inGroups } from '#lib/shared/standard-fields.ts';
	import { seriesSlug } from '#lib/shared/series.ts';
	import { ACCESS_LABEL, CERTAINTY, isLicense, kindLabel, rightsLabel, rightsUri, SUPPORT_LABEL } from '#lib/shared/vocab.ts';

	let { data }: PageProps = $props();

	const item = $derived(data.item);
	/** Pages are numbered straight through all the files of an item. */
	const before = $derived(pagesBefore(data.files ?? []));
	const certaintyLabel = (key: string) => CERTAINTY.find(([value]) => value === key)?.[1] ?? key;

	const pictures = $derived(
		(data.files ?? [])
			.filter((file) => file.mime.startsWith('image/') && file.mime !== 'image/svg+xml')
			.map((file, index, all) => ({
				...file,
				page: (before.get(file.id) ?? 0) + 1,
				alt: `${item?.alt_text || item?.title}${all.length > 1 ? `, picture ${index + 1} of ${all.length}` : ''}`
			}))
	);
	const others = $derived((data.files ?? []).filter((file) => file.id !== data.recording?.fileId && !pictures.some((picture) => picture.id === file.id)));
	/** A picture leads the page. A recording or document is introduced by its title. */
	const pictureFirst = $derived(pictures.length > 0 && !data.recording);

	/** A few facts sit beside the title. A long list goes further down, under its headings, so the page does not open with a wall of them. */
	const FEW = 6;
	const about = $derived((data.own ?? []).filter((fact) => fact.standard === 'description_note'));
	const ownFacts = $derived((data.own ?? []).filter((fact) => fact.standard !== 'description_note'));
	const beside = $derived(ownFacts.slice(0, ownFacts.length > FEW + 2 ? FEW : undefined));
	const further = $derived(inGroups(ownFacts.slice(beside.length), 'More'));

	const unpublished = $derived(item && item.status !== 'published');
	const restricted = $derived(item && item.record_access !== 'public');
</script>

<svelte:head>
	{#if data.withdrawn}
		<title>{data.withdrawn.accession} · {data.site.name}</title>
		<meta name="robots" content="noindex" />
	{:else if item}
		<title>{item.title} · {data.site.name}</title>
		{#if item.summary}<meta name="description" content={item.summary} />{/if}
		{#if unpublished || restricted}<meta name="robots" content="noindex" />{:else}
			<link rel="schema.DC" href="http://purl.org/dc/elements/1.1/" />
			<meta name="DC.title" content={item.title} />
			{#if item.creator}<meta name="DC.creator" content={item.creator} />{/if}
			{#if item.date_text}<meta name="DC.date" content={item.date_text} />{/if}
			<meta name="DC.identifier" content={item.accession} />
			<meta name="DC.rights" content={rightsUri(item.rights)} />
			<link rel="canonical" href={data.address} />
			<meta property="og:type" content="article" />
			<meta property="og:site_name" content={data.site.name} />
			<meta property="og:title" content={item.title} />
			<meta property="og:url" content={data.address} />
			{#if item.summary}<meta property="og:description" content={item.summary} />{/if}
			{#if data.facts?.picture}
				<meta property="og:image" content={data.facts.picture.url} />
				{#if data.facts.picture.width && data.facts.picture.height}
					<meta property="og:image:width" content={String(data.facts.picture.width)} />
					<meta property="og:image:height" content={String(data.facts.picture.height)} />
				{/if}
				<meta property="og:image:alt" content={item.alt_text || item.title} />
			{/if}
			<meta name="twitter:card" content={data.facts?.picture ? 'summary_large_image' : 'summary'} />
			{#if data.facts?.manifest}<link rel="alternate" type="application/ld+json" href={data.facts.manifest} title="IIIF manifest" />{/if}
			<!-- Data, not a script: browsers never run this type, and `<` is escaped where it is made. -->
			{#if data.facts}{@html `<script type="application/ld+json">${data.facts.data}</scr` + 'ipt>'}{/if}
		{/if}
	{/if}
</svelte:head>
<EmbedDiscovery on={data.shareable ?? false} />

<div class="page">
	{#if data.withdrawn}
		<section class="gone">
			<p class="number">{data.withdrawn.accession}</p>
			<h1>This item has been withdrawn</h1>
			<p class="lede">
				{data.withdrawn.note || 'The stewards of this collection removed it from view.'}
			</p>
		</section>
	{:else if item}
		{#if unpublished}
			<p class="notice banner">
				{#if item.status === 'withdrawn'}Withdrawn. Only stewards can see this.
				{:else if item.status === 'review'}Waiting for review. Not public yet.
				{:else}Draft. Not public yet.{/if}
			</p>
		{/if}

		{#snippet heading()}
			<header class="head">
				<p class="number">{item.local_id || item.accession}</p>
				<h1 class:long={item.title.length > 60}>{item.title}</h1>
				{#if item.summary}<p class="lede">{item.summary}</p>{/if}
				{#if data.steward}<p class="edit"><a href="/desk/items/{item.id}">Edit this item</a></p>{/if}
			</header>
		{/snippet}

		{#snippet object()}
			{#if data.recording}
				<InterviewPlayer recording={data.recording} startAt={data.startAt} title={item.title} />
			{/if}
			{#if pictures.length}
				{#key item.id}<ZoomView {pictures} start={data.startPage} path="/i/{item.accession}" />{/key}
			{/if}
			{#each others as file (file.id)}
				{#if file.model}<ScanView {file} facing={file.model.facing} still={item.thumb_file_id} title={item.title} alt={item.alt_text} steward={data.steward} />
				{:else}<FileViewer {file} startPage={Math.max(1, data.startPage - (before.get(file.id) ?? 0))} alt={item.alt_text || item.title} />{/if}
			{/each}
			{#if data.words.pages && !data.recording}
				<p class="as-text">
					<a href="/i/{item.accession}/text{data.startPage > 1 ? `#p${data.startPage}` : ''}">Read as text</a>
					{#if data.words.unchecked}<span class="muted">These words were read by software and may contain mistakes.</span>{/if}
				</p>
			{/if}
		{/snippet}

		{#snippet shown()}
			{#if item.content_note}
				<div class="notice content-note">
					<p class="label">Before you look</p>
					<p>{item.content_note}</p>
				</div>
				<details class="veil">
					<summary class="btn quiet"><span class="closed-word">Show this item</span><span class="open-word">Hide this item</span></summary>
					{@render object()}
				</details>
			{:else}
				{@render object()}
			{/if}
		{/snippet}

		{#snippet facts()}
			<dl class="facts">
				<div><dt class="label">Kind</dt><dd>{kindLabel(item.kind)}</dd></div>
				{#if data.interview}
					<div><dt class="label">Narrator</dt><dd>{data.interview.narrator}</dd></div>
					{#if data.interview.interviewer}<div><dt class="label">Interviewer</dt><dd>{data.interview.interviewer}</dd></div>{/if}
				{:else if item.creator}<div><dt class="label">By</dt><dd>{item.creator}</dd></div>{/if}
				{#if item.date_text}<div><dt class="label">Date</dt><dd>{item.date_text}</dd></div>{/if}
				{#if item.series}<div><dt class="label">Part of</dt><dd><a href="/c/{data.collection?.slug}/series/{encodeURIComponent(seriesSlug(item.series))}">{item.series}</a></dd></div>{/if}
				{#each beside as fact (fact.key)}<div><dt class="label">{fact.label}</dt><dd class="own">{fact.value}</dd></div>{/each}
				{#if item.publisher}<div><dt class="label">Publisher</dt><dd>{item.publisher}</dd></div>{/if}
				{#if item.place}<div><dt class="label">Place</dt><dd>{item.place}</dd></div>{/if}
				{#if item.title_as_found}<div><dt class="label">Title as found</dt><dd>{item.title_as_found}</dd></div>{/if}
				{#if item.source}<div><dt class="label">Where it came from</dt><dd>{item.source}</dd></div>{/if}
				{#if data.interview?.reviewed}
					<div>
						<dt class="label">Consent</dt>
						<dd>The narrator agreed to be recorded, and reviewed this interview before it was shared.</dd>
					</div>
				{/if}
				{#if item.local_id}
					<div><dt class="label">Object number</dt><dd>{item.local_id}</dd></div>
					<div><dt class="label">Permanent number</dt><dd>{item.accession}</dd></div>
				{/if}
				<div><dt class="label">Collection</dt><dd><a href="/c/{data.collection?.slug}">{data.collection?.title}</a></dd></div>
				<div>
					<dt class="label">Rights</dt>
					<dd>
						<a href="#use">{rightsLabel(item.rights)}</a>
						{#if item.rights_holder}<br />{item.rights_holder}{/if}
					</dd>
				</div>
				{#if data.steward}
					<div><dt class="label">Who can see it</dt><dd>Record: {ACCESS_LABEL[item.record_access]}<br />Files: {ACCESS_LABEL[item.file_access]}</dd></div>
				{/if}
			</dl>
			{#if data.subjects.length}
				<ul class="subjects plain">
					{#each data.subjects as subject}
						<li><a class="tag" href="/c/{data.collection?.slug}?subject={encodeURIComponent(subject)}">{subject}</a></li>
					{/each}
				</ul>
			{/if}
		{/snippet}

		<article>
			{#if data.canOpen && pictureFirst}
				<div class="hung">{@render shown()}</div>
				<div class="caption">
					{@render heading()}
					<aside class="wall-label" aria-label="About this item">{@render facts()}</aside>
				</div>
			{:else}
				{@render heading()}
				<div class="object">
					<div class="viewer">
						{#if data.canOpen && data.files.length}
							{@render shown()}
						{:else if !data.canOpen}
							<div class="closed">
								{#if data.sealedUntil}
									<p>{data.interview ? 'This interview' : 'This'} is closed until {new Date(data.sealedUntil).getUTCFullYear()}{data.interview ? ', as the narrator asked' : ''}.</p>
									<p class="muted">The record stays here so people know it exists.</p>
								{:else if item.file_access === 'none'}
									<p>There is no copy of this here.</p>
									{#if item.source}<p class="muted">{item.source}</p>{/if}
								{:else}
									<p>The file is not open to everyone. Stewards can tell you more.</p>
									<p class="act"><a class="btn quiet" href="/ask?item={item.accession}&kind=access">Ask for access</a></p>
								{/if}
								{#if item.source_url}<p><a href={item.source_url} rel="noreferrer">See it where it is kept</a></p>{/if}
							</div>
						{:else}
							<div class="closed">
								<p>There is no copy of this here.</p>
								{#if item.source}<p class="muted">{item.source}</p>{/if}
								{#if item.source_url}<p><a href={item.source_url} rel="noreferrer">See it where it is kept</a></p>{/if}
							</div>
						{/if}
					</div>
					<aside class="wall-label" aria-label="About this item">{@render facts()}</aside>
				</div>
			{/if}

			{#if item.description}
				<section class="ledger">
					<div class="margin label">Description</div>
					<div class="body prose"><p>{item.description}</p></div>
				</section>
			{/if}

			{#if further.length}
				<section class="ledger">
					<div class="margin label">More details</div>
					<div class="body">
						{#each further as group (group.label)}
							{#if further.length > 1}<h2 class="group">{group.label}</h2>{/if}
							<dl class="facts further">{#each group.fields as fact (fact.key)}<div><dt class="label">{fact.label}</dt><dd class="own">{fact.value}</dd></div>{/each}</dl>
						{/each}
					</div>
				</section>
			{/if}

			{#if data.links.length}
				<section class="ledger">
					<div class="margin label">Belongs with</div>
					<div class="body">
						<ul class="rows">
							{#each data.links as link (link.link)}
								<li><span class="label">{link.label}</span><br /><a class="statement" href="/i/{link.accession}">{link.title}</a></li>
							{/each}
						</ul>
					</div>
				</section>
			{/if}

			{#if data.findings.length}
				<section class="ledger">
					<div class="margin label">Findings this supports</div>
					<div class="body">
						<ul class="rows">
							{#each data.findings as finding (finding.id)}
								<li>
									<a class="statement" href="/f/{finding.id}">{finding.statement}</a>
									<p class="label">
										{certaintyLabel(finding.certainty)} · {SUPPORT_LABEL[finding.support]}{#if finding.page}&#32;· page {finding.page}{/if}
									</p>
								</li>
							{/each}
						</ul>
					</div>
				</section>
			{/if}

			{#if data.mentions.length}
				<section class="ledger">
					<div class="margin label">Names in this record</div>
					<div class="body">
						<ul class="names plain">
							{#each data.mentions as mention (mention.person_id + mention.page)}
								<li>
									<a href="/n/{mention.person_id}">{mention.name}</a>
									{#if mention.as_written && mention.as_written !== mention.name}
										<span class="muted">written “{mention.as_written}”</span>
									{/if}
									{#if mention.reading === 'uncertain'}<span class="tag">Uncertain reading</span>{/if}
									{#if mention.page}<span class="label">page {mention.page}</span>{/if}
								</li>
							{/each}
						</ul>
					</div>
				</section>
			{/if}

			<section class="ledger">
				<div class="margin label">Voices</div>
				<div class="body">
					{#each data.voices as voice (voice.id)}
						<figure class="voice">
							<blockquote class="prose"><p>{voice.body}</p></blockquote>
							<figcaption class="label">{voice.author}{#if voice.relation}, {voice.relation}{/if} · {formatDay(voice.created_at)}</figcaption>
						</figure>
					{:else}
						<p class="muted">No one has added an account of this item yet.</p>
					{/each}
					<p><a href="/ask?item={item.accession}&kind=note">Add what you know</a></p>
				</div>
			</section>

			<section class="ledger" id="use">
				<div class="margin label">Use this</div>
				<div class="body use">
					<p>{rightsUse(item.rights)}</p>
					{#if item.rights_note}<p>{item.rights_note}</p>{/if}
					<p class="muted">Other rights, such as the privacy of the people shown, can still apply.</p>
					<p><a href={rightsPage(item.rights)} rel="noreferrer">Read the full {isLicense(item.rights) ? 'license' : 'statement'}: {rightsLabel(item.rights)}</a></p>
				</div>
			</section>

			<section class="ledger">
				<div class="margin label">Cite this</div>
				<div class="body">
					<CiteItem
						item={{
							accession: item.accession,
							title: item.title,
							kind: item.kind,
							creator: item.creator,
							date_text: item.date_text,
							collection: data.collection?.title ?? '',
							archive: data.site.name,
							url: data.address
						}}
					/>
				</div>
			</section>

			{#if about.length}
				<section class="ledger">
					<div class="margin label">About this description</div>
					<div class="body prose">{#each about as fact (fact.key)}<p class="own">{fact.value}</p>{/each}</div>
				</section>
			{/if}

			{#if data.facts?.manifest}
				<section class="ledger">
					<div class="margin label">For viewers</div>
					<div class="body">
						<p>Museums and libraries can open this in their own picture viewer, next to items from other places. They need its <a href={data.facts.manifest}>IIIF address</a>.</p>
					</div>
				</section>
			{/if}

			<section class="ledger">
				<div class="margin label">Something wrong?</div>
				<div class="body">
					<p class="row">
						<a href="/ask?item={item.accession}&kind=correction">Suggest a correction</a>
						<a href="/ask?item={item.accession}&kind=removal">Ask for this to be removed</a>
					</p>
				</div>
			</section>
		</article>
	{/if}
</div>

<style>
	.group {
		margin: 0 0 0.5rem;
		font-size: 1.2rem;
	}
	.further {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: 0 2rem;
		margin-bottom: 1.25rem;
	}
	.own {
		white-space: pre-line;
		overflow-wrap: anywhere;
	}
	.gone {
		padding-block: 5rem;
	}
	.gone h1 {
		margin-block: 0.5rem 1rem;
	}
	.banner {
		margin-top: 1.5rem;
	}
	.head {
		padding-block: clamp(1.75rem, 4vw, 3rem) 1.75rem;
	}
	.head .number {
		margin: 0;
	}
	.head h1 {
		margin-top: 0.4rem;
		max-width: 22ch;
		font-size: clamp(2rem, 4.4vw, 3.4rem);
	}
	/* A long title at that size pushes everything else off the screen. */
	.head h1.long {
		max-width: 30ch;
		font-size: clamp(1.7rem, 3.2vw, 2.5rem);
		line-height: 1.14;
	}
	.head .lede {
		margin: 0.9rem 0 0;
		max-width: 52ch;
	}
	.edit {
		margin: 0.75rem 0 0;
		font-size: 0.95rem;
	}
	/* A picture hangs first, as wide as the page, with its label underneath. */
	.hung {
		padding-top: clamp(0.75rem, 2vw, 1.5rem);
	}
	.caption {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 19rem;
		gap: 0 clamp(1.5rem, 4vw, 3.5rem);
		margin-bottom: 2.5rem;
		align-items: start;
	}
	.caption .head {
		padding-top: 1.5rem;
	}
	.caption .wall-label {
		padding-top: 1.75rem;
	}
	.content-note {
		margin-bottom: 1rem;
	}
	.content-note .label {
		margin-bottom: 0.2rem;
	}
	.veil summary {
		list-style: none;
		margin-bottom: 1rem;
	}
	.veil summary::-webkit-details-marker {
		display: none;
	}
	.veil[open] .closed-word,
	.veil:not([open]) .open-word {
		display: none;
	}
	.as-text {
		margin-top: 0.6rem;
	}
	.object {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 19rem;
		gap: clamp(1.5rem, 4vw, 3.5rem);
		margin-bottom: 3rem;
		align-items: start;
	}
	.as-text {
		font-size: 0.95rem;
	}
	.as-text a {
		display: inline-block;
		padding-block: 0.6rem;
		margin-right: 0.6rem;
	}
	.closed {
		padding: 1.5rem 1.6rem 1.6rem;
		background: var(--wash);
	}
	.closed p {
		margin-bottom: 0.4rem;
	}
	.closed > p:last-child {
		margin-bottom: 0;
	}
	.closed .act {
		margin-top: 1rem;
	}
	.wall-label {
		font-size: 0.975rem;
	}
	.facts {
		margin: 0;
	}
	.facts > div {
		padding-block: 0.45rem;
		border-top: 1px solid var(--rule);
	}
	.facts > div:first-child {
		padding-top: 0;
		border-top: 0;
	}
	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.subjects {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		margin-top: 1rem;
	}
	.subjects a {
		text-decoration: none;
	}
	.use p:last-child {
		margin-bottom: 0;
	}
	.statement {
		font-family: var(--serif);
		font-size: 1.2rem;
		line-height: 1.25;
		text-decoration: none;
	}
	.names li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.2rem 0.6rem;
		padding-block: 0.2rem;
	}
	.voice {
		margin: 0 0 1.5rem;
	}
	.voice blockquote {
		margin: 0;
	}
	.voice p {
		margin-bottom: 0.3rem;
	}
	.row {
		gap: 0.3rem 1.5rem;
	}
	.rows li p {
		margin: 0.2rem 0 0;
	}
	@media (max-width: 58rem) {
		.object,
		.caption {
			grid-template-columns: minmax(0, 1fr);
		}
		.caption .head {
			padding-bottom: 0;
		}
	}
</style>
