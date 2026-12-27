<script lang="ts">
	import HelpLink from '#lib/components/HelpLink.svelte';
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import OwnerPanel from '#lib/components/OwnerPanel.svelte';
	import { confirmFirst } from '#lib/client/confirm.ts';
	import { formatDay } from '#lib/shared/dates.ts';

	let { data, form }: PageProps = $props();
	let problem = $state('');
	const report = (message: string) => (problem = message);

	const stewards = $derived(data.team.filter((person) => person.role === 'steward').length);
	const membersOf = (id: string) => data.circleMembers.filter((member) => member.circle_id === id);
</script>

<svelte:head><title>People · Desk</title></svelte:head>

<div class="page-head"><h1>People</h1><HelpLink topic="who-can-see-what" /></div>
<p class="lede">Stewards look after the collection. Contributors add drafts. Circles are groups who can see restricted material.</p>

{#if form?.problem || problem}<p class="notice" role="alert">{form?.problem || problem}</p>{/if}
{#if form?.stopped?.nightly}<p class="notice" role="status">They set up the nightly copy at {form.stopped.nightly}. Nothing more is sent there until one of you says that the account belongs to your organization. <a href="/desk/safekeeping/nightly">Look at the nightly copy</a></p>{/if}
{#if form?.stopped?.software}<p class="notice" role="status">They put in the key for help from software, so that service is not used any more. <a href="/desk/settings/helpers">Look at help from software</a></p>{/if}
{#if form?.link}
	<div class="made">
		<p class="notice good">Send this to them. There is no password; they will make a passkey.</p>
		<CopyLink value={form.link} />
	</div>
{/if}

{#if data.isSteward}
<section class="ledger">
	<div class="margin label">Invite someone</div>
	<div class="body">
		<form method="POST" action="?/invite" class="row" {@attach enhance(confirmFirst(report, (form) => form.get('role') === 'steward'))}>
			<input type="hidden" name="collection" value={data.active?.id} />
			<select name="role" aria-label="What they can do">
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
						<span>{invite.label.replace(/^You are invited to/, 'Invitation to') || 'Invitation'} <span class="label">until {formatDay(invite.expires_at)}</span></span>
						<form method="POST" action="?/cancelInvite" {@attach enhance()}>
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
						<form method="POST" action="?/recover" {@attach enhance(confirmFirst(report))}>
							<input type="hidden" name="collection" value={data.active?.id} />
							<input type="hidden" name="member" value={person.id} />
							<button class="link-btn small">New sign-in link</button>
						</form>
						{#if person.id !== data.me}
							<form method="POST" action="?/removeRole" {@attach enhance()}>
								<input type="hidden" name="collection" value={data.active?.id} />
								<input type="hidden" name="member" value={person.id} />
								<button class="link-btn small">Remove</button>
							</form>
						{:else if stewards > 1}
							<form method="POST" action="?/removeRole" {@attach enhance(({ cancel }) => { if (!confirm(`Leave ${data.active?.title}? You will not be able to see inside it, and only one of its stewards can invite you back.`)) cancel(); })}>
								<input type="hidden" name="collection" value={data.active?.id} />
								<input type="hidden" name="member" value={person.id} />
								<button class="link-btn small">Leave</button>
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
				<h2 class="h3">{circle.name}</h2>
				{#if circle.description}<p class="muted">{circle.description}</p>{/if}
				<ul class="plain">
					{#each membersOf(circle.id) as member (member.id)}
						<li class="spread">
							<span>{member.name}</span>
							<form method="POST" action="?/leaveCircle" {@attach enhance()}>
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
		<form method="POST" action="?/addCircle" {@attach enhance()} class="new">
			<input type="hidden" name="collection" value={data.active?.id} />
			<div class="field"><label for="circle-name">New circle</label><input id="circle-name" name="name" type="text" required placeholder="Families" /></div>
			<div class="field"><label for="circle-description">What it is for <span class="muted">(optional)</span></label><input id="circle-description" name="description" type="text" /></div>
			<button class="btn quiet">Make the circle</button>
		</form>
	</div>
</section>
{/if}

{#if data.owner || form?.newOwner}<OwnerPanel owner={data.owner} {form} />{/if}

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
