<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import { invalidateAll } from '$app/navigation';
	import { confirmFirst } from '#lib/client/confirm.ts';
	import { createPasskey, usePasskey } from '#lib/client/passkey.ts';
	import AlertChoice from '#lib/components/AlertChoice.svelte';
	import { formatDay } from '#lib/shared/dates.ts';

	let { data, form }: PageProps = $props();
	let label = $state('');
	let problem = $state('');

	async function addDevice() {
		problem = '';
		try {
			await usePasskey('confirm');
			await createPasskey('/auth/device', { label });
			label = '';
			await invalidateAll();
		} catch (error) {
			problem = (error as Error).message;
		}
	}

</script>

<svelte:head><title>Your account</title></svelte:head>

<div class="page wrap cards">
	<h1>{data.viewer.name}</h1>
	{#each data.waiting as use (use.id)}
		<p class="notice">
			You used the safe key of {use.title}. On {formatDay(use.opens_at)} you will be a steward of it{use.whole ? ', and the owner of this archive' : ''}. Come back to this page on that day. Until then, its stewards can say no.
		</p>
	{/each}

	<section class="ledger">
		<div class="margin label">Your name</div>
		<div class="body">
			<form method="POST" action="?/rename" {@attach enhance()} class="row">
				<input name="name" type="text" value={data.viewer.name} aria-label="Your name" required />
				<button class="btn quiet">Save</button>
			</form>
		</div>
	</section>

	<section class="ledger">
		<div class="margin label">Your access</div>
		<div class="body">
			{#each data.roles as role}
				<p>{role.role === 'steward' ? 'Steward' : 'Contributor'} of {role.title}</p>
			{/each}
			{#each data.circles as circle}
				<p>In the {circle.name} circle, {circle.title}</p>
			{/each}
			{#if data.roles.length === 0 && data.circles.length === 0}
				<p class="muted">You can see what is public.</p>
			{/if}
		</div>
	</section>

	{#if data.alerts}<AlertChoice alerts={data.alerts} isOwner={data.viewer.isOwner} problem={form?.alertProblem} good={form?.alertGood} />{/if}

	<section class="ledger">
		<div class="margin label">Passkeys</div>
		<div class="body">
			<ul class="rows">
				{#each data.passkeys as key (key.id)}
					<li class="spread">
						<span>
							{key.label || 'Passkey'}
							<span class="label">added {formatDay(key.created_at)}</span>
						</span>
						{#if data.passkeys.length > 1}
							<form method="POST" action="?/removePasskey" {@attach enhance()}>
								<input type="hidden" name="id" value={key.id} />
								<button class="link-btn">Remove</button>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
			<div class="row add">
				<input type="text" bind:value={label} placeholder="Name this device" aria-label="Device name" />
				<button class="btn quiet" onclick={addDevice}>Add a passkey</button>
			</div>
			<p class="muted hint">Add a second device so that losing one does not lock you out.</p>
		</div>
	</section>

	<section class="ledger">
		<div class="margin label">Recovery code</div>
		<div class="body">
			{#if form?.recoveryCode}
				<p class="notice good">Your new code, shown once: <strong class="number">{form.recoveryCode}</strong></p>
			{:else}
				<form method="POST" action="?/newCode" {@attach enhance(confirmFirst((message) => (problem = message)))}>
					<button class="btn quiet">Make a new code</button>
				</form>
				<p class="muted hint">The old code stops working.</p>
			{/if}
		</div>
	</section>

	{#if problem || form?.problem}<p class="notice" role="alert">{problem || form?.problem}</p>{/if}

	<section class="ledger">
		<div class="margin label">Leave</div>
		<div class="body">
			<form method="POST" action="?/signOut">
				<button class="btn quiet">Sign out</button>
			</form>
		</div>
	</section>
</div>

<style>
	.wrap {
		padding-block: 3rem;
	}
	h1 {
		margin-bottom: 2.5rem;
	}
	.add {
		margin-top: 1rem;
	}
	.add input {
		flex: 1 1 12rem;
		width: auto;
	}
	form.row input {
		flex: 1 1 14rem;
		width: auto;
	}
	.hint {
		font-size: 0.925rem;
		margin-top: 0.5rem;
	}
	.body p {
		margin-bottom: 0.3rem;
	}
</style>
