<script lang="ts">
	import type { SubmitFunction } from '$app/forms';
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { confirmFirst } from '#lib/client/confirm.ts';
	import { formatDay } from '#lib/shared/dates.ts';
	import { OWN_ADDRESS, OWN_COMMAND } from '#lib/shared/decisions.ts';
	import { SERVICES } from '#lib/shared/helpers.ts';
	import { MODEL_BYTES } from '#lib/shared/reading-model.ts';

	let { data, form }: PageProps = $props();
	const help = $derived(data.help);
	const service = $derived(help.service);
	const known = $derived(SERVICES.find((one) => one.key === service?.company));
	let company = $state<string>('anthropic');
	const about = $derived(SERVICES.find((one) => one.key === company)!);
	let changing = $state(false);
	let trying = $state(false);
	let problem = $state('');
	let ownProblem = $state('');
	let movingOwn = $state(false);
	let decide = $derived<string>(help.decide);

	/** Every job software can do here, and who does it now. */
	const WHERE = $derived<Record<string, string>>({ browser: 'Each steward’s own browser', cloudflare: 'Your own Cloudflare account', service: `${service?.name ?? 'A service'}, with your key`, own: 'Your own computer' });
	const now = $derived([
		{ title: 'Read handwriting', by: WHERE[help.read] },
		{ title: 'Describe a picture', by: WHERE[help.describe] },
		{ title: 'Suggest names, dates, places and subjects', by: WHERE[help.suggest] },
		{ title: 'Draft a translation', by: WHERE[help.translate] },
		{ title: 'Match columns, and look for private details', by: WHERE[help.decide] },
		{ title: 'Draft interview transcripts', by: data.transcripts ? WHERE.cloudflare : undefined, href: '/desk/settings#transcripts' },
		{ title: 'Search by meaning', by: data.meaning === 'here' ? WHERE.own : data.meaning ? WHERE.cloudflare : undefined, href: '/desk/settings/meaning' }
	]);
	const on = $derived(now.filter((job) => job.by));

	const JOBS = $derived([
		{
			key: 'read' as const,
			title: 'Read handwriting',
			text: 'A draft of the words on a page, for one of you to check against the picture.',
			sends: 'A picture of each page',
			free: 'About a fifth of a cent a page, because two models read it. Cloudflare’s free daily allowance covers about 60 pages, and interview transcripts use the same allowance.'
		},
		{
			key: 'describe' as const,
			title: 'Describe a picture',
			text: 'A draft of what a picture shows, for people who cannot see it.',
			sends: 'The picture',
			free: 'About a tenth of a cent a picture, after the free daily allowance.'
		},
		{
			key: 'suggest' as const,
			title: 'Suggest names, dates, places and subjects',
			text: 'A list taken from an item’s own text, each with the words it came from. You use, change or ignore each one.',
			sends: 'The text of the item',
			free: 'About a tenth of a cent a page, after the free daily allowance.'
		},
		{
			key: 'translate' as const,
			title: 'Draft a translation',
			text: 'A first draft of your own words in another language: a title, a description, a tour, an exhibit. Somebody who reads that language checks it, and only then can visitors see it. Agreements and what people say in interviews are never translated this way.',
			sends: 'The words you wrote',
			free: 'At most a cent for a page of text, after the free daily allowance.'
		}
	]);

	const tryOwn: SubmitFunction = async (input) => {
		ownProblem = '';
		await confirmFirst((message) => (ownProblem = message))(input);
		if (ownProblem) return;
		trying = true;
		return async ({ update, result }) => {
			trying = false;
			await update({ reset: false });
			if (result.type === 'success') movingOwn = false;
		};
	};

	const tryIt: SubmitFunction = async (input) => {
		problem = '';
		await confirmFirst((message) => (problem = message))(input);
		if (problem) return;
		trying = true;
		return async ({ update, result }) => {
			trying = false;
			await update({ reset: result.type === 'success' });
			if (result.type === 'success') changing = false;
		};
	};
</script>

<svelte:head><title>Help from software · Desk</title></svelte:head>

<p><a href="/desk/settings">Settings</a></p>
<div class="page-head"><h1>Help from software</h1><HelpLink topic="help-from-software" /></div>
<p class="lede">Software can draft a reading of handwriting, describe a picture, pick out names and dates, match the columns of a list, mark what may be private, and draft a translation. You do not need any of it to run an archive, and all of it is off until you turn it on. What it writes is a draft until one of you has checked it, and visitors never see a draft.</p>

