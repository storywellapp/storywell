<script lang="ts">
	import type { PageProps } from './$types';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import { formatDay } from '#lib/shared/dates.ts';

	let { data }: PageProps = $props();
	const stateWords: Record<string, string> = {
		received: 'The stewards have your work and will read it soon.',
		accepted: 'The stewards accepted your work and are preparing it.',
		declined: 'The stewards decided not to add this to the collection.',
		withdrawn: 'You withdrew this. It has been removed from view.'
	};
	const itemWords: Record<string, string> = {
		draft: 'Private',
		review: 'Being reviewed',
		published: 'Published',
		withdrawn: 'Withdrawn'
	};
</script>

<svelte:head>
	<title>Your receipt · {data.site.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page narrow">
	<p class="label">Received {formatDay(data.deposit.created_at)}</p>
	<h1>Thank you, {data.deposit.depositor_name}</h1>
	<p class="lede">{stateWords[data.deposit.status]}</p>

	<section class="ledger">
		<div class="margin label">Your work</div>
		<div class="body">
			<ul class="rows">
				{#each data.items as item (item.accession)}
					<li class="spread">
						<span>{item.title}</span>
						<span class="label">{item.accession} · {itemWords[item.status]}</span>
					</li>
				{/each}
			</ul>
		</div>
	</section>

	<section class="ledger">
		<div class="margin label">Keep this page</div>
		<div class="body">
			<p class="muted">This private link is how you check on your work. Anyone with it can withdraw it, so keep it safe.</p>
			<CopyLink value={data.url} />
		</div>
	</section>

	{#if data.deposit.status !== 'withdrawn'}
		<section class="ledger">
			<div class="margin label">Changed your mind?</div>
			<div class="body">
				<p class="muted">You can withdraw at any time. The archive stops showing your work right away.</p>
				<form method="POST" action="?/withdraw"><button class="btn danger">Withdraw my work</button></form>
			</div>
		</section>
	{/if}
</div>

<style>
	.narrow {
		max-width: 46rem;
		padding-block: 3rem;
	}
	h1 {
		margin-block: 0.4rem 1rem;
		font-size: clamp(2.2rem, 5vw, 3.25rem);
	}
	.lede {
		margin-bottom: 2rem;
	}
</style>
