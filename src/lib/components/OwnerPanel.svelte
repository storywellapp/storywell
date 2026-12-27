<script lang="ts">
	import type { SubmitFunction } from '$app/forms';
	import { enhance } from '#lib/client/forms.ts';
	import { confirmFirst } from '#lib/client/confirm.ts';
	import { formatDay } from '#lib/shared/dates.ts';
	import type { handover } from '#lib/server/owner.ts';

	let {
		owner,
		form
	}: {
		owner: Awaited<ReturnType<typeof handover>> | null;
		form: { ownerProblem?: string; newOwner?: string; stillSteward?: string[]; hasDesk?: boolean } | null;
	} = $props();
	let problem = $state('');

	const list = (titles: string[]) => new Intl.ListFormat('en').format(titles);

	const hand: SubmitFunction = async (input) => {
		await confirmFirst((message) => (problem = message))(input);
		// Someone with no other role is sent away from the Desk on the next load, so let them read what happened first.
		return ({ update, result }) => update({ invalidateAll: result.type !== 'success' || Boolean(result.data?.hasDesk) });
	};
</script>

<section class="ledger" id="owner">
	<div class="margin label">The owner</div>
	<div class="body fields">
		{#if form?.newOwner}
			<div role="status">
				<p class="notice good">{form.newOwner} is now the owner of this archive. You are not the owner any more, on any of your devices.</p>
				{#if form.stillSteward?.length}
					<p>You are still a steward of {list(form.stillSteward)}, and you can see everything inside. To leave a collection, open it in the Desk, come to this page and press <strong>Leave</strong> next to your own name. The last steward of a collection cannot leave, so invite another one first.</p>
				{:else}
					<p>You are not a steward of any collection, so you cannot see inside one. Your own account still works.</p>
				{/if}
				{#if !form.hasDesk}<p><a class="btn quiet" href="/account" data-sveltekit-reload>Go to your account</a></p>{/if}
			</div>
		{:else if owner}
			<p>You are the owner of this archive. The owner looks after its name and settings, makes new collections, and invites the first steward of each. Owning it does not let you see inside a collection.</p>
			<h2 class="h3">Make someone else the owner</h2>
			{#if owner.candidates.length}
				<ul class="plain changes">
					<li>They look after the archive’s settings and its people from that moment.</li>
					<li>You stop being the owner at once, on every device. Only they can give it back.</li>
					<li>Neither of you gains a view of any collection, and everyone stays a steward or contributor where they are now.</li>
					{#if owner.stewardOf.length}
						<li>You stay a steward of {list(owner.stewardOf)}. You can leave afterwards, from this page.</li>
					{/if}
					{#if owner.invites}
						<li>{owner.invites === 1 ? 'One unused invitation' : `${owner.invites} unused invitations`} that you made for collections you are not a steward of will stop working. The new owner can make new ones in Settings.</li>
					{/if}
				</ul>
				<form method="POST" action="?/makeOwner" {@attach enhance(hand)}>
					<div class="field">
						<label for="new-owner">The new owner</label>
						<select id="new-owner" name="member" required>
							<option value="">Choose a person</option>
							{#each owner.candidates as person (person.id)}
								<option value={person.id}>{person.name}, {person.role} of {person.place ?? 'an unlisted collection'}, joined {formatDay(person.joined)}</option>
							{/each}
						</select>
						<span class="hint">You can choose any steward, or a contributor to a collection you look after. They already have a passkey.</span>
					</div>
					{#if problem || form?.ownerProblem}<p class="notice" role="alert">{problem || form?.ownerProblem}</p>{/if}
					<button class="btn quiet">Make them the owner</button>
					<p class="hint">You will be asked for your passkey.</p>
				</form>
			{:else}
				<p>There is nobody to choose yet. The new owner has to be a steward here first, so that they have a passkey of their own. If you have sent an invitation, come back when they have used it. {#if !owner.stewardOf.length}You can make one under <a href="/desk/settings#new-collection">Settings</a>, next to any collection that has no steward yet.{/if}</p>
			{/if}
		{/if}
	</div>
</section>

<style>
	.fields {
		max-width: 44rem;
	}
	h2 {
		margin-block: 1.25rem 0.5rem;
	}
	.changes {
		list-style: disc;
		padding-left: 1.25rem;
		margin-bottom: 1.25rem;
	}
	.notice {
		margin-block: 0.75rem;
	}
	form .hint {
		margin-top: 0.5rem;
	}
</style>