{#if form?.problem || problem}<p class="notice" role="alert">{form?.problem || problem}</p>{/if}
{#if form?.ownAdded}<p class="notice good" role="status">The program on your own computer answered. Now choose below what it may do.</p>{/if}
{#if form?.ownForgotten}<p class="notice good" role="status">The address is deleted, and whatever used it is off.</p>{/if}
{#if form?.saved}<p class="notice good" role="status">Saved.</p>{/if}
{#if form?.added}<p class="notice good" role="status">{service?.name} read the test picture. Now choose below what it may do.</p>{/if}
{#if form?.forgotten}<p class="notice good" role="status">The key is deleted, and whatever used it is off.</p>{/if}

<section class="ledger" id="now">
	<div class="margin"><h2 class="label">What is on now</h2></div>
	<div class="body">
		<p><strong>{on.length ? `${on.length} of ${now.length} jobs ${on.length === 1 ? 'is' : 'are'} on.` : 'Nothing is on. This archive sends nothing to any AI service.'}</strong></p>
		<ul class="plain now">
			<li><span>Read printed pages</span><span class="muted">Your browser, when you ask it to. It comes with Storywell.</span></li>
			{#each now as job (job.title)}
				<li><span>{#if job.href}<a href={job.href}>{job.title}</a>{:else}{job.title}{/if}</span><span class={{ muted: !job.by }}>{job.by ?? 'Off'}</span></li>
			{/each}
		</ul>
		<p class="muted">{service && !service.stopped ? `This archive has a key for ${service.name}, which your organization pays for.` : 'Storywell has no account with OpenAI, Anthropic, Google or anyone else. Those are used only if you put in a key of your own, below. Most archives never need one.'}</p>
	</div>
</section>

<form method="POST" action="?/save" {@attach enhance(() => ({ update }) => update({ reset: false }))}>
	<input type="hidden" name="collection" value={data.active?.id} />
	{#each JOBS as job (job.key)}
		<section class="ledger">
			<div class="margin"><h2 class="label">{job.title}</h2></div>
			<div class="body">
				<fieldset>
					<legend>{job.text}</legend>
					<label class="check"><input type="radio" name={job.key} value="" checked={help[job.key] === ''} /> <span><strong>Off.</strong></span></label>
					{#if job.key === 'read'}
						<label class="check">
							<input type="radio" name={job.key} value="browser" checked={help[job.key] === 'browser'} />
							<span><strong>In this browser.</strong> Nothing is sent to anyone, and it costs nothing. The first time, each computer downloads {Math.round(MODEL_BYTES / 1_000_000)} MB, and reading needs about 4 GB of memory. We have tried it on one Mac, in Chromium, the browser that Chrome is built from. Storywell tells you if a browser cannot do it.</span>
						</label>
					{/if}
					{#if help.cloudflare}
						<label class="check">
							<input type="radio" name={job.key} value="cloudflare" checked={help[job.key] === 'cloudflare'} />
							<span><strong>Your own Cloudflare account.</strong> {job.sends} goes to Workers AI, run by Cloudflare, in the account that stores this archive. {job.free}</span>
						</label>
					{/if}
					{#if service && !service.stopped}
						<label class="check">
							<input type="radio" name={job.key} value="service" checked={help[job.key] === 'service'} />
							<span><strong>{service.name}.</strong> {job.sends} goes to {service.name}, on your own key. {known?.cost}{job.key === 'read' && service.second_model ? ' Each page is read twice, so add the price of the second model.' : ''}</span>
						</label>
					{/if}
				</fieldset>
				{#if job.key !== 'read' && !help.cloudflare && !service}<p class="muted">This needs a service. Add one below.</p>{/if}
			</div>
		</section>
	{/each}
	<section class="ledger">
		<div class="margin"><h2 class="label">Match columns, and look for private details</h2></div>
		<div class="body">
			<fieldset>
				<legend>When you bring in a list, it can suggest where a column goes if Storywell does not recognize the heading. Before you publish, it can mark sentences that may give away something private about a living person. It only picks from choices, and you decide.</legend>
				<label class="check"><input type="radio" name="decide" value="" bind:group={decide} /> <span><strong>Off.</strong></span></label>
				{#if help.own}
					<label class="check"><input type="radio" name="decide" value="own" bind:group={decide} /> <span><strong>Your own computer.</strong> Nothing leaves it, and it costs nothing. It uses the program at {help.own}.</span></label>
				{/if}
				{#if help.cloudflare}
					<label class="check"><input type="radio" name="decide" value="cloudflare" bind:group={decide} /> <span><strong>Your own Cloudflare account.</strong> The headings, or the words of the item, go to Workers AI, run by Cloudflare, in the account that stores this archive. About a tenth of a cent for 12 columns or 24 sentences, after the free daily allowance.</span></label>
				{/if}
				{#if decide}
					<label class="check nested"><input type="checkbox" name="on_review" checked={help.onReview} /> <span>Look for private details without being asked, when a steward opens an item that is ready to approve</span></label>
				{/if}
			</fieldset>
			{#if !help.own && !help.cloudflare}<p class="muted">{data.selfHosted ? 'This needs a program on a computer of your own. It is free, and the steps are below.' : 'This needs your Cloudflare account to be connected to this archive.'}</p>{/if}
			<p class="muted">Interviews are looked at only on your own computer or in your own Cloudflare account, and only when the narrator has said yes to software. The check for private details misses things, so it never takes the place of reading an item yourself.</p>
		</div>
	</section>
	<section class="ledger">
		<div class="margin"><h2 class="label">How much</h2></div>
		<div class="body">
			<div class="field number-field">
				<label for="limit">Most pages a month</label>
				<input id="limit" name="limit" type="number" min="0" max="100000" step="1" value={help.limit} required />
				<span class="hint">This month {help.used} of {help.limit} {help.used === 1 ? 'is' : 'are'} used. A page, a picture, 6,000 letters of text, 12 columns or 24 sentences counts as one. Work in this browser or on your own computer is not counted.</span>
			</div>
			<button class="btn">Save</button>
		</div>
	</section>
</form>

<section class="ledger">
	<div class="margin"><h2 class="label">What to expect</h2></div>
	<div class="body">
		<p>On clear handwriting it gets most words right. On faint, cramped or tabular pages it gets about one word in four wrong, and it does not always know which.</p>
		<p>When two models read a page, Storywell marks the words where they differ, so that you can look there first. In our tests the marks caught about six mistakes in ten. The other words can be wrong too.</p>
		<p>Before a scan that is not open to everyone goes to a service, Storywell asks you each time. Material from someone who said no to software is never sent. The history keeps who asked and which model was used, and never the words.</p>
	</div>
</section>

{#if data.selfHosted}
	<section class="ledger" id="own">
		<div class="margin"><h2 class="label">A program on your own computer</h2></div>
		<div class="body">
			{#if form?.ownProblem || ownProblem}<p class="notice" role="alert">{form?.ownProblem || ownProblem}</p>{/if}
			{#if help.own && !movingOwn}
				<dl><dt>Address</dt><dd class="number">{help.own}</dd></dl>
				<div class="row">
					<button type="button" class="btn quiet" onclick={() => (movingOwn = true)}>Change the address</button>
					<form method="POST" action="?/forgetOwn" {@attach enhance()}><input type="hidden" name="collection" value={data.active?.id} /><button class="link-btn">Delete the address</button></form>
				</div>
			{:else}
				<p>This matches columns and looks for private details without sending anything to a company. It uses a free program called llama.cpp. If the steps look strange to you, ask the person who set up this archive.</p>
				<ol>
					<li>On a Mac, open Terminal and type <code>brew install llama.cpp</code>. For other computers, get it from <a href="https://github.com/ggml-org/llama.cpp/releases" rel="noreferrer">its page</a>.</li>
					<li>
						Start it with this command, and leave it running. The first time, it downloads 1.1 GB.
						<pre><code>{OWN_COMMAND}</code></pre>
					</li>
					<li>Tell Storywell where it is.</li>
				</ol>
				<form method="POST" action="?/own" {@attach enhance(tryOwn)}>
					<input type="hidden" name="collection" value={data.active?.id} />
					<div class="field">
						<label for="own-address">Address</label>
						<input id="own-address" name="address" type="text" required value={help.own || OWN_ADDRESS} autocapitalize="off" autocorrect="off" spellcheck="false" />
						<span class="hint">Leave it as it is if the program runs on the same computer as the archive. It cannot be an address on the internet.</span>
					</div>
					<div class="row">
						<button class="btn" disabled={trying}>{trying ? 'Trying it' : 'Try it and save'}</button>
						{#if movingOwn}<button type="button" class="btn quiet" onclick={() => (movingOwn = false)}>Never mind</button>{/if}
					</div>
					<p class="muted after">It is asked two made-up questions. Nothing from the archive is sent.</p>
				</form>
			{/if}
		</div>
	</section>
{/if}

<section class="ledger" id="service">
	<div class="margin"><h2 class="label">A service you have a key for</h2></div>
	<div class="body">
		{#if service && !changing}
			{#if service.stopped}<p class="notice">The person who put this key in is no longer a steward here, so it is not used any more. Put in a key that belongs to your organization, or delete this one.</p>{/if}
			<dl>
				<dt>Service</dt><dd>{service.name}</dd>
				{#if service.company === 'other'}<dt>Address</dt><dd class="number">{service.address}</dd>{/if}
				<dt>Model</dt><dd class="number">{service.model}</dd>
				{#if service.second_model}<dt>Second model</dt><dd class="number">{service.second_model}</dd>{/if}
				<dt>Since</dt><dd>{formatDay(service.created_at)}</dd>
			</dl>
			{#if known}<p>{known.says}{#if known.link}{' '}<a href={known.link} rel="noreferrer">What {known.name} says</a>{/if}</p>{/if}
			<div class="row">
				<button type="button" class="btn quiet" onclick={() => ((company = service.company), (changing = true))}>Change the service, model or key</button>
				<form method="POST" action="?/forget" {@attach enhance()}><input type="hidden" name="collection" value={data.active?.id} /><button class="link-btn">Delete the key</button></form>
			</div>
		{:else}
			<p>If your organization has an account with one of these companies, Storywell can use it. You pay the company for what you use, and Storywell gets nothing from it.</p>
			<form method="POST" action="?/service" {@attach enhance(tryIt)}>
				<input type="hidden" name="collection" value={data.active?.id} />
				<div class="field">
					<label for="company">Service</label>
					<select id="company" name="company" bind:value={company}>{#each SERVICES as one (one.key)}<option value={one.key}>{one.name}</option>{/each}</select>
				</div>
				<p class="says">{about.says}{#if about.link}{' '}<a href={about.link} rel="noreferrer">What {about.name} says</a>{/if}</p>
				{#key company}
					{#if company === 'other'}
						<div class="field">
							<label for="address">Address</label>
							<input id="address" name="address" type="text" required placeholder={data.selfHosted ? 'http://localhost:11434/v1' : 'https://models.example.org/v1'} autocapitalize="off" autocorrect="off" spellcheck="false" />
							<span class="hint">Any service that uses the OpenAI format. {data.selfHosted ? 'That includes Ollama on this computer or another one in the building.' : 'A model on a computer in your building works only when the archive itself runs on your own computer.'}</span>
						</div>
					{/if}
					<div class="field">
						<label for="model">Model</label>
						<input id="model" name="model" type="text" required value={service?.company === company ? service.model : about.model} placeholder={company === 'other' ? 'gemma4' : ''} autocapitalize="off" autocorrect="off" spellcheck="false" />
						<span class="hint">It must be one that takes pictures. {about.cost}</span>
					</div>
					<div class="field">
						<label for="second">Second model <span class="muted">(optional)</span></label>
						<input id="second" name="second" type="text" value={service?.company === company ? service.second_model : ''} placeholder={about.better} autocapitalize="off" autocorrect="off" spellcheck="false" />
						<span class="hint">With a second model, each page of handwriting is read twice, and the words where the two differ are marked for you.</span>
					</div>
					<div class="field"><label for="key">Key {#if company === 'other'}<span class="muted">(if it needs one)</span>{/if}</label><input id="key" name="key" type="password" required={company !== 'other'} autocomplete="off" /><span class="hint">Storywell locks it away. Nobody can read it here again, and it is in no copy.</span></div>
				{/key}
				<div class="row">
					<button class="btn" disabled={trying}>{trying ? 'Trying it' : 'Try it and save'}</button>
					{#if changing}<button type="button" class="btn quiet" onclick={() => (changing = false)}>Never mind</button>{/if}
				</div>
				<p class="muted after">Each model is sent a small picture of one word. The key is kept if they can read it. Nothing from the archive is sent.</p>
			</form>
		{/if}
	</div>
</section>

<style>
	.now + p {
		margin-top: 1rem;
	}
	.now li {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1.5rem;
		justify-content: space-between;
		padding-block: 0.45rem;
		border-bottom: 1px solid var(--rule);
	}
	h2.label {
		margin: 0;
	}
	.lede {
		margin-bottom: 1.5rem;
	}
	.field,
	.says {
		max-width: 34rem;
	}
	.number-field input {
		max-width: 9rem;
	}
	fieldset {
		border: 0;
		margin: 0;
		padding: 0;
		max-width: 44rem;
	}
	legend {
		padding: 0;
		margin-bottom: 0.4rem;
	}
	.body > p {
		max-width: 44rem;
	}
	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 0.3rem 1.25rem;
		margin: 0 0 1rem;
	}
	dt {
		color: var(--ink-3);
	}
	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.nested {
		margin-left: 1.9rem;
	}
	pre {
		margin: 0.5rem 0;
		padding: 0.75rem;
		border: 1px solid var(--rule);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	li + li {
		margin-top: 0.6rem;
	}
	.after {
		margin-top: 0.75rem;
	}
	.notice {
		margin-bottom: 1rem;
	}
</style>
