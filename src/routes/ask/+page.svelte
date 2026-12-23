<script lang="ts">
	import type { PageProps } from './$types';
	import Guest from '#lib/components/Guest.svelte';

	let { data, form }: PageProps = $props();

	const copy = {
		access: {
			icon: 'lock',
			tone: 2,
			title: 'Ask for access',
			intro: 'Tell the stewards who you are and why you would like to see this. They will decide, with the community’s wishes in mind.',
			field: 'Why would you like to see this?'
		},
		correction: {
			icon: 'check',
			tone: 3,
			title: 'Suggest a correction',
			intro: 'If something here is wrong or incomplete, the stewards want to know.',
			field: 'What should change, and how do you know?'
		},
		removal: {
			icon: 'hand',
			tone: 1,
			title: 'Ask for something to be removed',
			intro: 'If this harms you, your family or your community, say so. A steward can hide it right away while they look into it.',
			field: 'What is the problem?'
		},
		note: {
			icon: 'book',
			tone: 4,
			title: 'Add what you know',
			intro: 'Stories, names and memories belong here too. A steward will read this and ask before sharing it.',
			field: 'What would you like to add?'
		}
	} as const;

	const about = $derived(copy[data.kind]);
</script>

<svelte:head>
	<title>{about.title} · {data.site.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if form?.sent}
	<Guest title="Thank you" icon="check" tone={3}>
		<p class="lede">The stewards will read this. If you told them how to reach you, that is deleted once they have replied.</p>
		<p>{#if data.accession}<a class="btn" href="/i/{data.accession}">Back to the item</a>{:else}<a class="btn" href="/">Back to the archive</a>{/if}</p>
	</Guest>
{:else}
	<Guest title={about.title} label="{data.accession ?? 'About'} · {data.title}" icon={about.icon} tone={about.tone}>
		{#snippet words()}<p>{about.intro}</p>{/snippet}
		<form method="POST">
			<input type="hidden" name="kind" value={data.kind} />
			<input type="hidden" name="item" value={data.accession ?? ''} />
			<input type="hidden" name="collection" value={data.slug} />
			<div class="trap" aria-hidden="true">
				<label>Website <input type="text" name="website" tabindex="-1" autocomplete="off" /></label>
			</div>
			<div class="field">
				<label for="body">{about.field}</label>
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
				<span class="hint">Email or phone. Only the stewards see it, and it is deleted after they reply.</span>
			</div>
			{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}
			<button class="btn bright send">Send to the stewards</button>
		</form>
	</Guest>
{/if}

<style>
	.send {
		min-height: 3.5rem;
		padding-inline: 2rem;
		font-size: 1.1rem;
	}
	.trap {
		position: absolute;
		left: -9999px;
	}
</style>
