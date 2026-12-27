<script lang="ts">
	import type { SubmitFunction } from '$app/forms';
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { confirmFirst } from '#lib/client/confirm.ts';
	import { formatDay } from '#lib/shared/dates.ts';
	import { MAIL_SERVERS } from '#lib/shared/mail.ts';

	let { data, form }: PageProps = $props();
	const mail = $derived(data.mail);
	let chosen = $state<string>('google');
	const server = $derived(MAIL_SERVERS.find((one) => one.key === chosen));
	let changing = $state(false);
	let busy = $state(false);
	let problem = $state('');

	const connect: SubmitFunction = async (input) => {
		await confirmFirst((message) => (problem = message))(input);
		return async ({ update, result }) => {
			await update({ reset: result.type === 'success' });
			if (result.type === 'success') changing = false;
		};
	};
	const test: SubmitFunction = () => {
		busy = true;
		return async ({ update }) => {
			await update({ reset: false });
			busy = false;
		};
	};
</script>

<svelte:head><title>Email alerts · Desk</title></svelte:head>

<p><a href="/desk/settings">Settings</a></p>
<div class="page-head"><h1>Email alerts</h1><HelpLink topic="email-alerts" /></div>
<p class="lede">Stewards can get an email when something is waiting for them. First, choose how this archive sends email. Then each steward chooses on their own account page. Until then, nobody gets anything.</p>

{#if form?.problem || problem}<p class="notice" role="alert">{form?.problem || problem}</p>{/if}
{#if form?.connected}<p class="notice good" role="status">Saved. Now send yourself a test.</p>{/if}
{#if form?.tested}<p class="notice good" role="status">{form.tested} If it does not arrive in a few minutes, look in the spam folder.</p>{/if}
{#if form?.forgotten}<p class="notice good" role="status">The mailbox is disconnected and its password is deleted. No more emails will go out.</p>{/if}

{#if mail}
	<section class="ledger">
		<div class="margin"><h2 class="label">Sending now</h2></div>
		<div class="body">
			<p>From <strong>{mail.sender}</strong>, through {mail.way === 'cloudflare' ? 'your Cloudflare account' : mail.host}. {mail.worked_at ? `It last worked on ${formatDay(mail.worked_at)}.` : 'It has not sent anything yet.'}</p>
			{#if mail.stopped}<p class="notice">Nothing is sent, because the person who connected this no longer owns the archive. Connect it again below.</p>
			{:else if mail.trouble && !form}<p class="notice">The last email was not sent. {mail.trouble}</p>{/if}
			<form method="POST" action="?/test" {@attach enhance(test)} class="field">
				<label for="to">Send me a test</label>
				<div class="row">
					<input id="to" name="to" type="email" required placeholder="you@example.org" autocomplete="email" />
					<button class="btn quiet" disabled={busy}>{busy ? 'Sending' : 'Send'}</button>
				</div>
				<span class="hint">You will see the answer of the mail service here, whatever it is. The address is not kept.</span>
			</form>
			<p>Next, <a href="/account#alerts">choose which emails you get</a>. Every steward can do the same on their account page.</p>
			<div class="row">
				{#if !changing}<button class="link-btn" type="button" onclick={() => (changing = true)}>Change how it sends</button>{/if}
				<form method="POST" action="?/forget" {@attach enhance()}><button class="link-btn">Disconnect and delete the password</button></form>
			</div>
		</div>
	</section>
{/if}

{#if !mail || changing || mail.stopped}
	<form method="POST" action="?/save" {@attach enhance(connect)}>
		<section class="ledger">
			<div class="margin"><h2 class="label">How to send</h2></div>
			<div class="body fields">
				<fieldset>
					<legend>Whose mail service sends the emails?</legend>
					{#each MAIL_SERVERS as one (one.key)}
						<label class="check"><input type="radio" bind:group={chosen} name="service" value={one.key} /> <span>{one.name}</span></label>
					{/each}
					{#if data.cloudflare}
						<label class="check"><input type="radio" bind:group={chosen} name="service" value="cloudflare" /> <span>Cloudflare, if your web address is there</span></label>
					{/if}
				</fieldset>
				<input type="hidden" name="way" value={chosen === 'cloudflare' ? 'cloudflare' : 'smtp'} />

				{#if chosen === 'cloudflare'}
					<p>In the Cloudflare dashboard, open Email Service and add your domain for sending. On the free plan, Cloudflare sends only to addresses that you also confirm in that dashboard. On the paid plan, 3,000 emails a month are included. Cloudflare calls this service a beta.</p>
				{:else if chosen === 'google'}
					<p>You need an app password, which is 16 letters that work only for this. In your Google account, turn on 2-Step Verification, then search for “App passwords” and make one.</p>
				{:else if chosen === 'microsoft'}
					<p>Your administrator has to allow “Authenticated SMTP” for the mailbox. Microsoft has announced that it turns this off for everyone at the end of December 2026, and that administrators can turn it on again for now. If you can choose, use another service.</p>
				{:else}
					<p>Look for “SMTP” or “outgoing mail” in the help pages of your mail service. It gives you the name of a server, a port, a user name and a password.</p>
				{/if}

				<div class="field">
					<label for="sender">The emails come from</label>
					<input id="sender" name="sender" type="email" required placeholder="archive@yourmuseum.org" value={mail?.sender ?? ''} />
				</div>
				{#if chosen !== 'cloudflare'}
					{#key chosen}
						{#if chosen === 'other'}
							<div class="field"><label for="host">Mail server</label><input id="host" name="host" type="text" required placeholder="smtp.example.org" autocapitalize="none" spellcheck="false" /></div>
							<div class="field"><label for="port">Port</label><input id="port" name="port" type="text" inputmode="numeric" value="465" required /><span class="hint">465 or 587. The connection is always locked, so nobody on the way can read the password.</span></div>
						{:else}
							<input type="hidden" name="host" value={server?.host} />
							<input type="hidden" name="port" value={server?.port} />
						{/if}
					{/key}
					<div class="field"><label for="username">User name</label><input id="username" name="username" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" /><span class="hint">Usually the whole email address.</span></div>
					<div class="field"><label for="password">Password for this mailbox</label><input id="password" name="password" type="password" autocomplete="off" /><span class="hint">It is stored locked, and no page shows it again. It is not in copies of the archive.</span></div>
				{/if}
				<div class="row">
					<button class="btn">Save</button>
					{#if changing}<button class="link-btn" type="button" onclick={() => (changing = false)}>Leave it as it is</button>{/if}
				</div>
			</div>
		</section>
	</form>
{/if}

<section class="ledger">
	<div class="margin"><h2 class="label">What an email holds</h2></div>
	<div class="body">
		<p>What kind of thing is waiting, how many there are, and a link to the Queue. Names, titles and what people wrote stay in the archive. Every email has a link that stops them.</p>
	</div>
</section>

<style>
	h2.label {
		margin: 0;
	}
	.lede {
		margin-bottom: 1.5rem;
	}
	.notice {
		margin-bottom: 1rem;
	}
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
	.body > p,
	.body > .field {
		max-width: 38rem;
		margin-bottom: 1.1rem;
	}
</style>
