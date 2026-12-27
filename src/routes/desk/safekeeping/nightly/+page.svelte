<script lang="ts">
	import type { SubmitFunction } from '$app/forms';
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import { invalidateAll } from '$app/navigation';
	import Going from '#lib/components/copies/Going.svelte';
	import { confirmFirst } from '#lib/client/confirm.ts';
	import { send } from '#lib/client/send.ts';
	import { formatDay, formatMoment } from '#lib/shared/dates.ts';
	import { COMPANIES } from '#lib/shared/storage.ts';

	let { data, form }: PageProps = $props();
	let company = $state<string>('backblaze');
	const about = $derived(COMPANIES.find((one) => one.key === company)!);
	let at = $state<{ done: number; total: number } | null>(null);
	let problem = $state('');
	let changing = $state(false);

	const trySave: SubmitFunction = async (input) => {
		await confirmFirst((message) => (problem = message))(input);
		return async ({ update, result }) => {
			await update({ reset: false });
			if (result.type !== 'success') return;
			changing = false;
			await sendNow();
		};
	};

	async function sendNow() {
		problem = '';
		at = { done: data.home?.files_done ?? 0, total: data.home?.files_total ?? 0 };
		try {
			for (;;) {
				const sent = await send<{ done: number; total: number; whole: boolean; problem: string }>('/desk/api/second-home', { collection: data.active?.id });
				at = { done: sent.done, total: sent.total };
				if (sent.problem) problem = sent.problem;
				if (sent.whole || sent.problem) break;
			}
		} catch (error) {
			problem = (error as Error).message;
		} finally {
			at = null;
			await invalidateAll();
		}
	}
</script>

<svelte:head><title>A second copy every night · Desk</title></svelte:head>

<p><a href="/desk/safekeeping">Safekeeping</a></p>
<h1>A second copy every night</h1>
<p class="lede">
	Storywell can keep this collection in a second place, at another company, and bring it up to date every night. If anything happens to {data.selfHosted ? 'this computer' : 'Cloudflare, or to your account there'}, everything is still in an account your organization owns.
</p>

