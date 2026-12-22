<script lang="ts">
	import type { PageProps } from './$types';
	import EmbedDiscovery from '#lib/components/EmbedDiscovery.svelte';
	import FileViewer from '#lib/components/FileViewer.svelte';
	import PageTurner from '#lib/components/PageTurner.svelte';
	import { pagesBefore } from '#lib/shared/pages.ts';
	import InterviewPlayer from '#lib/components/InterviewPlayer.svelte';
	import { formatDay } from '#lib/shared/dates.ts';
	import { seriesSlug } from '#lib/shared/series.ts';
	import { ACCESS_LABEL, CERTAINTY, kindLabel, rightsLabel, rightsUri, SUPPORT_LABEL } from '#lib/shared/vocab.ts';

	let { data }: PageProps = $props();

	const item = $derived(data.item);
	const shownFiles = $derived((data.files ?? []).filter((file) => file.id !== data.recording?.fileId));
	// Several pictures of one thing are its pages, shown one at a time.
	const asPages = $derived(shownFiles.length > 1 && shownFiles.every((file) => file.mime.startsWith('image/')));
	const before = $derived(pagesBefore(shownFiles));
	const pictureText = $derived(item?.alt_text || item?.title || '');
	const certaintyLabel = (key: string) => CERTAINTY.find(([value]) => value === key)?.[1] ?? key;

	const citation = $derived.by(() => {
		if (!item) return '';
		const parts = [
			item.creator,
			`“${item.title}”`,
			item.date_text,
			data.collection?.title,
			data.site.name,
			item.local_id,
			item.accession
		];
		return parts.filter(Boolean).join('. ') + '.';
	});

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

		<article>
			<header class="head">
				<p class="number">{item.local_id || item.accession}</p>
				<h1>{item.title}</h1>
				{#if item.summary}<p class="lede">{item.summary}</p>{/if}
				{#if data.steward}<p class="edit"><a href="/desk/items/{item.id}">Edit this item</a></p>{/if}
			</header>

			{#if item.content_note}
				<div class="notice content-note">
					<p class="label">Before you look</p>
					<p>{item.content_note}</p>
				</div>
			{/if}

			<div class="object">
				<div class="viewer">
					{#if data.canOpen && data.files.length}
						{#if data.recording}
							<InterviewPlayer recording={data.recording} startAt={data.startAt} title={item.title} />
						{/if}
						{#if asPages}
							<PageTurner files={shownFiles} current={data.startPage} alt={pictureText} />
						{:else}
							{#each shownFiles as file (file.id)}
								<FileViewer {file} startPage={Math.max(1, data.startPage - (before.get(file.id) ?? 0))} alt={pictureText} />
							{/each}
						{/if}
						{#if data.words.pages && !data.recording}
							<p class="as-text">
								<a href="/i/{item.accession}/text{asPages ? `#p${data.startPage}` : ''}">Read as text</a>
								{#if data.words.unchecked}<span class="muted">These words were read by software and may contain mistakes.</span>{/if}
							</p>
						{/if}
					{:else if !data.canOpen}
						<div class="closed">
							{#if data.sealedUntil}
								<p>{data.interview ? 'This interview' : 'This'} is closed until {new Date(data.sealedUntil).getUTCFullYear()}{data.interview ? ', as the narrator asked' : ''}.</p>
								<p class="muted">The record stays here so people know it exists.</p>
							{:else if item.file_access === 'none'}
								<p>The original is not kept online.</p>
								{#if item.source}<p class="muted">{item.source}</p>{/if}
							{:else}
								<p>The file is not open to everyone. Stewards can tell you more.</p>
								<a class="btn quiet" href="/ask?item={item.accession}&kind=access">Ask for access</a>
							{/if}
							{#if item.source_url}<p><a href={item.source_url} rel="noreferrer">See the original source</a></p>{/if}
						</div>
					{:else}
						<div class="closed">
							<p class="muted">There is no file with this record.</p>
							{#if item.source_url}<p><a href={item.source_url} rel="noreferrer">See the original source</a></p>{/if}
						</div>
					{/if}
				</div>

				<aside class="wall-label" aria-label="About this item">
					<dl>
						<dt class="label">Kind</dt>
						<dd>{kindLabel(item.kind)}</dd>
						{#if data.interview}
							<dt class="label">Narrator</dt><dd>{data.interview.narrator}</dd>
							{#if data.interview.interviewer}<dt class="label">Interviewer</dt><dd>{data.interview.interviewer}</dd>{/if}
						{:else if item.creator}<dt class="label">By</dt><dd>{item.creator}</dd>{/if}
						{#if item.date_text}<dt class="label">Date</dt><dd>{item.date_text}</dd>{/if}
						{#if item.series}
							<dt class="label">Part of</dt>
							<dd><a href="/c/{data.collection?.slug}/series/{encodeURIComponent(seriesSlug(item.series))}">{item.series}</a></dd>
						{/if}
						{#each data.own ?? [] as fact (fact.key)}<dt class="label">{fact.label}</dt><dd class="own">{fact.value}</dd>{/each}
						{#if item.publisher}<dt class="label">Publisher</dt><dd>{item.publisher}</dd>{/if}
						{#if item.place}<dt class="label">Place</dt><dd>{item.place}</dd>{/if}
						{#if item.title_as_found}<dt class="label">Title as found</dt><dd>{item.title_as_found}</dd>{/if}
						{#if item.source}<dt class="label">Where it came from</dt><dd>{item.source}</dd>{/if}
						{#if data.interview?.reviewed}
							<dt class="label">Consent</dt>
							<dd>The narrator agreed to be recorded, and reviewed this interview before it was shared.</dd>
						{/if}
						{#if item.local_id}
							<dt class="label">Object number</dt><dd>{item.local_id}</dd>
							<dt class="label">Permanent number</dt><dd>{item.accession}</dd>
						{/if}
						<dt class="label">Collection</dt>
						<dd><a href="/c/{data.collection?.slug}">{data.collection?.title}</a></dd>
						<dt class="label">Rights</dt>
						<dd>
							<a href={rightsUri(item.rights)} rel="noreferrer">{rightsLabel(item.rights)}</a>
							{#if item.rights_holder}<br />{item.rights_holder}{/if}
							{#if item.rights_note}<br /><span class="muted">{item.rights_note}</span>{/if}
						</dd>
						{#if data.steward}
							<dt class="label">Who can see it</dt>
							<dd>Record: {ACCESS_LABEL[item.record_access]}<br />Files: {ACCESS_LABEL[item.file_access]}</dd>
						{/if}
					</dl>
					{#if data.subjects.length}
						<ul class="subjects plain">
							{#each data.subjects as subject}
								<li><a class="tag" href="/c/{data.collection?.slug}?subject={encodeURIComponent(subject)}">{subject}</a></li>
							{/each}
						</ul>
					{/if}
				</aside>
			</div>

			{#if item.description}
				<section class="ledger">
					<div class="margin label">Description</div>
					<div class="body prose"><p>{item.description}</p></div>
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
										{certaintyLabel(finding.certainty)} · {SUPPORT_LABEL[finding.support]}{#if finding.page} · page {finding.page}{/if}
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

			<section class="ledger">
				<div class="margin label">Cite this</div>
				<div class="body"><p class="cite">{citation}</p></div>
			</section>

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
		padding-block: clamp(2rem, 5vw, 3.5rem) 2rem;
	}
	.head h1 {
		margin-top: 0.4rem;
		max-width: 22ch;
		font-size: clamp(2.2rem, 5vw, 3.75rem);
	}
	.head .lede {
		margin-top: 1rem;
		max-width: 52ch;
	}
	.edit {
		margin: 0.75rem 0 0;
		font-size: 0.95rem;
	}
	.content-note {
		margin-bottom: 2rem;
		max-width: 60rem;
	}
	.content-note .label {
		margin-bottom: 0.2rem;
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
		padding: 2.5rem 2rem;
		background: var(--wash);
		min-height: 14rem;
	}
	.wall-label {
		position: sticky;
		top: 1.5rem;
		padding-top: 0.2rem;
		font-size: 0.975rem;
	}
	dl {
		margin: 0;
	}
	dt {
		margin-top: 0.8rem;
	}
	dt:first-child {
		margin-top: 0;
	}
	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.subjects {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		margin-top: 1.25rem;
	}
	.subjects a {
		text-decoration: none;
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
	.cite {
		font-family: var(--serif);
		font-size: 1.05rem;
		overflow-wrap: anywhere;
	}
	.row {
		gap: 0.3rem 1.5rem;
	}
	.rows li p {
		margin: 0.2rem 0 0;
	}
	@media (max-width: 58rem) {
		.object {
			grid-template-columns: minmax(0, 1fr);
		}
		.wall-label {
			position: static;
		}
	}
</style>
