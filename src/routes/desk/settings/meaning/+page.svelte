<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import { onMount } from 'svelte';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { MEANING_BYTES } from '#lib/shared/meaning-model.ts';

	let { data, form }: PageProps = $props();
	let latest = $state<typeof data.progress | null>(null);
	const now = $derived(latest ?? data.progress);
	const cloudflare = $derived(now.home === 'cloudflare');
	const number = (n: number) => n.toLocaleString('en-US');
	const megabytes = (bytes: number) => Math.round(bytes / 1_000_000);

	const TROUBLE = $derived<Record<string, string>>({
		today: 'That is as much as is read in one day, so that your Cloudflare account stays inside its free limits. It goes on tomorrow by itself.',
		used_up: 'Cloudflare says today’s free allowance is used up. It goes on tomorrow by itself.',
		missing: 'This archive is not connected to Cloudflare’s models. Search by meaning cannot work without them.',
		...(cloudflare ? {} : { busy: 'The software could not be fetched or started. This computer tries again every half hour.' })
	});

	let here = true;
	/** Does the work while the page is open. Without it the same work is done bit by bit, every hour. */
	async function work() {
		while (here && data.progress.on) {
			const answer = await fetch('/desk/api/meaning', { method: 'POST' }).catch(() => null);
			if (!answer?.ok) return;
			const said = (await answer.json()) as { more: boolean; progress: typeof data.progress };
			latest = said.progress;
			if (!said.more) return;
			if (said.progress.fetching) await new Promise((resolve) => setTimeout(resolve, 1500));
		}
	}
	onMount(() => {
		work();
		return () => (here = false);
	});
</script>

<svelte:head><title>Search by meaning · Desk</title></svelte:head>

<p><a href="/desk/settings">Settings</a></p>
<div class="page-head"><h1>Search by meaning</h1><HelpLink topic="search-by-meaning" /></div>
<p class="lede">Somebody types “women who worked in the laundry”. A photograph is described as “shirt ironers at the Harbor plant”. The search for words cannot find it. With this turned on, it can be shown.</p>

{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}
{#if form?.off}<p class="notice good" role="status">It is off, and everything it had made is deleted.</p>{/if}

<section class="ledger">
	<div class="margin"><h2 class="label">On or off</h2></div>
	<div class="body">
		{#if !now.home}
			<p>This installation has nothing to read with. It needs Workers AI, which is part of a Cloudflare account, or an archive that runs on a computer of your own.</p>
		{:else if now.on}
			<div role="status">
				{#if now.fetching}
					<p><strong>On.</strong> The software is on its way: {megabytes(now.fetching.got)} of {megabytes(now.fetching.of)} MB.</p>
					<progress max={now.fetching.of} value={now.fetching.got} aria-label="Software fetched"></progress>
				{:else if now.read < now.of}
					<p><strong>On.</strong> {number(now.read)} of {number(now.of)} records are read. People can already find those.</p>
					<progress max={now.of} value={now.read} aria-label="Records read"></progress>
				{:else}
					<p><strong>On.</strong> All {number(now.of)} records are read. New ones, and changes, are read when you save them.</p>
				{/if}
			</div>
			{#if TROUBLE[now.trouble]}<p class="notice">{TROUBLE[now.trouble]}</p>
			{:else if now.fetching || now.read < now.of}<p class="muted">It goes faster while this page is open. You can close it: a part is read every hour, without you.</p>{/if}
			<form method="POST" action="?/off" {@attach enhance(() => async ({ update }) => ((latest = null), update()))}><button class="btn quiet">Turn it off, and delete what it made</button></form>
		{:else}
			<p><strong>Off.</strong> Nothing is read, and nothing is sent.</p>
			<form method="POST" action="?/on" {@attach enhance(() => async ({ update }) => ((latest = null), await update(), work()))}><button class="btn">Turn it on</button></form>
		{/if}
	</div>
</section>

<section class="ledger">
	<div class="margin"><h2 class="label">What people see</h2></div>
	<div class="body">
		<p>The search for words stays as it is, and its results come first. Under them is a list with its own heading, “Close in meaning”. When no record has the words, that list is all there is.</p>
		<p>A recording opens at the minute that was found, and a document at the page.</p>
		<p>Some results will have nothing to do with the question. The page says that software chose them and that nobody has checked.</p>
	</div>
</section>

<section class="ledger">
	<div class="margin"><h2 class="label">Where it happens</h2></div>
	<div class="body">
		{#if cloudflare}
			<p><strong>In your own Cloudflare account.</strong> The words of your public records go to Workers AI, run by Cloudflare, in the account that stores this archive. So does each question that somebody types and sends. Cloudflare says it does not keep them or train with them.</p>
			<p>Only what every visitor can see is sent. A photograph with no description is sent as a small picture, so that it can be found by what is in it.</p>
		{:else}
			<p><strong>On this computer.</strong> Nothing from the archive is sent to anyone, and neither is what people type. When you turn it on, {megabytes(MEANING_BYTES)} MB of software comes in once, from Hugging Face and jsDelivr.</p>
			<p>A photograph with no description cannot be found this way here. Describe it, and it can.</p>
		{/if}
		<p>It never reads private notes, private parts of an interview, fields that only stewards see, or anything from a person who said no to software.{#if cloudflare}{' '}An interview is read only if the narrator said yes to software.{/if}</p>
	</div>
</section>

<section class="ledger">
	<div class="margin"><h2 class="label">What it costs</h2></div>
	<div class="body">
		{#if cloudflare}
			<p>For most archives, nothing. Reading 20,000 records of 200 words takes about a tenth of what Cloudflare gives away each day, and a question takes next to nothing. Past that, a million words cost about a quarter of a cent.</p>
			<p>Up to 10,000 records, pages and minutes of talk are read in a day, so a large archive takes a few days.</p>
		{:else}
			<p>No money. It needs about 1 GB of memory while it works, and gives it back when nobody has searched for ten minutes. The first search after that takes a second or two longer.</p>
			<p>The first reading keeps the computer busy. On an Apple M4, our 64 sample records with their pages took 26 seconds, and a full page of text takes two or three. An older computer takes longer.</p>
		{/if}
	</div>
</section>

<section class="ledger">
	<div class="margin"><h2 class="label">Languages</h2></div>
	<div class="body">
		<p>It works best in English. We asked it 13 questions in Spanish, French, Portuguese, Haitian Creole, Vietnamese, Korean and Chinese about sentences in English, and it put the right one in the first three for 12 of them.</p>
		<p><strong>It failed in Amharic, Swahili and Yoruba.</strong> We asked one question in each. Out of 30 sentences, the right one came 26th, 28th and 16th. If people ask in those languages, do not count on this. In any other language, try a few questions of your own first.</p>
	</div>
</section>

<style>
	h2.label {
		margin: 0;
	}
	.lede {
		max-width: 62ch;
	}
	progress {
		width: min(100%, 28rem);
		height: 0.7rem;
		margin-bottom: 1rem;
		accent-color: var(--accent-text);
	}
	.body p {
		max-width: 66ch;
	}
</style>