{#if form?.problem || problem}<p class="notice" role="alert">{form?.problem || problem}</p>{/if}

{#if data.home && !changing}
	<section class="ledger">
		<div class="margin"><h2 class="label">Now</h2></div>
		<div class="body">
			{#if at}
				<Going words={at.total ? `${at.done} of ${at.total} files are there` : 'Starting'} value={at.done} max={at.total} />
			{:else}
				<p>
					{#if data.home.stopped}
						<strong>It has stopped.</strong> The person who set this up is no longer a steward here, and nothing has been sent since they left. If the account at {data.home.company} belongs to your organization, let it go on. If it was their own, use other storage, and ask them to delete what is there.
					{:else if data.home.problem}
						<strong>It is not working.</strong> {data.home.problem}
					{:else if data.home.whole_at && data.home.files_done >= data.home.files_total}
						<strong>Everything is there.</strong> {data.home.files_total} files and the whole catalog, on {formatMoment(data.home.whole_at)}.
					{:else}
						<strong>{data.home.files_done} of {data.home.files_total} files are there.</strong> The rest follows by itself, a part every hour. To have it all today, press the button and leave this page open.
					{/if}
				</p>
				<div class="row">
					{#if data.home.stopped}
						<form method="POST" action="?/keep" {@attach enhance(trySave)}><input type="hidden" name="collection" value={data.active?.id} /><button class="btn">The account is ours. Go on</button></form>
					{:else}<button type="button" class="btn" onclick={sendNow}>Copy now</button>{/if}
					<button type="button" class="btn quiet" onclick={() => (changing = true)}>Use other storage, or a new key</button>
				</div>
			{/if}
		</div>
	</section>
	<section class="ledger">
		<div class="margin"><h2 class="label">Where it is</h2></div>
		<div class="body">
			<dl>
				<dt>Company</dt><dd>{data.home.company}</dd>
				<dt>Bucket</dt><dd class="number">{data.home.bucket}{data.home.folder ? `, in the folder ${data.home.folder}` : ''}</dd>
				<dt>Address</dt><dd class="number">{data.home.endpoint.replace('https://', '')}</dd>
				<dt>Since</dt><dd>{formatDay(data.home.created_at)}</dd>
			</dl>
			<p class="muted">To get it back, sign in at that company and download the folder. START-HERE.html in it opens the whole archive in a browser, and “Bring in a copy” makes a new archive from it.</p>
		</div>
	</section>
	<section class="ledger">
		<div class="margin"><h2 class="label">How it works</h2></div>
		<div class="body">
			<p>Only what is new or changed is sent. Each file goes with its fingerprint, and the other company refuses it if a single byte is off. Every night a few files are fetched back and compared.</p>
			<p>A file deleted for good here stays there for {data.keptDays} days. The catalog of each month stays, so a mistake found late can still be undone.</p>
			<form method="POST" action="?/forget" {@attach enhance(confirmFirst((message) => (problem = message)))}>
				<input type="hidden" name="collection" value={data.active?.id} />
				<button class="link-btn">Stop the nightly copy</button> <span class="muted">What is there stays there.</span>
			</form>
		</div>
	</section>
{:else}
	<form method="POST" action="?/save" {@attach enhance(trySave)}>
		<input type="hidden" name="collection" value={data.active?.id} />
		<section class="ledger">
			<div class="margin"><h2 class="label">1. The company</h2></div>
			<div class="body">
				<div class="field">
					<label for="company">Which one</label>
					<select id="company" name="company" bind:value={company}>
						{#each COMPANIES as one (one.key)}<option value={one.key}>{one.name}</option>{/each}
					</select>
					<span class="hint">All of these charge by how much you keep. Storywell has no part in it and gets nothing from them.</span>
				</div>
				<ol>
					{#each about.steps as step (step)}<li>{step}</li>{/each}
				</ol>
			</div>
		</section>
		<section class="ledger">
			<div class="margin"><h2 class="label">2. The storage</h2></div>
			<div class="body">
				<div class="field"><label for="endpoint">Address</label><input id="endpoint" name="endpoint" type="text" required placeholder={about.example} autocapitalize="off" autocorrect="off" spellcheck="false" /></div>
				{#if company === 'other'}
					<div class="field"><label for="region">Region</label><input id="region" name="region" type="text" placeholder="us-east-1" autocapitalize="off" spellcheck="false" /><span class="hint">Leave it empty if the company does not name one.</span></div>
				{/if}
				<div class="field"><label for="bucket">Name of the bucket</label><input id="bucket" name="bucket" type="text" required autocapitalize="off" spellcheck="false" /></div>
				<div class="field"><label for="folder">Folder in it</label><input id="folder" name="folder" type="text" value={data.active?.slug} autocapitalize="off" spellcheck="false" /></div>
			</div>
		</section>
		<section class="ledger">
			<div class="margin"><h2 class="label">3. The key</h2></div>
			<div class="body">
				<div class="field"><label for="keyId">Key ID</label><input id="keyId" name="keyId" type="text" required autocomplete="off" spellcheck="false" /></div>
				<div class="field"><label for="secret">Secret key</label><input id="secret" name="secret" type="password" required autocomplete="off" /><span class="hint">Storywell locks it away. Nobody can read it here again, and it is in no copy.</span></div>
				<div class="row">
					<button class="btn">Try it and start</button>
					{#if changing}<button type="button" class="btn quiet" onclick={() => (changing = false)}>Never mind</button>{/if}
				</div>
				<p class="muted after">A small file is written there, read back and removed. If that works, copying begins.</p>
			</div>
		</section>
	</form>
{/if}

<style>
	h2.label {
		margin: 0;
	}
	.lede {
		margin-bottom: 1.5rem;
	}
	.field {
		max-width: 30rem;
	}
	ol {
		list-style: decimal;
		padding-left: 1.3em;
		max-width: 44rem;
	}
	li + li {
		margin-top: 0.35rem;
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
	.after {
		margin-top: 0.75rem;
	}
	.notice {
		margin-bottom: 1rem;
	}
</style>
