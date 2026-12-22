<script lang="ts">
	import HelpLink from '#lib/components/HelpLink.svelte';
	import type { PageProps } from './$types';
	import { enhance } from '$app/forms';
	import { confirmFirst } from '#lib/client/confirm.ts';
	import { formatBytes, formatDay } from '#lib/shared/dates.ts';

	let { data, form }: PageProps = $props();
	const stats = $derived(data.stats);
	const copyCount = $derived(data.copies.length + 1);
	let problem = $state('');

</script>

<svelte:head><title>Safekeeping · Desk</title></svelte:head>

<div class="page-head"><h1>Safekeeping</h1><HelpLink topic="keeping-it-safe" /></div>
<p class="lede">An archive that lives in one place can be lost. Keep at least three copies, with one far away.</p>

<div class="dials">
	<div>
		<p class="big">{copyCount}<span class="of"> of 3</span></p>
		<p class="label">Copies known</p>
	</div>
	<div>
		<p class="big">{stats?.files ?? 0}</p>
		<p class="label">Files, {formatBytes(stats?.bytes ?? 0)}</p>
	</div>
	<div>
		<p class="big" class:bad={(stats?.failed ?? 0) > 0}>{stats?.failed ?? 0}</p>
		<p class="label">Damaged files</p>
	</div>
	<div>
		<p class="big">{stats?.checked ?? 0}</p>
		<p class="label">Files checked and sound</p>
	</div>
</div>

{#if (stats?.failed ?? 0) > 0}
	<p class="notice" role="alert">A stored file no longer matches its fingerprint. Restore it from one of your copies.</p>
{/if}
{#if form?.result}
	<p class="notice good" role="status">Checked {form.result.checked} files. {form.result.failed === 0 ? 'All sound.' : `${form.result.failed} damaged.`}</p>
{/if}
{#if form?.problem || problem}<p class="notice" role="alert">{form?.problem || problem}</p>{/if}

<section class="ledger">
	<div class="margin label">Checks</div>
	<div class="body">
		<p class="muted">Storywell re-reads stored files every day and compares them to the fingerprints taken when they arrived.</p>
		<form method="POST" action="?/check" use:enhance>
			<input type="hidden" name="collection" value={data.active?.id} />
			<button class="btn quiet">Check some files now</button>
		</form>
	</div>
</section>

{#if data.pictures > 0}
	<section class="ledger">
		<div class="margin label">Pictures</div>
		<div class="body">
			<p>{data.pictures} {data.pictures === 1 ? 'picture has' : 'pictures have'} no web-size copy.</p>
			<p class="muted">Visitors wait longer for a large original, and cannot see a TIFF at all. Your browser can make the copies. The originals stay as they are.</p>
			<p><a class="btn quiet" href="/desk/scans">Make web copies</a></p>
		</div>
	</section>
{/if}

<section class="ledger">
	<div class="margin label">Make a copy</div>
	<div class="body">
		<p class="muted">This gives you everything, in the standard BagIt format, in a folder on your computer: files, catalog, findings, names and history. It includes restricted material, so keep it safe.</p>
		{#if form?.token}
			<p>Run this on your computer. The key works for 24 hours.</p>
			<pre><code>npx storywell export --from {form.origin} --key {form.token} --to ./{data.active?.prefix.toLowerCase()}-archive</code></pre>
		{:else}
			<form method="POST" action="?/token" use:enhance={confirmFirst((message) => (problem = message))}>
				<input type="hidden" name="collection" value={data.active?.id} />
				<button class="btn quiet">Get an export key</button>
			</form>
			<form method="POST" action="?/cancelKeys" use:enhance class="cancel">
				<input type="hidden" name="collection" value={data.active?.id} />
				<button class="link-btn">Cancel all export keys</button>
			</form>
		{/if}
	</div>
</section>

<section class="ledger">
	<div class="margin label">Where the copies are</div>
	<div class="body">
		<ul class="rows">
			<li class="spread"><span>Cloudflare R2 <span class="label">this archive</span></span><span class="label">live</span></li>
			{#each data.copies as copy (copy.id)}
				<li class="spread">
					<span>{copy.location} {#if copy.keeper}<span class="label">with {copy.keeper}</span>{/if}</span>
					<span class="label">{copy.items} items · {formatDay(copy.made_at)}</span>
				</li>
			{/each}
		</ul>
		<form method="POST" action="?/addCopy" use:enhance class="add">
			<input type="hidden" name="collection" value={data.active?.id} />
			<div class="pair">
				<div class="field"><label for="location">Where it is kept</label><input id="location" name="location" type="text" required placeholder="Drive in the church office safe" /></div>
				<div class="field"><label for="keeper">Who keeps it</label><input id="keeper" name="keeper" type="text" /></div>
			</div>
			<button class="btn quiet">Record this copy</button>
		</form>
	</div>
</section>

<style>
	.lede {
		margin-bottom: 2rem;
	}
	.dials {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
		gap: 1.5rem;
		margin-bottom: 2rem;
	}
	.big {
		font-family: var(--serif);
		font-size: 3rem;
		line-height: 1;
		margin: 0 0 0.3rem;
	}
	.big.bad {
		color: var(--accent-text);
	}
	.of {
		font-size: 1.1rem;
		color: var(--ink-3);
	}
	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
		gap: 0 0.75rem;
		max-width: 44rem;
	}
	.add {
		margin-top: 1rem;
	}
	.cancel {
		margin-top: 0.6rem;
		font-size: 0.925rem;
	}
	pre {
		background: var(--wash);
		padding: 0.75rem;
		overflow-x: auto;
		font: 400 0.8rem/1.5 var(--mono);
	}
	.notice {
		margin-bottom: 1rem;
	}
</style>
