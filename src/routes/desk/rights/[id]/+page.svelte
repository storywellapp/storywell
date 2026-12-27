<script lang="ts">
	import type { PageProps } from './$types';
	import { type SubmitFunction } from '$app/forms';
	import { enhance } from '#lib/client/forms.ts';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { hashBlob, uploadBlob } from '#lib/client/intake.ts';
	import { PERMISSION_STATES } from '#lib/shared/basis.ts';

	let { data, form }: PageProps = $props();
	const permission = $derived(data.permission);
	let sending = $state(false);
	let problem = $state('');

	/** The letter goes up the same way a scan does, and then its name is written beside the owner's. */
	const keep: SubmitFunction = async ({ formData, formElement, cancel }) => {
		const file = formData.get('letter');
		formData.delete('letter');
		if (!(file instanceof File) || !file.size) return cancel();
		sending = true;
		problem = '';
		try {
			const sha256 = await hashBlob(file);
			await uploadBlob('/desk/api/blob', file, sha256, file.type || 'application/octet-stream');
			formData.set('sha256', sha256);
			formData.set('name', file.name);
		} catch (error) {
			problem = (error as Error).message;
			sending = false;
			return cancel();
		}
		return async ({ update }) => {
			sending = false;
			await update();
			formElement.reset();
		};
	};
	let copied = $state(false);
	async function copyLetter() {
		await navigator.clipboard.writeText(data.letter);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
	const count = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;
</script>

<svelte:head><title>{permission.owner} · Rights · Desk</title></svelte:head>

<p class="label"><a href="/desk/rights">Rights</a></p>
<div class="page-head"><h1>{permission.owner}</h1><HelpLink topic="things-that-are-not-yours" /></div>
{#if form?.problem || problem}<p class="notice" role="alert">{form?.problem || problem}</p>{/if}
{#if form && 'saved' in form}
	<p class="notice good" role="status">Saved.{#if 'opened' in form && form.opened} The files of {count(form.opened)} are open now, to the people chosen for each.{/if}{#if 'closed' in form && form.closed} The files of {count(form.closed)} are closed to visitors now.{/if}</p>
{/if}

<form method="POST" action="?/save" {@attach enhance(() => ({ update }) => update({ reset: false }))}>
	<section class="ledger">
		<div class="margin label">What they said</div>
		<div class="body fields">
			<fieldset>
				<legend class="visually-hidden">What they said</legend>
				{#each PERMISSION_STATES as state (state.key)}
					<label class="option"><input type="radio" name="state" value={state.key} checked={permission.state === state.key} /> <span><strong>{state.label}.</strong> <span class="muted">{state.hint}</span></span></label>
				{/each}
			</fieldset>
			<div class="pair">
				<div class="field"><label for="asked_on">Asked on</label><input id="asked_on" name="asked_on" type="date" value={permission.asked_on} /></div>
				<div class="field"><label for="answered_on">Answered on</label><input id="answered_on" name="answered_on" type="date" value={permission.answered_on} /></div>
			</div>
			<div class="field"><label for="ends_on">Their permission ends on <span class="muted">(optional)</span></label><input id="ends_on" name="ends_on" type="date" value={permission.ends_on} /><span class="hint">The files close by themselves after this day. You hear about it 60 days before.</span></div>
			<div class="field"><label for="covers">What they agreed to, in their words</label><textarea id="covers" name="covers" rows="3">{permission.covers}</textarea></div>
			<div class="field"><label for="credit_line">The credit they asked for</label><input id="credit_line" name="credit_line" type="text" value={permission.credit_line} placeholder="Photograph by Ruth Allen. Used with permission." /></div>
		</div>
	</section>
	<section class="ledger">
		<div class="margin label">Who they are</div>
		<div class="body fields">
			<div class="field"><label for="owner">Name</label><input id="owner" name="owner" type="text" required value={permission.owner} /></div>
			<div class="field"><label for="contact">How to reach them</label><textarea id="contact" name="contact" rows="2">{permission.contact}</textarea><span class="hint">Only stewards see this. It is part of every complete copy you download, because it shows who agreed.</span></div>
			<div class="field"><label for="notes">Notes</label><textarea id="notes" name="notes" rows="3">{permission.notes}</textarea></div>
			<button class="btn">Save</button>
		</div>
	</section>
</form>

<section class="ledger">
	<div class="margin label">Their letter</div>
	<div class="body fields">
		{#if permission.letter_sha256}<p><a href="/desk/rights/{permission.id}/letter">{permission.letter_name || 'Letter'}</a></p>{/if}
		<form method="POST" action="?/letter" {@attach enhance(keep)}>
			<div class="field">
				<label for="letter">{permission.letter_sha256 ? 'Keep another one in its place' : 'Keep their letter or email here'}</label>
				<input id="letter" name="letter" type="file" required accept=".pdf,.eml,.txt,.png,.jpg,.jpeg,.heic,.docx" />
				<span class="hint">A photograph of a letter, a saved email or a PDF. Only stewards can open it.</span>
			</div>
			<button class="btn quiet" disabled={sending}>{sending ? 'Sending it' : 'Keep this letter'}</button>
		</form>
	</div>
</section>

<section class="ledger" id="items">
	<div class="margin label">What it covers</div>
	<div class="body">
		{#if form && 'cover' in form && form.cover}
			<p class={['notice', { good: !form.cover.missing }]} role="status">Added {count(form.cover.covered)}.{#if form.cover.missing} {form.cover.missing === 1 ? 'One number was' : `${form.cover.missing} numbers were`} not found in this collection.{/if}{#if form.cover.reviewed} {count(form.cover.reviewed)} went back for review, because more people could open {form.cover.reviewed === 1 ? 'it' : 'them'}.{/if}</p>
		{/if}
		<ul class="rows">
			{#each data.items as item (item.id)}
				<li class="spread"><a href="/desk/items/{item.id}#why">{item.title}</a> <span class="label">{item.accession} · {item.status}{#if item.basis !== 'permission'} · shown for another reason{:else if !data.open} · files closed{/if}</span></li>
			{:else}
				<li class="muted">Nothing yet.</li>
			{/each}
		</ul>
		<form method="POST" action="?/cover" {@attach enhance()} class="fields">
			<div class="field"><label for="numbers">Add items by their numbers</label><input id="numbers" name="numbers" type="text" autocomplete="off" /><span class="hint">Several at once is fine, with commas between them.</span></div>
			<button class="btn quiet">Add them</button>
		</form>
	</div>
</section>

<section class="ledger">
	<div class="margin label">Ask them</div>
	<div class="body">
		<details>
			<summary>A letter you can start from</summary>
			<p class="muted">Copy it into your own email or print it, and change whatever does not sound like you. Storywell does not send it.</p>
			<textarea class="letter" readonly rows="22" aria-label="A letter to {permission.owner}">{data.letter}</textarea>
			<button type="button" class="btn quiet" onclick={copyLetter}>{copied ? 'Copied' : 'Copy the letter'}</button>
		</details>
	</div>
</section>

{#if !data.items.length}
	<section class="ledger">
		<div class="margin label">Remove</div>
		<div class="body"><form method="POST" action="?/remove" {@attach enhance()}><button class="btn danger">Remove this owner</button></form></div>
	</section>
{/if}

<style>
	fieldset {
		margin: 0 0 1.25rem;
		padding: 0;
		border: 0;
	}
	.letter {
		margin-bottom: 0.75rem;
		font-family: var(--read);
	}
</style>
