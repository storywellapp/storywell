<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import KindSelect from '#lib/components/KindSelect.svelte';
	import { LICENSES, RIGHTS } from '#lib/shared/vocab.ts';

	let { data, form }: PageProps = $props();
	const found = $derived(form && 'found' in form ? form.found : null);
	let looking = $state(false);
</script>

<svelte:head><title>Point to something kept elsewhere · Desk</title></svelte:head>

<p class="label"><a href="/desk/add">Add</a></p>
<div class="page-head"><h1>Point to something kept elsewhere</h1><HelpLink topic="things-that-are-not-yours" /></div>
<p class="lede">Your archive can hold a record of a thing without holding a copy. Visitors read what it is, and follow the link to the place that has it.</p>

<section class="ledger">
	<div class="margin label">Read its record</div>
	<div class="body fields">
		<form method="POST" action="?/look" {@attach enhance(() => { looking = true; return async ({ update }) => { await update({ reset: false }); looking = false; }; })}>
			<input type="hidden" name="collection" value={data.active?.id} />
			<div class="field">
				<label for="address">The address of its page</label>
				<input id="address" name="address" type="url" required maxlength="800" value={form && 'address' in form ? form.address : ''} placeholder="https://dlg.usg.edu/record/…" />
				<span class="hint">Works for {data.places.slice(0, -1).join(', ')} and {data.places.at(-1)}. When you press the button, your archive asks that place for the record. No picture is copied.</span>
			</div>
			{#if form && 'lookProblem' in form}<p class="notice" role="alert">{form.lookProblem}</p>{/if}
			<button class="btn quiet" disabled={looking}>{looking ? 'Asking them' : 'Read the record'}</button>
			{#if looking}<p class="muted" role="status">This can take half a minute.</p>{/if}
		</form>
	</div>
</section>

{#key found}
	<form method="POST" action="?/save" {@attach enhance(() => ({ update }) => update({ reset: false }))}>
		<input type="hidden" name="collection" value={data.active?.id} />
		<section class="ledger">
			<div class="margin label">What you will keep</div>
			<div class="body fields">
				{#if form && 'from' in form}<p class="notice good" role="status">This is what {form.from === 'Wikimedia Commons' ? '' : 'the '}{form.from} has written. Check it, and put the title in your own words if theirs does harm.</p>{/if}
				{#if form && 'problem' in form}<p class="notice" role="alert">{form.problem}</p>{/if}
				<div class="field"><label for="title">What it is</label><input id="title" name="title" type="text" required maxlength="300" value={found?.title ?? ''} /></div>
				<div class="pair">
					<div class="field"><label for="kind">Kind</label><KindSelect id="kind" name="kind" value={found?.kind ?? 'document'} collectionKind={data.active?.kind} /></div>
					<div class="field"><label for="date_text">Date</label><input id="date_text" name="date_text" type="text" value={found?.date_text ?? ''} /></div>
				</div>
				<div class="pair">
					<div class="field"><label for="creator">Made by</label><input id="creator" name="creator" type="text" value={found?.creator ?? ''} /></div>
					<div class="field"><label for="place">Place</label><input id="place" name="place" type="text" value={found?.place ?? ''} /></div>
				</div>
				<div class="field"><label for="summary">In a sentence or two</label><textarea id="summary" name="summary" rows="3" maxlength="500">{found?.summary ?? ''}</textarea></div>
				<input type="hidden" name="publisher" value={found?.publisher ?? ''} />
				<div class="field"><label for="source">Who keeps it</label><input id="source" name="source" type="text" required maxlength="500" value={found?.source ?? ''} /></div>
				<div class="field"><label for="source_url">Where to see it</label><input id="source_url" name="source_url" type="url" maxlength="800" value={found?.source_url ?? ''} /></div>
				<div class="field"><label for="rights">Copyright status</label><select id="rights" name="rights" value={found?.rights ?? 'CNE'}><optgroup label="What is known">{#each RIGHTS as [value, label] (value)}<option {value}>{label}</option>{/each}</optgroup><optgroup label="A license they gave it">{#each LICENSES as [value, label] (value)}<option {value}>{label}</option>{/each}</optgroup></select></div>
				<div class="field"><label for="rights_note">What they write about rights</label><textarea id="rights_note" name="rights_note" rows="2" maxlength="1000">{found?.rights_note ?? ''}</textarea></div>
				<button class="btn">Save it as a draft</button>
			</div>
		</section>
	</form>
{/key}
