<script lang="ts">
	import HelpLink from '#lib/components/HelpLink.svelte';
	import CheckCopy from '#lib/components/copies/CheckCopy.svelte';
	import MakeCopy from '#lib/components/copies/MakeCopy.svelte';
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import { confirmFirst } from '#lib/client/confirm.ts';
	import { formatBytes, formatDay } from '#lib/shared/dates.ts';

	let { data, form }: PageProps = $props();
	const files = $derived(data.files);
	const done = $derived(data.checks.filter((check) => check.done).length);
	let problem = $state('');
	const folder = $derived(`${data.active?.prefix.toLowerCase() || 'my'}-archive`);
	const command = $derived(`node storywell.mjs export --from ${data.origin} --key ${form?.token} --to ${folder}`);
	let copied = $state(false);

	async function copy() {
		await navigator.clipboard.writeText(command);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
</script>

<svelte:head><title>Safekeeping · Desk</title></svelte:head>

<div class="page-head"><h1>Safekeeping</h1><HelpLink topic="keeping-it-safe" /></div>
<p class="lede">The one person with the password can move away. The credit card that pays for the account can expire. A company can close. When every line below has a check mark, your archive survives all three.</p>

{#if files.failed > 0}
	<p class="notice" role="alert">{files.failed === 1 ? 'A stored file no longer matches its' : `${files.failed} stored files no longer match their`} fingerprint. Restore {files.failed === 1 ? 'it' : 'them'} from one of your copies.</p>
{/if}
{#if form?.problem || problem}<p class="notice" role="alert">{form?.problem || problem}</p>{/if}

<section class="ledger" aria-labelledby="checks">
	<div class="margin">
		<h2 id="checks" class="label">Is it safe?</h2>
		<p class="big">{done}<span class="of"> of {data.checks.length}</span></p>
	</div>
	<div class="body">
		<ul class="rows checks">
			{#each data.checks as check (check.key)}
				<li class={{ done: check.done }}>
					<span class="mark" aria-hidden="true">{check.done ? '✓' : ''}</span>
					<div>
						<p class="title">{check.title}<span class="visually-hidden">{check.done ? ', done' : ', not yet'}</span></p>
						<p class="muted">{check.note}</p>
					</div>
					<a href={check.href}>{check.action}</a>
				</li>
			{/each}
		</ul>
	</div>
</section>

<section class="ledger" id="copy">
	<div class="margin"><h2 class="label">Make a copy</h2></div>
	<div class="body">
		{#key data.active?.id}<MakeCopy collection={data.active?.id ?? ''} title={data.active?.title ?? 'Archive'} />{/key}
	</div>
</section>

<section class="ledger" id="check">
	<div class="margin"><h2 class="label">Check a copy</h2></div>
	<div class="body"><CheckCopy /></div>
</section>

<section class="ledger">
	<div class="margin"><h2 class="label">Where the copies are</h2></div>
	<div class="body">
		<ul class="rows">
			<li class="spread"><span>{data.selfHosted ? 'The computer this archive runs on' : 'Cloudflare'} <span class="label">this archive</span></span><span class="label">live</span></li>
			{#if data.home}
				<li class="spread">
					<span>{data.home.company} <span class="label">every night</span></span>
					<span class="label">{data.home.whole_at ? `complete on ${formatDay(data.home.whole_at)}` : 'being filled'}</span>
				</li>
			{/if}
			{#each data.copies as copy (copy.id)}
				<li class="spread">
					<span>{copy.location} {#if copy.keeper}<span class="label">with {copy.keeper}</span>{/if}</span>
					<span class="end">
						<span class="label">{copy.items} items · {formatDay(copy.made_at)}</span>
						<form method="POST" action="?/dropCopy" {@attach enhance()}>
							<input type="hidden" name="collection" value={data.active?.id} />
							<input type="hidden" name="id" value={copy.id} />
							<button class="link-btn" aria-label="Gone: take {copy.location} off this list">Gone</button>
						</form>
					</span>
				</li>
			{/each}
		</ul>
		<details>
			<summary>Write down a copy somebody else made</summary>
			<form method="POST" action="?/addCopy" {@attach enhance()}>
				<input type="hidden" name="collection" value={data.active?.id} />
				<div class="pair">
					<div class="field"><label for="location">Where it is kept</label><input id="location" name="location" type="text" required placeholder="Drive in the church office safe" /></div>
					<div class="field"><label for="keeper">Who keeps it</label><input id="keeper" name="keeper" type="text" /></div>
				</div>
				<button class="btn quiet">Write it down</button>
			</form>
		</details>
	</div>
</section>

<section class="ledger" id="files">
	<div class="margin"><h2 class="label">The files here</h2></div>
	<div class="body">
		<p>
			{files.files} {files.files === 1 ? 'file' : 'files'}, {formatBytes(files.bytes)}. {files.sound ? `${files.sound} read again and sound` : 'None has been read again yet'}{files.failed ? `, ${files.failed} damaged` : ''}.
		</p>
		<p class="muted">When a file arrives, Storywell takes its fingerprint, a number that changes if even one letter of the file does. Every day it reads some of the files again, from beginning to end, and compares.</p>
		{#if files.unread > 0}<p class="notice">{files.unread} {files.unread === 1 ? 'file is' : 'files are'} so large that the server did not get to the end of {files.unread === 1 ? 'it' : 'them'}. Make a copy: that reads every file to the end.</p>{/if}
		{#if form?.result}
			<p class="notice good" role="status">Read {form.result.checked} {form.result.checked === 1 ? 'file' : 'files'}. {form.result.failed === 0 ? 'All sound.' : `${form.result.failed} damaged.`}</p>
		{/if}
		<form method="POST" action="?/check" {@attach enhance()}>
			<input type="hidden" name="collection" value={data.active?.id} />
			<button class="btn quiet">Read some of them now</button>
		</form>
		{#if data.pictures > 0}
			<p class="apart">{data.pictures} {data.pictures === 1 ? 'picture has' : 'pictures have'} no web-size copy. <a href="/desk/scans">Make {data.pictures === 1 ? 'it' : 'them'}</a> <span class="muted">Visitors wait longer for a large original, and cannot see a TIFF at all.</span></p>
		{/if}
	</div>
</section>

<section class="ledger">
	<div class="margin"><h2 class="label">For your calendar</h2></div>
	<div class="body">
		<p class="muted">When the web address must be renewed, when the card that pays runs out, and a yearly day to make a copy. The dates come from the accounts sheet.</p>
		<p><a class="btn quiet" href="/desk/safekeeping/reminders.ics" download>Add the reminders</a></p>
	</div>
</section>

<section class="ledger">
	<div class="margin"><h2 class="label">For technical people</h2></div>
	<div class="body">
		<p class="muted">The same copy can be made from a terminal or on a schedule, in the BagIt format that libraries use to hand collections over. A second run fetches only what is new.</p>
		{#if form?.token}
			<ol class="copying">
				<li>Install <a href="https://nodejs.org/" rel="noreferrer">Node.js</a> if this computer does not have it, and download <a href="/storywell.mjs" download="storywell.mjs">storywell.mjs</a>.</li>
				<li>
					Run this where you saved it. The key in it opens everything and works for 24 hours, so do not send it to anyone.
					<pre><code>{command}</code></pre>
					<button type="button" class="btn quiet" onclick={copy}>{copied ? 'Copied' : 'Copy the line'}</button>
				</li>
				<li>
					To check the copy again, this year or in ten years:
					<pre><code>node storywell.mjs verify {folder}</code></pre>
				</li>
			</ol>
		{:else}
			<form method="POST" action="?/token" {@attach enhance(confirmFirst((message) => (problem = message)))}>
				<input type="hidden" name="collection" value={data.active?.id} />
				<button class="btn quiet">Get a key for the terminal</button>
			</form>
		{/if}
		<form method="POST" action="?/cancelKeys" {@attach enhance()} class="cancel">
			<input type="hidden" name="collection" value={data.active?.id} />
			<button class="link-btn">End all keys that are out</button>
		</form>
	</div>
</section>

<style>
	h2.label {
		margin: 0;
	}
	.lede {
		margin-bottom: 2rem;
	}
	.big {
		font-family: var(--title);
		font-weight: var(--title-weight);
		font-size: 3rem;
		line-height: 1;
		margin: 0.6rem 0 0;
	}
	.of {
		font-size: 1.1rem;
		color: var(--ink-3);
	}
	.checks li {
		display: grid;
		grid-template-columns: 1.5rem 1fr auto;
		align-items: baseline;
		gap: 0 0.75rem;
	}
	.checks p {
		margin: 0;
	}
	.checks .title {
		font-weight: 600;
	}
	.checks a {
		white-space: nowrap;
	}
	.mark {
		display: inline-grid;
		place-items: center;
		align-self: start;
		margin-top: 0.2rem;
		width: 1.25rem;
		height: 1.25rem;
		border: 1px solid var(--rule-2);
		border-radius: 50%;
		font-size: 0.8rem;
		line-height: 1;
	}
	.done .mark {
		background: var(--ink);
		border-color: var(--ink);
		color: var(--paper);
	}
	.end {
		display: flex;
		align-items: baseline;
		gap: 0.9rem;
	}
	details {
		margin-top: 1rem;
	}
	details form {
		margin-top: 0.75rem;
	}
	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
		gap: 0 0.75rem;
		max-width: 44rem;
	}
	.apart {
		margin-top: 1.25rem;
	}
	.copying {
		list-style: decimal;
		padding-left: 1.4em;
		max-width: 44rem;
	}
	.copying li + li {
		margin-top: 0.9rem;
	}
	pre {
		margin-block: 0.4rem;
		background: var(--wash);
		padding: 0.75rem;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		font: 400 0.8rem/1.5 var(--mono);
	}
	.cancel {
		margin-top: 0.6rem;
		font-size: 0.925rem;
	}
	.notice {
		margin-block: 1rem;
	}
	@media (max-width: 34rem) {
		.checks li {
			grid-template-columns: 1.5rem 1fr;
		}
		.checks a {
			grid-column: 2;
		}
	}
</style>
