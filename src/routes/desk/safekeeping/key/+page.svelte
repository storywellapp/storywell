<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import { confirmFirst } from '#lib/client/confirm.ts';
	import { formatDay } from '#lib/shared/dates.ts';

	let { data, form }: PageProps = $props();
	let problem = $state('');
	const today = formatDay(Date.now());
</script>

<svelte:head><title>The safe key · Desk</title></svelte:head>

{#if form?.code}
	<article class="sheet">
		<p class="label">Keep this sheet with your organization’s important papers</p>
		<h1>Safe key of {data.active?.title}</h1>
		<p class="code number">{form.code}</p>
		<h2>What this is</h2>
		<p>
			{data.active?.title} is an online archive at <strong>{data.origin.replace(/^https?:\/\//, '')}</strong>. The people who look after it sign in with a passkey on their own phone or computer. If they have all gone, this code lets someone new take their place.
		</p>
		<h2>How to use it</h2>
		<ol>
			<li>On a phone or computer that you will keep using, open <strong>{data.origin.replace(/^https?:\/\//, '')}/recover</strong></li>
			<li>Type the code above. Capitals and dashes do not matter.</li>
			<li>Write your name, and follow the device when it asks for your face, your fingerprint or its passcode.</li>
			<li>Wait {data.waitDays} days, then open <strong>{data.origin.replace(/^https?:\/\//, '')}/account</strong> on the same device. You are now a steward of the archive{form.whole ? ', and its owner' : ''}.</li>
			<li>Open Safekeeping there. It lists the accounts behind the archive, and asks you to make a new safe key, because this one works once.</li>
		</ol>
		<p>The wait is there so that a steward who has not gone can say no.</p>
		<p class="label">Made on {today} by {data.viewer.name}{form.keptWhere ? `. Kept in: ${form.keptWhere}` : ''}</p>
	</article>
	<div class="row">
		<button type="button" class="btn" onclick={() => window.print()}>Print it</button>
		<a class="btn quiet" href="/desk/safekeeping">I have printed it</a>
	</div>
	<p class="muted after">The code is shown only now. Do not keep it in an email or on a shared drive, because anyone who can read it there can use it.</p>
{:else}
	<p><a href="/desk/safekeeping">Safekeeping</a></p>
	<h1>The safe key</h1>
	<p class="lede">A code on paper that belongs to your organization, and not to any one person. It lets somebody new look after the archive when everyone who could sign in has gone.</p>
	{#if problem || form?.problem}<p class="notice" role="alert">{problem || form?.problem}</p>{/if}

	<section class="ledger">
		<div class="margin"><h2 class="label">How it works</h2></div>
		<div class="body">
			<p>Whoever has the code opens this archive, types it in and makes a passkey of their own. They become a steward {data.waitDays} days later.</p>
			<p>During those days every steward sees a notice on the Desk, and any of them can stop it. So a stolen sheet opens nothing while someone is still here.</p>
			<p>It speaks for the steward who made it. If that person stops being a steward, the key ends, and this page asks for a new one.</p>
		</div>
	</section>
	<section class="ledger">
		<div class="margin"><h2 class="label">{data.key ? 'Your key' : 'Make one'}</h2></div>
		<div class="body">
			{#if data.key}
				<p>Made on {formatDay(data.key.created_at)} by {data.key.made_by}{data.key.kept_where ? `. It is kept in “${data.key.kept_where}”` : ''}. {data.key.whole ? 'It also hands over the whole installation.' : ''}</p>
				<p class="muted">The code itself is not stored, so it cannot be shown again. If the sheet is lost, make a new key. The old one stops working at once.</p>
			{/if}
			<form method="POST" action="?/make" {@attach enhance(confirmFirst((message) => (problem = message)))}>
				<input type="hidden" name="collection" value={data.active?.id} />
				<div class="field">
					<label for="where">Where the sheet will be kept</label>
					<input id="where" name="where" type="text" required placeholder="Locked drawer in the director’s office" />
					<span class="hint">The other stewards can read this. It says where to look, and not what the code is.</span>
				</div>
				{#if data.isOwner}
					<label class="check">
						<input type="checkbox" name="whole" value="yes" checked />
						<span>It also hands over the installation. Whoever uses it becomes the owner in your place, and can change the settings of the whole archive.</span>
					</label>
				{/if}
				<button class="btn">{data.key ? 'Make a new key' : 'Make the key'}</button>
			</form>
		</div>
	</section>
{/if}

<style>
	h2.label {
		margin: 0;
	}
	.lede {
		margin-bottom: 1.5rem;
	}
	.field {
		max-width: 34rem;
	}
	.sheet {
		max-width: 42rem;
		padding: clamp(1.25rem, 4vw, 2.5rem);
		border: 1px solid var(--rule-2);
		margin-bottom: 1.25rem;
	}
	.sheet h2 {
		font-size: 1.15rem;
		margin: 1.5rem 0 0.4rem;
	}
	.sheet ol {
		list-style: decimal;
		padding-left: 1.3em;
	}
	.sheet li + li {
		margin-top: 0.4rem;
	}
	.code {
		font-size: clamp(1.05rem, 4.6vw, 1.7rem);
		letter-spacing: 0.04em;
		padding: 0.9rem 1rem;
		margin-block: 1rem;
		border: 2px solid var(--ink);
		text-align: center;
		overflow-wrap: anywhere;
	}
	.after {
		margin-top: 0.75rem;
	}
	.notice {
		margin-bottom: 1rem;
	}
	@media print {
		.sheet {
			border: 0;
			padding: 0;
			max-width: none;
		}
		.row,
		.after {
			display: none;
		}
	}
</style>
