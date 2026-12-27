<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { LANGUAGE_NAMES } from '#lib/i18n/languages.ts';
	import { formatDay } from '#lib/shared/dates.ts';

	let { data, form }: PageProps = $props();
	const chosen = $derived(data.languages.find((one) => one.code === data.lang));
	const offered = $derived(data.languages.filter((one) => one.offered));
	const FORM: Record<string, string> = { one: 'For one', two: 'For two', few: 'For a few', many: 'For very many', zero: 'For none', other: 'For any other number' };
</script>

<svelte:head><title>Languages · Desk</title></svelte:head>

<p><a href="/desk/settings">Settings</a></p>
<div class="page-head"><h1>Languages</h1><HelpLink topic="languages" /></div>
<p class="lede">The pages that visitors, givers and people you interview see can be read in other languages. What your archive has written, such as titles and stories, stays as you wrote it. The Desk is in English.</p>

{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}
{#if form?.saved}<p class="notice good" role="status">{form.saved === 'removed' ? 'Saved. The page shows the translation that came with Storywell again.' : 'Saved.'}</p>{/if}

<section class="ledger">
	<div class="margin"><h2 class="label">What visitors may choose</h2></div>
	<div class="body">
		<form method="POST" action="?/offer" {@attach enhance(() => ({ update }) => update({ reset: false }))}>
			<label class="check"><input type="checkbox" checked disabled /> <span>English</span></label>
			{#each data.languages as one (one.code)}
				<label class="check"><input type="checkbox" name="offered" value={one.code} checked={one.offered} /> <span><span lang={one.code}>{LANGUAGE_NAMES[one.code]}</span> ({one.name})</span></label>
			{/each}
			<p class="muted">A visitor gets the language their browser asks for, if you offer it, and can choose another at the foot of every page. A link that ends in <code>?lang=es</code> opens a page in Spanish.</p>
			<div class="field">
				<label for="own">The language your archive writes in</label>
				<select id="own" name="own" value={data.own}>
					<option value="en">English</option>
					{#each data.languages as one (one.code)}<option value={one.code}>{one.name}</option>{/each}
				</select>
				<span class="hint">Visitors get it when their browser asks for a language you do not offer. Screen readers use it to pronounce your titles and stories.</span>
			</div>
			<p><button class="btn">Save</button></p>
		</form>
	</div>
</section>

{#if offered.length}
	<section class="ledger">
		<div class="margin"><h2 class="label">Has a person read it?</h2></div>
		<div class="body">
			<p>Software made these translations. Until somebody who speaks the language has read one, its pages say so at the top, and every question about consent, rights and removal shows the English below it.</p>
			{#each offered as one (one.code)}
				<form method="POST" action="?/read" {@attach enhance()} class="reader">
					<input type="hidden" name="lang" value={one.code} />
					{#if one.read}
						<p><strong>{one.name}.</strong> Read by {one.read.by} on {formatDay(one.read.at)}.</p>
						<button class="btn quiet">Take this back</button>
					{:else}
						<label class="check"><input type="checkbox" name="read" required /> <span>Somebody who speaks {one.name} has read the pages, with the questions about consent, and they are right.</span></label>
						<div class="field"><label for="by-{one.code}">Who read it?</label><input id="by-{one.code}" name="by" type="text" required /></div>
						<button class="btn quiet">Save</button>
					{/if}
				</form>
			{/each}
		</div>
	</section>
{/if}

{#if chosen}
	<section class="ledger">
		<div class="margin"><h2 class="label">Correct the {chosen.name}</h2></div>
		<div class="body">
			<form class="find" role="search">
				{#if offered.length > 1}
					<div class="field"><label for="in">Language</label><select id="in" name="in" value={data.lang}>{#each offered as one (one.code)}<option value={one.code}>{one.name}</option>{/each}</select></div>
				{:else}<input type="hidden" name="in" value={data.lang} />{/if}
				<div class="field"><label for="q">Find a sentence, in either language</label><input id="q" name="q" type="search" value={data.query} /></div>
				<button class="btn quiet">Find</button>
			</form>
			{#if data.query}
				<p class="muted" role="status">{data.total === 1 ? '1 sentence' : `${data.total} sentences`}{data.total > data.phrases.length ? `. Here are the first ${data.phrases.length}` : ''}.</p>
			{:else if data.corrected}
				<p class="muted">You have changed {data.corrected === 1 ? 'one sentence' : `${data.corrected} sentences`}:</p>
			{:else}
				<p class="muted">You have not changed any yet.</p>
			{/if}
			<ul class="plain phrases">
				{#each data.phrases as phrase (phrase.english)}
					<li>
						<p class="english">{#each phrase.english.split(' | ') as part, i (i)}{#if i}<br />{/if}{part}{/each}</p>
						<form method="POST" action="?/correct&in={data.lang}&q={encodeURIComponent(data.query)}" {@attach enhance(() => ({ update }) => update({ reset: false }))}>
							<input type="hidden" name="lang" value={data.lang} />
							<input type="hidden" name="english" value={phrase.english} />
							{#each Object.entries(phrase.file) as [name, words] (name)}
								{const many = $derived(Object.keys(phrase.file).length > 1)}
								{#if many}<span class="label">{FORM[name]}</span>{/if}
								<textarea name="form_{name}" lang={data.lang} rows={Math.min(6, Math.ceil(words.length / 48))} aria-label="{chosen.name} for “{phrase.english}”{many ? `. ${FORM[name]}` : ''}">{phrase.own?.[name as 'other'] ?? words}</textarea>
							{/each}
							<div class="row">
								<button class="btn quiet small">Save</button>
								{#if phrase.own}<span class="muted">Changed by you. It was: <span lang={data.lang}>{phrase.file.other}</span></span>{/if}
							</div>
						</form>
					</li>
				{/each}
			</ul>
		</div>
	</section>
{/if}

<style>
	.reader {
		padding-block: 1rem;
		border-top: 1px solid var(--rule);
	}
	.find {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: 0.75rem 1rem;
	}
	.find .field {
		flex: 1 1 16rem;
		margin: 0;
	}
	.phrases li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 0.5rem 1.5rem;
		padding-block: 1rem;
		border-top: 1px solid var(--rule);
	}
	.phrases p {
		margin: 0;
	}
	.phrases textarea {
		width: 100%;
	}
	@media (max-width: 44rem) {
		.phrases li {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
