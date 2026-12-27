<script lang="ts">
	import HelpLink from '#lib/components/HelpLink.svelte';
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import { formatDay } from '#lib/shared/dates.ts';

	let { data, form }: PageProps = $props();
	const statusLabel: Record<string, string> = { received: 'Waiting', accepted: 'Accepted', declined: 'Declined', withdrawn: 'Withdrawn' };
	const linkState = (link: { revoked_at: number | null; expires_at: number; uses: number; max_uses: number }) =>
		link.revoked_at ? 'Turned off' : link.expires_at < Date.now() ? 'Expired' : link.uses >= link.max_uses ? 'Used' : 'Open';
</script>

<svelte:head><title>Deposits · Desk</title></svelte:head>

<div class="page-head"><h1>Deposits</h1><HelpLink topic="inviting-someone-to-share-their-work" /></div>
<p class="lede">Someone who wants to share their work does not need an account. Send them a link.</p>

<section class="ledger">
	<div class="margin label">New deposit link</div>
	<div class="body fields">
		{#if form?.link}
			<p class="notice good">Link for {form.label}</p>
			<CopyLink value={form.link} />
		{/if}
		<form method="POST" action="?/create" {@attach enhance()}>
			<input type="hidden" name="collection" value={data.active?.id} />
			<div class="field"><label for="label">Who is this for?</label><input id="label" name="label" type="text" required placeholder="Jordan, for the 2019 thesis" /></div>
			<div class="field"><label for="note">A note they will see <span class="muted">(optional)</span></label><textarea id="note" name="note" rows="2"></textarea></div>
			<div class="pair">
				<div class="field"><label for="days">Works for (days)</label><input id="days" name="days" type="number" value="14" min="1" max="90" /></div>
				<div class="field"><label for="uses">Can be used</label><input id="uses" name="uses" type="number" value="1" min="1" max="100" /></div>
			</div>
			{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}
			<button class="btn quiet">Make the link</button>
		</form>
	</div>
</section>

<section class="ledger">
	<div class="margin label">Received</div>
	<div class="body">
		<ul class="rows">
			{#each data.deposits as deposit (deposit.id)}
				<li class="spread">
					<a href="/desk/deposits/{deposit.id}">{deposit.depositor_name}</a>
					<span class="label">{statusLabel[deposit.status]} · {formatDay(deposit.created_at)}</span>
				</li>
			{:else}
				<li class="muted">Nothing yet.</li>
			{/each}
		</ul>
	</div>
</section>

<section class="ledger">
	<div class="margin label">Links</div>
	<div class="body">
		<ul class="rows">
			{#each data.links as link (link.id)}
				<li class="spread">
					<span>{link.label} <span class="label">{linkState(link)} · used {link.uses} of {link.max_uses}</span></span>
					{#if linkState(link) === 'Open'}
						<form method="POST" action="?/revoke" {@attach enhance()}>
							<input type="hidden" name="collection" value={data.active?.id} />
							<input type="hidden" name="id" value={link.id} />
							<button class="link-btn">Turn off</button>
						</form>
					{/if}
				</li>
			{:else}
				<li class="muted">No links yet.</li>
			{/each}
		</ul>
	</div>
</section>

<style>
	.lede {
		margin-bottom: 1.5rem;
	}
	.fields {
		max-width: 40rem;
	}
	.pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0 0.75rem;
	}
</style>
