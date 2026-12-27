<script lang="ts">
	import Translated from '#lib/components/Translated.svelte';
	import type { PageProps } from './$types';
	import CiteItem from '#lib/components/CiteItem.svelte';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import { CITE_FILES } from '#lib/shared/cite-files.ts';
	import EmbedDiscovery from '#lib/components/EmbedDiscovery.svelte';
	import FileViewer from '#lib/components/FileViewer.svelte';
	import { pagesBefore } from '#lib/shared/pages.ts';
	import InterviewPlayer from '#lib/components/InterviewPlayer.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ItemThumb from '#lib/components/ItemThumb.svelte';
	import ScanView from '#lib/components/ScanView.svelte';
	import ShareButton from '#lib/components/ShareButton.svelte';
	import Wall from '#lib/components/Wall.svelte';
	import ZoomView from '#lib/components/ZoomView.svelte';
	import { formatDay } from '#lib/shared/dates.ts';
	import { rightsPage, rightsUse } from '#lib/shared/rights.ts';
	import { inGroups } from '#lib/shared/standard-fields.ts';
	import { seriesSlug } from '#lib/shared/series.ts';
	import { ACCESS_LABEL, CERTAINTY, isLicense, kindLabel, rightsLabel, rightsUri, SUPPORT_LABEL } from '#lib/shared/vocab.ts';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data }: PageProps = $props();

	const item = $derived(data.item);
	/** Pages are numbered straight through all the files of an item. */
	const before = $derived(pagesBefore(data.files ?? []));
	const certaintyLabel = (key: string) => t(CERTAINTY.find(([value]) => value === key)?.[1] ?? key);

	const pictures = $derived(
		(data.files ?? [])
			.filter((file) => file.mime.startsWith('image/') && file.mime !== 'image/svg+xml')
			.map((file, index, all) => ({
				...file,
				page: (before.get(file.id) ?? 0) + 1,
				alt: all.length > 1 ? t('{title}, picture {n} of {total}', { title: item?.alt_text || item?.title, n: index + 1, total: all.length }) : `${item?.alt_text || item?.title}`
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
	const further = $derived(inGroups(ownFacts.slice(beside.length), t('More')));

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
			{#if data.facts?.manifest}<link rel="alternate" type="application/ld+json" href={data.facts.manifest} title={t('IIIF manifest')} />{/if}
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
			<h1>{t('This item has been withdrawn')}</h1>
			<p class="lede">
				{data.withdrawn.note || t('The stewards of this collection removed it from view.')}
			</p>
		</section>
	{:else if item}
		{#if unpublished}
			<p class="notice banner">
				{#if item.status === 'withdrawn'}{t('Withdrawn. Only stewards can see this.')}
				{:else if item.status === 'review'}{t('Waiting for review. Not public yet.')}
				{:else}{t('Draft. Not public yet.')}{/if}
			</p>
		{/if}

		<nav class="beside" aria-label={t('Items in this collection')}>
			<a class="up" href="/c/{data.collection?.slug}"><Icon name="left" size={18} /> {data.collection?.title}</a>
			{#if data.sides?.before}<a class="round" href="/i/{data.sides.before.accession}" aria-label={t('Previous item: {title}', { title: data.sides.before.title })} title={data.sides.before.title}><Icon name="left" /></a>{/if}
			{#if data.sides?.after}<a class="round" href="/i/{data.sides.after.accession}" aria-label={t('Next item: {title}', { title: data.sides.after.title })} title={data.sides.after.title}><Icon name="right" /></a>{/if}
		</nav>

		{#snippet heading()}
			<header class="head">
				<p class="over">{[t(kindLabel(item.kind)), item.date_text].filter(Boolean).join(' · ')}</p>
				<h1 lang={t.own(item.title, item?.language)} class={{ long: item.title.length > 44, longer: item.title.length > 90 }}>{item.title}</h1>
				{#if item.summary}<p lang={t.own(item.summary, item?.language)} class="lede">{item.summary}</p>{/if}
				<Translated of={[item.title, item.summary, item.description, item.content_note]} from={item.language} />
				<p class="row acts">
					<ShareButton title={item.title} url={data.address ?? ''} />
					{#if data.steward}<a class="btn quiet" href="/desk/items/{item.id}">{t('Edit this item')}</a>{/if}
				</p>
			</header>
		{/snippet}

		{#snippet object()}
			{#if data.recording}
				{#key item.id}<InterviewPlayer recording={data.recording} startAt={data.startAt} title={item.title} who={data.interview?.narrator ?? item.creator} href="/i/{item.accession}" still={item.thumb_file_id} language={item.language} />{/key}
			{/if}
			{#if pictures.length}
				{#key item.id}<ZoomView {pictures} start={data.startPage} path="/i/{item.accession}" />{/key}
			{/if}
			{#each others as file (file.id)}
				{#if file.model}<ScanView {file} facing={file.model.facing} still={item.thumb_file_id} title={item.title} alt={item.alt_text} steward={data.steward} />
				{:else}<FileViewer {file} startPage={Math.max(1, data.startPage - (before.get(file.id) ?? 0))} alt={item.alt_text || item.title} cover={file === data.files[0] && item.thumb_file_id ? `/file/${item.thumb_file_id}/thumb` : null} />{/if}
			{/each}
			{#if data.words.pages && !data.recording}
				<p class="as-text">
					<a href="/i/{item.accession}/text{data.startPage > 1 ? `#p${data.startPage}` : ''}">{t('Read as text')}</a>
					{#if data.words.unchecked}<span class="muted">{t('These words were read by software and may contain mistakes.')}</span>{/if}
				</p>
			{/if}
		{/snippet}

		{#snippet shown()}
			{#if item.content_note}
				<div class="notice content-note">
					<p class="label">{t('Before you look')}</p>
					<p lang={t.own(item.content_note, item?.language)}>{item.content_note}</p>
				</div>
				<details class="veil">
					<summary class="btn quiet"><span class="closed-word">{t('Show this item')}</span><span class="open-word">{t('Hide this item')}</span></summary>
					{@render object()}
				</details>
			{:else}
				{@render object()}
			{/if}
		{/snippet}

		{#snippet facts()}
			<dl class="facts">
				<div><dt class="label">{t('Kind')}</dt><dd>{t(kindLabel(item.kind))}</dd></div>
				{#if data.interview}
					<div><dt class="label">{t('Narrator')}</dt><dd>{data.interview.narrator}</dd></div>
					{#if data.interview.interviewer}<div><dt class="label">{t('Interviewer')}</dt><dd>{data.interview.interviewer}</dd></div>{/if}
				{:else if item.creator}<div><dt class="label">{t('By')}</dt><dd>{item.creator}</dd></div>{/if}
				{#if item.date_text}<div><dt class="label">{t('Date')}</dt><dd>{item.date_text}</dd></div>{/if}
				{#if item.series}<div><dt class="label">{t('Part of')}</dt><dd><a href="/c/{data.collection?.slug}/series/{encodeURIComponent(seriesSlug(item.series))}">{item.series}</a></dd></div>{/if}
				{#each beside as fact (fact.key)}<div><dt class="label">{t(fact.label)}</dt><dd lang={t.own(fact.value, item?.language)} class="own">{fact.value}</dd></div>{/each}
				{#if item.publisher}<div><dt class="label">{t('Publisher')}</dt><dd>{item.publisher}</dd></div>{/if}
				{#if item.place}<div><dt class="label">{t('Place')}</dt><dd>{item.place}</dd></div>{/if}
				{#if item.title_as_found}<div><dt class="label">{t('Title as found')}</dt><dd>{item.title_as_found}</dd></div>{/if}
				{#if item.source}<div><dt class="label">{t('Where it came from')}</dt><dd lang={t.own(item.source, item?.language)}>{item.source}</dd></div>{/if}
				{#if data.interview?.reviewed}
					<div>
						<dt class="label">{t('Consent')}</dt>
						<dd>{t('The narrator agreed to be recorded, and reviewed this interview before it was shared.')}</dd>
					</div>
				{/if}
				{#if item.local_id}
					<div><dt class="label">{t('Object number')}</dt><dd>{item.local_id}</dd></div>
					<div><dt class="label">{t('Permanent number')}</dt><dd>{item.accession}</dd></div>
				{:else}<div><dt class="label">{t('Number')}</dt><dd>{item.accession}</dd></div>
				{/if}
				<div><dt class="label">{t('Collection')}</dt><dd><a lang={t.own(data.collection?.title, item?.language)} href="/c/{data.collection?.slug}">{data.collection?.title}</a></dd></div>
				<div>
					<dt class="label">{t('Rights')}</dt>
					<dd>
						<a href="#use">{t(rightsLabel(item.rights))}</a>
						{#if item.rights_holder}<br />{item.rights_holder}{/if}
					</dd>
				</div>
				{#if data.steward}
					<div><dt class="label">{t('Who can see it')}</dt><dd>{t('Record: {who}', { who: t(ACCESS_LABEL[item.record_access]) })}<br />{t('Files: {who}', { who: t(ACCESS_LABEL[item.file_access]) })}</dd></div>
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

		<article class={{ pictured: data.canOpen && pictureFirst }}>
			{#if !pictureFirst || !data.canOpen}{@render heading()}{/if}
			<div class="stage-of">
				{#if data.canOpen && data.files.length}
					{@render shown()}
				{:else}
					<div class="closed">
						<div class="sign"><ItemThumb thumb={null} title={item.title} kind={item.kind} /></div>
						<div>
							{#if !data.canOpen && data.sealedUntil}
								<p class="why">{data.interview ? t('This interview is closed until {year}, as the narrator asked.', { year: new Date(data.sealedUntil).getUTCFullYear() }) : t('This is closed until {year}.', { year: new Date(data.sealedUntil).getUTCFullYear() })}</p>
								<p>{t('The record stays here so people know it exists.')}</p>
							{:else if data.canOpen || item.file_access === 'none'}
								<p class="why">{t('There is no copy of this here.')}</p>
								{#if item.source}<p lang={t.own(item.source, item?.language)}>{item.source}</p>{/if}
							{:else if data.withoutPermission}
								<p class="why"><T of="This belongs to somebody else, and the archive does not have permission to show it now." both /></p>
								<p>{t('The record stays here so people know it exists.')}</p>
							{:else}
								<p class="why">{t('The file is not open to everyone. Stewards can tell you more.')}</p>
								<p><a class="btn" href="/ask?item={item.accession}&kind=access">{t('Ask for access')}</a></p>
							{/if}
							{#if item.source_url}<p><a href={item.source_url} rel="noreferrer">{t('See it where it is kept')}</a></p>{/if}
						</div>
					</div>
				{/if}
			</div>
			{#if pictureFirst && data.canOpen}{@render heading()}{/if}
			<div class="rest">
			<aside aria-label={t('About this item')}>{@render facts()}</aside>
			{#if item.description}
				<section class="part">
					<h2>{t('Description')}</h2>
					<div class="prose"><p lang={t.own(item.description, item?.language)}>{item.description}</p></div>
				</section>
			{/if}

			{#if further.length}
				<section class="part">
					<h2>{t('More details')}</h2>
					<div class="body">
						{#each further as group (group.label)}
							{#if further.length > 1}<h3 class="group">{t(group.label)}</h3>{/if}
							<dl class="facts further">{#each group.fields as fact (fact.key)}<div><dt class="label">{t(fact.label)}</dt><dd lang={t.own(fact.value, item?.language)} class="own">{fact.value}</dd></div>{/each}</dl>
						{/each}
					</div>
				</section>
			{/if}

			{#if data.links.length}
				<section class="part">
					<h2>{t('Belongs with')}</h2>
					<div class="body">
						<ul class="rows">
							{#each data.links as link (link.link)}
								<li><span class="label">{t(link.label)}</span><br /><a lang={t.own(link.title, item?.language)} class="statement" href="/i/{link.accession}">{link.title}</a></li>
							{/each}
						</ul>
					</div>
				</section>
			{/if}

			{#if data.findings.length}
				<section class="part">
					<h2>{t('Findings this supports')}</h2>
					<div class="body">
						<ul class="rows">
							{#each data.findings as finding (finding.id)}
								<li>
									<a lang={t.own(finding.statement, item?.language)} class="statement" href="/f/{finding.id}">{finding.statement}</a>
									<p class="label">
										{certaintyLabel(finding.certainty)} · {t(SUPPORT_LABEL[finding.support])}{#if finding.page} · {t('page {page}', { page: finding.page })}{/if}
									</p>
								</li>
							{/each}
						</ul>
					</div>
				</section>
			{/if}

			{#if data.mentions.length}
				<section class="part">
					<h2>{t('Names in this record')}</h2>
					<div class="body">
						<ul class="names plain">
							{#each data.mentions as mention (mention.person_id + mention.page)}
								<li>
									<a href="/n/{mention.person_id}">{mention.name}</a>
									{#if mention.as_written && mention.as_written !== mention.name}
										<span class="muted">{t('written “{as_written}”', { as_written: mention.as_written })}</span>
									{/if}
									{#if mention.reading === 'uncertain'}<span class="tag">{t('Uncertain reading')}</span>{/if}
									{#if mention.page}<span class="label">{t('page {page}', { page: mention.page })}</span>{/if}
								</li>
							{/each}
						</ul>
					</div>
				</section>
			{/if}

			<section class="part">
				<h2>{t('What people know about this')}</h2>
				<div class="body">
					{#each data.voices as voice (voice.id)}
						<figure class="voice">
							<blockquote class="prose"><p lang={t.own(voice.body, item?.language)}>{voice.body}</p></blockquote>
							<figcaption class="label">{voice.author}{#if voice.relation}, {voice.relation}{/if} · {formatDay(voice.created_at, t.lang)}</figcaption>
						</figure>
					{:else}
						<p class="muted">{t('No one has added an account of this item yet.')}</p>
					{/each}
					<p><a href="/ask?item={item.accession}&kind=note">{t('Add what you know')}</a></p>
				</div>
			</section>

			<details class="fold">
				<summary>{t('Use this')}</summary>
				<div class="body use" id="use">
					{#if data.using?.why}<p><T of={data.using.why} both /></p>{/if}
					<p>{t(rightsUse(item.rights))}</p>
					{#if item.rights_note}<p lang={t.own(item.rights_note, item?.language)}>{item.rights_note}</p>{/if}
					<p class="muted">{t('Other rights, such as the privacy of the people shown, can still apply.')}</p>
					<p><a href={rightsPage(item.rights)} rel="noreferrer">{isLicense(item.rights) ? t('Read the full license: {name}', { name: t(rightsLabel(item.rights)) }) : t('Read the full statement: {name}', { name: t(rightsLabel(item.rights)) })}</a></p>
					{#if data.using}
						<h3>{t('Give this credit')}</h3>
						<CopyLink value={data.using.credit} hint="" />
						{#if !data.using.free}
							<h3>{t('Do you want to print it, film it or put it on a website?')}</h3>
							<p><T of="Tell the stewards what you would like to do. You get a private page where the answer appears." both /></p>
						{/if}
						<p class="row">
							{#if !data.using.free}<a class="btn quiet" href="/ask?item={item.accession}&kind=use">{t('Ask to use this')}</a>{/if}
							<a href="/ask?item={item.accession}&kind=rights">{t('This is mine')}</a>
							{#if data.collection}<a href="/c/{data.collection.slug}/using">{t('More about using what is here')}</a>{/if}
						</p>
					{/if}
				</div>
			</details>

			{#if data.using?.uses.length}
				<details class="fold">
					<summary>{t('Where it has been used')}</summary>
					<div class="body">
						<ul class="plain used">
							{#each data.using.uses as use (use.id)}<li>{#if use.url}<a href={use.url} rel="noopener noreferrer" lang={t.own(use.title)}>{use.title}</a>{:else}<span lang={t.own(use.title)}>{use.title}</span>{/if}{#if use.by_whom}, {use.by_whom}{/if}{#if use.year}, {use.year}{/if}</li>{/each}
						</ul>
						<p><a href="/ask?item={item.accession}&kind=note">{t('Have you used it in something? Tell the archive')}</a></p>
					</div>
				</details>
			{/if}

			<details class="fold">
				<summary>{t('Cite this')}</summary>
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
					<p class="files">{t('As a file:')} {#each CITE_FILES as [format, label], n (format)}{#if n}, {/if}<a href="/i/{item.accession}/cite/{format}" download>{label}</a>{/each}</p>
				</div>
			</details>

			{#if about.length}
				<details class="fold">
					<summary>{t('About this description')}</summary>
					<div class="body prose">{#each about as fact (fact.key)}<p lang={t.own(fact.value, item?.language)} class="own">{fact.value}</p>{/each}</div>
				</details>
			{/if}

			{#if data.facts?.manifest}
				<details class="fold">
					<summary>{t('Open in another viewer')}</summary>
					<div class="body">
						<p><T of="Museums and libraries can open this in their own picture viewer, next to items from other places. They need its <a>IIIF address</a>.">{#snippet a(words)}<a href={data.facts!.manifest}>{words}</a>{/snippet}</T></p>
					</div>
				</details>
			{/if}

			<details class="fold">
				<summary>{t('Something wrong?')}</summary>
				<div class="body">
					<p class="row">
						<a href="/ask?item={item.accession}&kind=correction">{t('Suggest a correction')}</a>
						<a href="/ask?item={item.accession}&kind=removal">{t('Ask for this to be removed')}</a>
					</p>
				</div>
			</details>
			</div>
		</article>
		{#if data.near?.length}
			<section class="near">
				<h2>{t('More like this')}</h2>
				<Wall items={data.near} heading="h3" />
			</section>
		{/if}
	{/if}
</div>

<style>
	.beside {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		padding-block: 0.75rem;
	}
	.up {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		min-height: 2.75rem;
		margin-right: auto;
		font-weight: 600;
		text-decoration: none;
	}
	.up:hover {
		text-decoration: underline;
	}
	/* The thing itself stands on one side and stays while its story scrolls past. */
	article {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(21rem, 28rem);
		grid-template-rows: auto 1fr;
		gap: 0 clamp(1.75rem, 4vw, 4rem);
	}
	.stage-of {
		grid-column: 1;
		grid-row: 1 / 3;
		align-self: start;
		min-width: 0;
	}
	.pictured .stage-of {
		position: sticky;
		top: calc(var(--head) + 0.5rem);
	}
	.pictured .stage-of :global(.zoom:not(.full)) {
		--tall: max(20rem, calc(100svh - var(--head) - 10.5rem));
		--least: max(22rem, calc(100svh - var(--head) - 8rem));
	}
	.head,
	.rest {
		grid-column: 2;
		min-width: 0;
	}
	.over {
		margin: 0.25rem 0 0.6rem;
		font-weight: 600;
		color: var(--accent-text);
	}
	h1 {
		font-size: calc(clamp(2rem, 3.4vw, 3rem) * var(--title-size));
		overflow-wrap: break-word;
	}
	h1.long {
		font-size: calc(clamp(1.7rem, 2.6vw, 2.3rem) * var(--title-size));
		line-height: calc(var(--title-lead) + 0.05);
	}
	h1.longer {
		font-size: calc(clamp(1.4rem, 2vw, 1.75rem) * var(--title-size));
		line-height: calc(var(--title-lead) + 0.12);
	}
	.head .lede {
		margin: 0.9rem 0 0;
		font-size: 1.15rem;
	}
	.acts {
		margin: 1.25rem 0 1.5rem;
	}
	.part,
	.fold {
		border-top: 1px solid var(--rule);
	}
	.part {
		padding-block: 1.4rem 1.5rem;
	}
	.part > h2 {
		margin-bottom: 0.7rem;
		font: 600 1.15rem/1.3 var(--sans);
		letter-spacing: -0.01em;
	}
	.part :global(> :last-child > :last-child) {
		margin-bottom: 0;
	}
	.use h3 {
		margin: 1.25rem 0 0.4rem;
		font: 600 1rem/1.35 var(--sans);
	}
	.used li {
		padding-block: 0.35rem;
	}
	.files {
		margin-top: 0.9rem;
	}
	.fold summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 3.4rem;
		font-weight: 600;
		cursor: pointer;
		list-style: none;
	}
	.fold summary::-webkit-details-marker {
		display: none;
	}
	.fold summary::after {
		content: '';
		width: 0.6rem;
		height: 0.6rem;
		margin-right: 0.3rem;
		border: solid currentColor;
		border-width: 0 2px 2px 0;
		transform: translateY(-25%) rotate(45deg);
		transition: transform 0.2s var(--ease);
	}
	.fold[open] summary::after {
		transform: translateY(15%) rotate(225deg);
	}
	.fold > :global(.body) {
		padding-bottom: 1.4rem;
	}
	.fold:last-child {
		border-bottom: 1px solid var(--rule);
	}
	.near {
		padding-top: clamp(3rem, 7vw, 6rem);
	}
	.near > h2 {
		margin-bottom: 1.5rem;
	}
	.group {
		margin: 0 0 0.5rem;
		font-size: 1.05rem;
	}
	.further {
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
		margin-top: 0.75rem;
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
		margin-top: 0.4rem;
		font-size: 0.97rem;
	}
	.as-text a {
		display: inline-block;
		padding-block: 0.6rem;
		margin-right: 0.6rem;
		font-weight: 600;
	}
	.closed {
		display: grid;
		grid-template-columns: minmax(0, 15rem) minmax(0, 1fr);
		align-items: center;
		gap: clamp(1.25rem, 4vw, 3rem);
		padding: clamp(1.25rem, 4vw, 3rem);
		background: var(--wash);
		border-radius: var(--r-3);
	}
	.closed p {
		margin-bottom: 0.8rem;
	}
	.closed p:last-child {
		margin-bottom: 0;
	}
	.why {
		font-size: 1.25rem;
		font-weight: 600;
		line-height: 1.35;
	}
	.facts {
		margin: 0;
	}
	.facts > div {
		display: grid;
		grid-template-columns: 8.5rem minmax(0, 1fr);
		gap: 1rem;
		padding-block: 0.55rem;
		border-top: 1px solid var(--rule);
	}
	.facts dt {
		padding-top: 0.1rem;
		font-size: 0.92rem;
	}
	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.subjects {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		padding-block: 0.9rem 1.4rem;
	}
	.subjects .tag {
		padding: 0.35rem 0.85rem;
		font-size: 0.92rem;
	}
	.statement {
		font-weight: 600;
		font-size: 1.08rem;
		line-height: 1.32;
	}
	.names li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.2rem 0.6rem;
		padding-block: 0.25rem;
	}
	.names a {
		font-weight: 600;
	}
	.voice {
		margin: 0 0 1.5rem;
		padding: 1.1rem 1.25rem;
		background: var(--tile-3);
		border-radius: var(--r-2);
	}
	.voice blockquote {
		margin: 0;
	}
	.voice figcaption {
		color: var(--ink-2);
	}
	.voice p {
		margin-bottom: 0.3rem;
	}
	.row {
		gap: 0.5rem 0.75rem;
	}
	.rows {
		border-top: 0;
	}
	.rows > li:first-child {
		padding-top: 0;
	}
	.rows > li:last-child {
		border-bottom: 0;
		padding-bottom: 0;
	}
	.rows li p {
		margin: 0.2rem 0 0;
	}
	@media (max-width: 62rem) {
		article {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: none;
		}
		.stage-of,
		.head,
		.rest {
			grid-column: 1;
			grid-row: auto;
		}
		.pictured .stage-of {
			position: static;
			margin-inline: calc(var(--gutter) * -0.5);
		}
		.pictured .stage-of :global(.zoom:not(.full)) {
			--tall: 62svh;
			--least: 0;
		}
		.stage-of {
			margin-bottom: 1.5rem;
		}
		.closed {
			grid-template-columns: minmax(0, 1fr);
		}
		.sign {
			max-width: 13rem;
		}
	}
</style>
