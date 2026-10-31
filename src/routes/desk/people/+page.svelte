<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '$app/forms';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import { usePasskey } from '#lib/client/passkey.ts';
	import { formatDay } from '#lib/shared/dates.ts';

	let { data, form }: PageProps = $props();
	let confirmed = $state(false);
	let problem = $state('');
	let role = $state('contributor');

	/** Handing someone real power needs a fresh passkey touch. */
	async function confirmFirst(event: SubmitEvent) {
		if (confirmed) return;
		event.preventDefault();
		const target = event.currentTarget as HTMLFormElement;
		try {
			await usePasskey('confirm');
			confirmed = true;
			target.requestSubmit();
		} catch (error) {
			problem = (error as Error).message;
		}
	}

	const membersOf = (id: string) => data.circleMembers.filter((member) => member.circle_id === id);
</script>

<svelte:head><title>People · Desk</title></svelte:head>

<h1>People</h1>
<p class="lede">Stewards look after the collection. Contributors add drafts. Circles are groups who can see restricted material.</p>

{#if form?.problem || problem}<p class="notice" role="alert">{form?.problem || problem}</p>{/if}
{#if form?.link}
	<div class="made">
		<p class="notice good">Send this to them. There is no password; they will make a passkey.</p>
		<CopyLink value={form.link} />
	</div>
{/if}

<section class="ledger">
	<div class="margin label">Invite someone</div>
	<div class="body">
		<form method="POST" action="?/invite" use:enhance class="row" onsubmit={(event) => role === 'steward' ? confirmFirst(event) : undefined}>
			<input type="hidden" name="collection" value={data.active?.id} />
			<select name="role" aria-label="What they can do" bind:value={role}>
				<option value="contributor">Contributor: can add drafts</option>
				<option value="steward">Steward: looks after the collection</option>
				{#each data.circles as circle (circle.id)}
					<option value={circle.id}>{circle.name}: can see this circle’s material</option>
				{/each}
			</select>
			<button class="btn quiet">Make an invitation</button>
		</form>
		{#if data.pending.length}
			<ul class="rows waiting">
				{#each data.pending as invite (invite.id)}
					<li class="spread">
						<span>{invite.label || 'Invitation'} <span class="label">until {formatDay(invite.expires_at)}</span></span>
						<form method="POST" action="?/cancelInvite" use:enhance>
							<input type="hidden" name="collection" value={data.active?.id} />
							<input type="hidden" name="id" value={invite.id} />
							<button class="link-btn small">Cancel</button>
						</form>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</section>

<section class="ledger">
	<div class="margin label">Team</div>
	<div class="body">
		<ul class="rows">
			{#each data.team as person (person.id)}
				<li class="spread">
					<span>{person.name} <span class="label">{person.role}</span></span>
					<span class="row">
						<form method="POST" action="?/recover" use:enhance onsubmit={confirmFirst}>
							<input type="hidden" name="collection" value={data.active?.id} />
							<input type="hidden" name="member" value={person.id} />
							<button class="link-btn small">New sign-in link</button>
						</form>
						{#if person.id !== data.me}
							<form method="POST" action="?/removeRole" use:enhance>
								<input type="hidden" name="collection" value={data.active?.id} />
								<input type="hidden" name="member" value={person.id} />
								<button class="link-btn small">Remove</button>
							</form>
						{/if}
					</span>
				</li>
			{/each}
		</ul>
	</div>
</section>

<section class="ledger">
	<div class="margin label">Circles</div>
	<div class="body">
		{#each data.circles as circle (circle.id)}
			<div class="circle">
				<h3>{circle.name}</h3>
				{#if circle.description}<p class="muted">{circle.description}</p>{/if}
				<ul class="plain">
					{#each membersOf(circle.id) as member (member.id)}
						<li class="spread">
							<span>{member.name}</span>
							<form method="POST" action="?/leaveCircle" use:enhance>
								<input type="hidden" name="collection" value={data.active?.id} />
								<input type="hidden" name="circle" value={circle.id} />
								<input type="hidden" name="member" value={member.id} />
								<button class="link-btn small">Remove</button>
							</form>
						</li>
					{:else}
						<li class="muted">Nobody yet. Use “Invite someone” above.</li>
					{/each}
				</ul>
			</div>
		{/each}
		<form method="POST" action="?/addCircle" use:enhance class="new">
			<input type="hidden" name="collection" value={data.active?.id} />
			<div class="field"><label for="circle-name">New circle</label><input id="circle-name" name="name" type="text" required placeholder="Families" /></div>
			<div class="field"><label for="circle-description">What it is for <span class="muted">(optional)</span></label><input id="circle-description" name="description" type="text" /></div>
			<button class="btn quiet">Make the circle</button>
		</form>
	</div>
</section>

<style>
	.lede {
		margin-bottom: 1.5rem;
	}
	.made {
		max-width: 44rem;
		margin-bottom: 1.25rem;
	}
	.row select {
		width: auto;
		max-width: 100%;
	}
	.small {
		font-size: 0.925rem;
	}
	.waiting {
		margin-top: 1rem;
	}
	.circle {
		margin-bottom: 1.5rem;
	}
	.circle p {
		margin-bottom: 0.25rem;
	}
	.new {
		max-width: 28rem;
	}
	.notice {
		margin-bottom: 1rem;
	}
</style>
