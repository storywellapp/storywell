<script lang="ts">
	import type { PageProps } from './$types';
	import Guest from '#lib/components/Guest.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { data, form }: PageProps = $props();

	const copy = {
		access: {
			icon: 'lock',
			tone: 2,
			title: t('Ask for access'),
			intro: t('Tell the stewards who you are and why you would like to see this. They will decide, with the community’s wishes in mind.'),
			field: t('Why would you like to see this?')
		},
		correction: {
			icon: 'check',
			tone: 3,
			title: t('Suggest a correction'),
			intro: t('If something here is wrong or incomplete, the stewards want to know.'),
			field: t('What should change, and how do you know?')
		},
		removal: {
			icon: 'hand',
			tone: 1,
			title: t('Ask for something to be removed'),
			intro: t('If this harms you, your family or your community, say so. A steward can hide it right away while they look into it.'),
			field: t('What is the problem?')
		},
		note: {
			icon: 'book',
			tone: 4,
			title: t('Add what you know'),
			intro: t('Stories, names and memories belong here too. A steward will read this and ask before sharing it.'),
			field: t('What would you like to add?')
		}
	} as const;

	const about = $derived(copy[data.kind]);
</script>

<svelte:head>
	<title>{about.title} · {data.site.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if form?.sent}
	<Guest title={t('Thank you')} icon="check" tone={3}>
		<p class="lede">{t('The stewards will read this. If you told them how to reach you, that is deleted once they have replied.')}</p>
		<p>{#if data.accession}<a class="btn" href="/i/{data.accession}">{t('Back to the item')}</a>{:else}<a class="btn" href="/">{t('Back to the archive')}</a>{/if}</p>
	</Guest>
{:else}
	<Guest title={about.title} label="{data.accession ?? 'About'} · {data.title}" icon={about.icon} tone={about.tone}>
		{#snippet words()}<p>{about.intro}</p>{/snippet}
		<form method="POST">
			<input type="hidden" name="kind" value={data.kind} />
			<input type="hidden" name="item" value={data.accession ?? ''} />
			<input type="hidden" name="collection" value={data.slug} />
			<div class="trap" aria-hidden="true">
				<label>{t('Website')} <input type="text" name="website" tabindex="-1" autocomplete="off" /></label>
			</div>
			<div class="field">
				<label for="body">{about.field}</label>
				<textarea id="body" name="body" required rows="7"></textarea>
			</div>
			<div class="field">
				<label for="name">{t('Your name')} <span class="muted">{t('(optional)')}</span></label>
				<input id="name" name="name" type="text" autocomplete="name" />
			</div>
			<div class="field">
				<label for="relation">{t('Your connection to this')} <span class="muted">{t('(optional)')}</span></label>
				<input id="relation" name="relation" type="text" placeholder={t('For example: descendant, researcher, neighbor')} />
			</div>
			<div class="field">
				<label for="contact">{t('How can the stewards reach you?')} <span class="muted">{t('(optional)')}</span></label>
				<input id="contact" name="contact" type="text" />
				<span class="hint">{t('Email or phone. Only the stewards see it, and it is deleted after they reply.')}</span>
			</div>
			{#if form?.problem}<p class="notice" role="alert">{form.problem}</p>{/if}
			<button class="btn bright send">{t('Send to the stewards')}</button>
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
