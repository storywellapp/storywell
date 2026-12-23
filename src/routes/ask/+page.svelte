<script lang="ts">
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();

	const copy = {
		access: {
			title: 'Ask for access',
			intro: 'Tell the stewards who you are and why you would like to see this. They will decide with the community’s wishes in mind.',
			field: 'Why would you like to see this?'
		},
		correction: {
			title: 'Suggest a correction',
			intro: 'If something here is wrong or incomplete, the stewards want to know.',
			field: 'What should change, and how do you know?'
		},
		removal: {
			title: 'Ask for something to be removed',
			intro: 'If this harms you, your family or your community, say so. A steward can hide it right away while they look into it.',
			field: 'What is the problem?'
		},
		note: {
			title: 'Add what you know',
			intro: 'Stories, names and memories belong here too. A steward will read this and ask before sharing it.',
			field: 'What would you like to add?'
		}
	} as const;

	const words = $derived(copy[data.kind]);
</script>

<svelte:head>
	<title>{words.title} · {data.site.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page narrow">
	{#if form?.sent}
		<h1>Thank you</h1>
		<p class="lede">The stewards will read this. Your contact details are kept only until they have replied, and are then deleted.</p>
		{#if data.accession}<p><a href="/i/{data.accession}">Back to the item</a></p>{:else}<p><a href="/">Back to the archive</a></p>{/if}
	{:else}
		<p class="label">{data.accession ?? 'About'} · {data.title}</p>
		<h1>{words.title}</h1>
		<p class="lede">{words.intro}</p>
		<form method="POST">
			<input type="hidden" name="kind" value={data.kind} />
			<input type="hidden" name="item" value={data.accession ?? ''} />
			<input type="hidden" name="collection" value={data.slug} />
			<div class="trap" aria-hidden="true">
				<label>Website <input type="text" name="website" tabindex="-1" autocomplete="off" /></label>
			</div>
			<div class="field">
				<label for="body">{words.field}</label>
				<textarea id="body" name="body" required rows="7"></textarea>
			</div>
			{#if data.kind === 'correction'}
				<label class="check"><input type="checkbox" name="about_me" /> <span>This is about me or someone in my family. It goes near the top of the stewards’ list.</span></label>
			{/if}
			<div class="field">
				<label for="name">Your name <span class="muted">(optional)</span></label>
				<input id="name" name="name" type="text" autocomplete="name" />
			</div>
			<div class="field">
				<label for="relation">Your connection to this <span class="muted">(optional)</span></label>
				<input id="relation" name="relation" type="text" placeholder="For example: descendant, researcher, neighbor" />
			</div>
			<div class="field">
				<label for="contact">How can the stewards reach you? <span class="muted">(optional)</span></label>
				<input id="contact" name="contact" type="text" />
				<span class="hint">Email or phone. This is deleted after they reply. Only stewards see it.</span>
			</div>
			{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}
			<button class="btn">Send to the stewards</button>
		</form>
	{/if}
</div>

<style>
	.narrow {
		max-width: 40rem;
		padding-block: 3rem;
	}
	h1 {
		margin-block: 0.4rem 1rem;
		font-size: clamp(2.2rem, 5vw, 3.25rem);
	}
	form {
		margin-top: 2rem;
	}
	.trap {
		position: absolute;
		left: -9999px;
	}
</style>
