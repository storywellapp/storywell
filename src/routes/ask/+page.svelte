<script lang="ts">
	import type { PageProps } from './$types';
	import Guest from '#lib/components/Guest.svelte';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';
	import { phrase } from '#lib/i18n/say.ts';
	import { PURPOSES, WISHES } from '#lib/shared/basis.ts';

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
		},
		use: {
			icon: 'book',
			tone: 4,
			title: phrase('Ask to use this'),
			intro: phrase('For a book, a film, a class or an exhibition: say what you would like to do. You get a private page where the answer will appear.'),
			field: phrase('What would you like to use, and how?')
		},
		rights: {
			icon: 'hand',
			tone: 1,
			title: phrase('This is mine'),
			intro: phrase('If you own this, or speak for the person who does, tell the stewards. It goes to the top of their list, and they can hide it right away.'),
			field: phrase('What is yours, and how can the stewards see that it is?')
		}
	} as const;

	const about = $derived(copy[data.kind]);
	const asking = $derived(data.kind === 'use');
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
		{#if asking && data.known}
			<div class="known">
				{#if data.known.rights?.free}<p><strong>{t('You may not need to ask.')}</strong> <T of={'The archive marks this <a>{label}</a>, so you do not need its permission. Please give credit.'} values={{ label: t(data.known.rights.label) }} both>{#snippet a(words)}<a href={data.known!.rights!.uri} rel="noopener noreferrer">{words}</a>{/snippet}</T></p>{/if}
				{#if data.known.words}<p lang={t.own(data.known.words)}>{data.known.words}</p>{/if}
				{#if data.known.credit}<p>{t('Credit:')} <span lang={t.own(data.known.credit)}>{data.known.credit}</span></p>{/if}
				<p><T of="You do not need to ask for a link, a citation or a short quotation." both /> <a href="/c/{data.known.slug}/using">{t('More about using what is here')}</a></p>
			</div>
		{/if}
		<form method="POST">
			<input type="hidden" name="kind" value={data.kind} />
			<input type="hidden" name="item" value={data.accession ?? ''} />
			<input type="hidden" name="collection" value={data.slug} />
			<div class="trap" aria-hidden="true">
				<label>{t('Website')} <input type="text" name="website" tabindex="-1" autocomplete="off" /></label>
			</div>
			<div class="field">
				<label for="body"><T of={about.field} both /></label>
				<textarea id="body" name="body" required rows={asking ? 4 : 7}></textarea>
			</div>
			{#if asking}
				<fieldset class="choices">
					<legend>{t('What is it for?')}</legend>
					<div class="chips">{#each PURPOSES as [value, label] (value)}<label class="chip"><input class="visually-hidden" type="radio" name="purpose" {value} />{t(label)}</label>{/each}</div>
				</fieldset>
				<div class="field"><label for="where">{t('Where will it appear?')} <span class="muted">{t('(optional)')}</span></label><input id="where" name="where" type="text" placeholder={t('The name of the book, the film, the school or the website')} /></div>
				<div class="field"><label for="when">{t('When?')} <span class="muted">{t('(optional)')}</span></label><input id="when" name="when" type="text" placeholder={t('Next spring, or by a certain day')} /></div>
				<fieldset class="choices">
					<legend>{t('Will it be sold, or used to sell something?')}</legend>
					<div class="chips"><label class="chip"><input class="visually-hidden" type="radio" name="sold" value="no" />{t('No')}</label><label class="chip"><input class="visually-hidden" type="radio" name="sold" value="yes" />{t('Yes')}</label></div>
				</fieldset>
			{:else if data.kind === 'rights'}
				<fieldset class="choices">
					<legend>{t('What would you like?')}</legend>
					<div class="chips">{#each WISHES as [value, label] (value)}<label class="chip"><input class="visually-hidden" type="radio" name="wish" {value} />{t(label)}</label>{/each}</div>
				</fieldset>
			{/if}
			{#if data.kind === 'correction'}
				<label class="check"><input type="checkbox" name="about_me" /> <span>{t('This is about me or someone in my family. It goes near the top of the stewards’ list.')}</span></label>
			{/if}
			<div class="field">
				<label for="name">{asking ? t('Your name, or your organization’s') : t('Your name')} {#if !asking}<span class="muted">{t('(optional)')}</span>{/if}</label>
				<input id="name" name="name" type="text" autocomplete="name" required={asking} />
			</div>
			{#if !asking}
				<div class="field">
					<label for="relation"><T of="Your connection to this" both /> <span class="muted">{t('(optional)')}</span></label>
					<input id="relation" name="relation" type="text" placeholder={t('For example: descendant, researcher, neighbor')} />
				</div>
			{/if}
			<div class="field">
				<label for="contact"><T of="How can the stewards reach you?" both /> <span class="muted">{t('(optional)')}</span></label>
				<input id="contact" name="contact" type="text" />
				<span class="hint"><T of="Email or phone. Only the stewards see it, and it is deleted after they reply." both /></span>
			</div>
			{#if form?.problem}<p class="notice" role="alert">{t(form.problem)}</p>{/if}
			<button class="btn bright send"><T of="Send to the stewards" both /></button>
			{#if data.kind === 'rights' && data.known?.legal}<p class="legal"><T of="For a formal notice about rights, write to:" both /><br /><span lang={t.own(data.known.legal)}>{data.known.legal}</span></p>{/if}
		</form>
	</Guest>
{/if}

<style>
	.send {
		min-height: 3.5rem;
		padding-inline: 2rem;
		font-size: 1.1rem;
	}
	.known {
		margin-bottom: 1.75rem;
		padding: 1.1rem 1.25rem;
		background: var(--wash);
		border-radius: var(--r-2);
	}
	.known p:last-child {
		margin: 0;
	}
	.known p,
	.legal span {
		white-space: pre-line;
	}
	.choices {
		margin: 0 0 1.35rem;
		padding: 0;
		border: 0;
	}
	legend {
		margin-bottom: 0.5rem;
		padding: 0;
		font-size: 0.98rem;
		font-weight: 600;
	}
	.chip {
		white-space: normal;
	}
	.chip:has(input:checked) {
		color: var(--ground);
		background: var(--ink);
		border-color: var(--ink);
	}
	.chip:has(input:focus-visible) {
		outline: 3px solid var(--accent-text);
		outline-offset: 2px;
	}
	.legal {
		margin-top: 1.5rem;
		color: var(--ink-2);
	}
	.trap {
		position: absolute;
		left: -9999px;
	}
</style>
