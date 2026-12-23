<script lang="ts">
	import type { PageProps } from './$types';
	import Guest from '#lib/components/Guest.svelte';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';
	import { phrase } from '#lib/i18n/say.ts';

	const t = translator();

	let { data, form }: PageProps = $props();

	const copy = {
		access: {
			icon: 'lock',
			tone: 2,
			title: phrase('Ask for access'),
			intro: phrase('Tell the stewards who you are and why you would like to see this. They will decide, with the community’s wishes in mind.'),
			field: phrase('Why would you like to see this?')
		},
		correction: {
			icon: 'check',
			tone: 3,
			title: phrase('Suggest a correction'),
			intro: phrase('If something here is wrong or incomplete, the stewards want to know.'),
			field: phrase('What should change, and how do you know?')
		},
		removal: {
			icon: 'hand',
			tone: 1,
			title: phrase('Ask for something to be removed'),
			intro: phrase('If this harms you, your family or your community, say so. A steward can hide it right away while they look into it.'),
			field: phrase('What is the problem?')
		},
		note: {
			icon: 'book',
			tone: 4,
			title: phrase('Add what you know'),
			intro: phrase('Stories, names and memories belong here too. A steward will read this and ask before sharing it.'),
			field: phrase('What would you like to add?')
		}
	} as const;

	const about = $derived(copy[data.kind]);
</script>

<svelte:head>
	<title>{t(about.title)} · {data.site.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if form?.sent}
	<Guest title={t('Thank you')} icon="check" tone={3}>
		<p class="lede"><T of="The stewards will read this. If you told them how to reach you, that is deleted once they have replied." both /></p>
		<p>{#if data.accession}<a class="btn" href="/i/{data.accession}">{t('Back to the item')}</a>{:else}<a class="btn" href="/">{t('Back to the archive')}</a>{/if}</p>
	</Guest>
{:else}
	<Guest title={t(about.title)} label="{data.accession ?? t('About')} · {data.title}" icon={about.icon} tone={about.tone}>
		{#snippet words()}<p><T of={about.intro} both /></p>{/snippet}
		<form method="POST">
			<input type="hidden" name="kind" value={data.kind} />
			<input type="hidden" name="item" value={data.accession ?? ''} />
			<input type="hidden" name="collection" value={data.slug} />
			<div class="trap" aria-hidden="true">
				<label>{t('Website')} <input type="text" name="website" tabindex="-1" autocomplete="off" /></label>
			</div>
			<div class="field">
				<label for="body"><T of={about.field} both /></label>
				<textarea id="body" name="body" required rows="7"></textarea>
			</div>
			{#if data.kind === 'correction'}
				<label class="check"><input type="checkbox" name="about_me" /> <span>{t('This is about me or someone in my family. It goes near the top of the stewards’ list.')}</span></label>
			{/if}
			<div class="field">
				<label for="name">{t('Your name')} <span class="muted">{t('(optional)')}</span></label>
				<input id="name" name="name" type="text" autocomplete="name" />
			</div>
			<div class="field">
				<label for="relation"><T of="Your connection to this" both /> <span class="muted">{t('(optional)')}</span></label>
				<input id="relation" name="relation" type="text" placeholder={t('For example: descendant, researcher, neighbor')} />
			</div>
			<div class="field">
				<label for="contact"><T of="How can the stewards reach you?" both /> <span class="muted">{t('(optional)')}</span></label>
				<input id="contact" name="contact" type="text" />
				<span class="hint"><T of="Email or phone. Only the stewards see it, and it is deleted after they reply." both /></span>
			</div>
			{#if form?.problem}<p class="notice" role="alert">{t(form.problem)}</p>{/if}
			<button class="btn bright send"><T of="Send to the stewards" both /></button>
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
