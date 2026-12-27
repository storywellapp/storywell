<script lang="ts">
	import type { alertsFor } from '#lib/server/alerts.ts';
	import { enhance } from '#lib/client/forms.ts';

	interface Props {
		alerts: NonNullable<Awaited<ReturnType<typeof alertsFor>>>;
		isOwner: boolean;
		problem?: string;
		good?: string;
	}
	let { alerts, isOwner, problem = '', good = '' }: Props = $props();
	const keep = () => ({ update }: { update: (options: { reset: boolean }) => Promise<void> }) => update({ reset: false });
</script>

{#snippet choices()}
	<fieldset>
		<legend>Send me an email</legend>
		<label class="check"><input type="checkbox" name="urgent" checked={alerts.urgent} /> <span><strong>At once,</strong> when someone asks to take something down, or corrects a record about them or their family.</span></label>
		<label class="check"><input type="checkbox" name="daily" checked={alerts.daily} /> <span><strong>Once a day,</strong> if anything new is waiting in the Queue.</span></label>
	</fieldset>
{/snippet}

{#snippet address(first: boolean)}
	<form method="POST" action="?/alertAddress" {@attach enhance(keep)} class="fields">
		{#if first}{@render choices()}{/if}
		<div class="field">
			<label for="alert-address">{first ? 'Your email address' : 'Another address'}</label>
			<input id="alert-address" name="address" type="email" required autocomplete="email" />
			<span class="hint">Only you see it on this site. It is not in copies of the archive.</span>
		</div>
		<div><button class="btn quiet">Send me a code</button></div>
	</form>
{/snippet}

<section class="ledger" id="alerts">
	<div class="margin label">Emails to you</div>
	<div class="body fields">
		{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
		{#if good}<p class="notice good" role="status">{good}</p>{/if}
		{#if !alerts.ready}
			<p>This archive does not send email yet. {#if isOwner}<a href="/desk/settings/mail">Choose how it sends</a>{:else}Its owner can turn that on in Settings.{/if}</p>
		{/if}
		{#if alerts.trouble && !problem}<p class="notice">Your last email was not sent. {alerts.trouble} It is tried again every hour.</p>{/if}

		{#if alerts.asked && alerts.ready}
			<form method="POST" action="?/alertCode" {@attach enhance()} class="field">
				<label for="alert-code">Type the code that went to {alerts.asked}</label>
				<div class="row">
					<input id="alert-code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" required maxlength="12" />
					<button class="btn">Confirm</button>
				</div>
				<span class="hint">It has six numbers and works for 30 minutes. Look in the spam folder too.</span>
			</form>
			<details><summary>Use another address</summary>{@render address(!alerts.address)}</details>
		{:else if alerts.address}
			<form method="POST" action="?/alertChoices" {@attach enhance(keep)} class="fields">
				<p>Emails go to <strong>{alerts.address}</strong>.</p>
				{@render choices()}
				<div><button class="btn quiet">Save</button></div>
			</form>
			<div class="row">
				{#if alerts.ready}<form method="POST" action="?/alertTest" {@attach enhance(keep)}><button class="link-btn">Send me a test</button></form>{/if}
				<form method="POST" action="?/alertForget" {@attach enhance()}><button class="link-btn">Remove this address</button></form>
			</div>
			{#if alerts.ready}<details><summary>Use another address</summary>{@render address(false)}</details>{/if}
		{:else if alerts.ready}
			{@render address(true)}
		{/if}
		<p class="muted hint">An email holds what kind of thing is waiting and how many. It never holds names, titles or what people wrote.</p>
	</div>
</section>

<style>
	.fields {
		display: grid;
		gap: 1.1rem;
		max-width: 38rem;
	}
	.fields p,
	.field {
		margin: 0;
	}
	fieldset {
		border: 0;
		margin: 0;
		padding: 0;
		min-width: 0;
	}
	legend {
		padding: 0;
		margin-bottom: 0.5rem;
		font-weight: 600;
	}
	summary {
		padding-block: 0.4rem;
	}
	details[open] summary {
		margin-bottom: 0.75rem;
	}
	.hint {
		font-size: 0.925rem;
	}
</style>
