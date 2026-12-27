<script lang="ts">
	import type { PageProps } from './$types';
	import { goto } from '$app/navigation';
	import { describePrepared, prepareFile, titleFromFileName, uploadBlob, type Prepared } from '#lib/client/intake.ts';
	import Icon from '#lib/components/Icon.svelte';
	import Guest from '#lib/components/Guest.svelte';
	import Part from '#lib/components/Part.svelte';
	import { DEPOSIT_AGREED, DEPOSIT_CHOICES } from '#lib/shared/choices.ts';
	import { formatBytes } from '#lib/shared/dates.ts';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';
	import { languageName } from '#lib/i18n/languages.ts';
	import { phrase } from '#lib/i18n/say.ts';

	const t = translator();

	let { data }: PageProps = $props();

	interface Entry {
		key: number;
		file: File;
		title: string;
		date_text: string;
		stage: string;
		fraction: number;
		prepared: Prepared | null;
		problem: string;
	}

	let entries = $state<Entry[]>([]);
	let name = $state('');
	let contact = $state('');
	let relation = $state('');
	let message = $state('');
	let agreed = $state(false);
	// `own_computer` says that this page told people what software on the stewards’ own computer may still do.
	let terms = $state({ show_public: true, allow_download: true, allow_search: true, allow_ai: false, own_computer: true });
	let busy = $state(false);
	let problem = $state('');
	let nextKey = 0;

	/** A small picture of each, so that nobody has to name “IMG 4101” from memory. */
	const pictures = new Map<number, string>();
	function picture(entry: Entry) {
		if (!pictures.has(entry.key)) pictures.set(entry.key, URL.createObjectURL(entry.prepared!.thumb!));
		return pictures.get(entry.key)!;
	}
	const ready = $derived(entries.length > 0 && entries.every((entry) => entry.prepared || entry.problem));
	const usable = $derived(entries.filter((entry) => entry.prepared));
	let over = $state(false);
	const missing = $derived([usable.length ? '' : t('a file'), name.trim() ? '' : t('your name'), agreed ? '' : t('your agreement')]	.filter(Boolean));

	async function add(files: FileList) {
		const added = [...files].map((file) =>
			entries[
				entries.push({
					key: nextKey++,
					file,
					title: titleFromFileName(file.name),
					date_text: '',
					stage: phrase('Waiting'),
					fraction: 0,
					prepared: null,
					problem: ''
				}) - 1
			]
		);
		for (const entry of added) {
			try {
				entry.prepared = await prepareFile(entry.file, (stage, fraction = 0) => {
					entry.stage = stage;
					entry.fraction = fraction;
				});
				if (entry.prepared.title && entry.title === titleFromFileName(entry.file.name)) entry.title = entry.prepared.title;
				entry.stage = phrase('Ready');
			} catch {
				entry.problem = phrase('This file could not be read.');
			}
		}
	}

	async function send(event: SubmitEvent) {
		event.preventDefault();
		if (!data.open) return;
		busy = true;
		problem = '';
		const endpoint = `/deposit/${data.token}/upload`;
		try {
			for (const entry of usable) {
				const prepared = entry.prepared!;
				await uploadBlob(endpoint, entry.file, prepared.sha256, prepared.mime, (stage, fraction = 0) => {
					entry.stage = stage;
					entry.fraction = fraction;
				});
				if (prepared.thumb && prepared.thumbSha256) {
					await uploadBlob(endpoint, prepared.thumb, prepared.thumbSha256, prepared.thumb.type);
				}
				entry.stage = phrase('Sent');
			}
			const response = await fetch(`/deposit/${data.token}/submit`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					name,
					contact,
					relation,
					message,
					agreed,
					agreementId: data.agreement?.id,
					terms,
					items: usable.map((entry) => ({
						title: entry.title,
						date_text: entry.date_text,
						// A steward makes the web copy, so that a slow link sends less.
						file: { ...describePrepared(entry.prepared!), web: null }
					}))
				})
			});
			const result = (await response.json()) as { receipt: string; message: string };
			if (!response.ok) throw new Error(result.message);
			await goto(result.receipt);
		} catch (error) {
			problem = (error as Error).message || phrase('That did not work. Please try again.');
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>{t('Share what you have')} · {data.site.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if !data.open}
	<Guest title={t('This link has ended')} icon="lock" tone={2}>
		<p class="lede"><T of="A link for giving works for a limited time. Ask the person who sent it for a new one." both /></p>
		<p><a class="btn quiet" href="/">{t('Go to the archive')}</a></p>
	</Guest>
{:else}
	<Guest title={t('Share what you have')} label={data.collectionTitle} icon="hand" tone={3}>
		{#snippet words()}
			{#if data.note}<p class="note" lang={t.own(data.note)}>{data.note}</p>{/if}
			<p><T of="Photographs, papers, recordings: send them here. You do not need an account. The stewards, who look after this collection, read what you send, and nothing becomes public until they have." both /></p>
		{/snippet}

		<form onsubmit={send}>
			<Part n={1} title={t('Your files')}>
				<label class={['drop', { over }]} ondragover={(event) => { event.preventDefault(); over = true; }} ondragleave={() => (over = false)} ondrop={(event) => { event.preventDefault(); over = false; if (event.dataTransfer?.files.length) void add(event.dataTransfer.files); }}>
					<input class="visually-hidden" type="file" multiple onchange={(event) => event.currentTarget.files && add(event.currentTarget.files)} />
					<span class="big">{entries.length ? t('Add more') : t('Choose files')}</span>
					<span class="muted">{t('Or drop them here. Any kind of file will do.')}</span>
				</label>
				{#each entries as entry (entry.key)}
					<div class="entry">
						{#if entry.problem}
							<p class="notice">{entry.file.name}: {t(entry.problem)}</p>
						{:else}
							<div class="picture">{#if entry.prepared?.thumb}<img src={picture(entry)} alt="" />{:else}<Icon name="paper" size={28} />{/if}</div>
							<div class="about">
								<div class="field"><label for="t{entry.key}">{t('Title')}</label><input id="t{entry.key}" type="text" bind:value={entry.title} /></div>
								<div class="field"><label for="d{entry.key}">{t('Date')} <span class="muted">{t('(if you know it)')}</span></label><input id="d{entry.key}" type="text" bind:value={entry.date_text} placeholder={t('1954, or about 1950')} /></div>
								<p class="label">{entry.file.name} · {formatBytes(entry.file.size)} · {t(entry.stage)}</p>
								{#if entry.fraction > 0 && entry.fraction < 1}<progress value={entry.fraction} aria-label={t('How much has been sent')}></progress>{/if}
								{#if entry.prepared?.location}<p class="muted small">{#if entry.prepared.web}<T of="This file may carry the place where it was made. The stewards keep it exactly as you send it, and visitors get a copy without the place." both />{:else}<T of="This file may carry the place where it was made. The stewards keep it exactly as you send it, and visitors cannot open it unless a steward decides they may." both />{/if}</p>{/if}
							</div>
						{/if}
					</div>
				{/each}
			</Part>

			<Part n={2} title={t('About you')}>
				<div class="field"><label for="name">{t('Your name')}</label><input id="name" type="text" bind:value={name} required autocomplete="name" /><span class="hint"><T of="It stays with what you send, so that you are credited." both /></span></div>
				<div class="field"><label for="relation"><T of="Your connection to it" both /> <span class="muted">{t('(optional)')}</span></label><input id="relation" type="text" bind:value={relation} placeholder={t('Granddaughter, neighbor, graduate student')} /></div>
				<div class="field"><label for="contact"><T of="How can the stewards reach you?" both /> <span class="muted">{t('(optional)')}</span></label><input id="contact" type="text" bind:value={contact} /><span class="hint"><T of="Email or phone. Deleted 30 days after they decide." both /></span></div>
				<div class="field"><label for="message"><T of="Anything they should know?" both /> <span class="muted">{t('(optional)')}</span></label><textarea id="message" bind:value={message} rows="3"></textarea></div>
			</Part>

			<Part n={3} title={t('What may we do with it?')}>
				<p class="muted"><T of="A safe copy is always kept. The rest is up to you, and you can change your mind." both /></p>
				<label class="option"><input type="checkbox" bind:checked={terms.show_public} /> <span><T of={DEPOSIT_CHOICES.show_public} both /></span></label>
				<label class="option"><input type="checkbox" bind:checked={terms.allow_download} /> <span><T of={DEPOSIT_CHOICES.allow_download} both /></span></label>
				<label class="option"><input type="checkbox" bind:checked={terms.allow_search} /> <span><T of={DEPOSIT_CHOICES.allow_search} both /></span></label>
				<label class="option"><input type="checkbox" bind:checked={terms.allow_ai} /> <span><T of={DEPOSIT_CHOICES.allow_ai} both /><span class="muted"><T of="For example, to draft a transcript or a translation that a person then checks. If you leave this empty, it is not sent to any AI service. The stewards may still read handwriting with software on their own computer, which sends it to nobody." both /></span></span></label>
			</Part>

			<Part n={4} title={t('The agreement')}>
				{#if t.own()}<p class="muted">{t('The archive wrote this agreement, and it is in {language}. If you would like to, read it with somebody you trust before you agree.', { language: languageName(data.speech.archive, t.lang) })}</p>{/if}
				<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
				<div class="agreement" lang={t.own(data.agreement?.body)} tabindex="0" role="region" aria-label={t('The agreement')}>{data.agreement?.body}</div>
				<label class="option"><input type="checkbox" bind:checked={agreed} required /> <span><T of={DEPOSIT_AGREED} both /></span></label>
			</Part>

			{#if problem}<p class="notice" role="alert">{t(problem)}</p>{/if}
			<button class="btn bright send" disabled={busy || !ready || usable.length === 0 || !agreed || !name.trim()}>
				{busy ? t('Sending') : t('Send to the stewards')}
			</button>
			{#if !busy && missing.length}<p class="hint">{t('Still needed: {things}.', { things: t.list(missing) })}</p>{/if}
		</form>
	</Guest>
{/if}

<style>
	.note {
		padding-left: 1rem;
		border-left: 3px solid var(--ink);
		font-weight: 600;
	}
	.entry {
		display: grid;
		grid-template-columns: 7rem minmax(0, 1fr);
		gap: 1.1rem;
		margin-top: 0.75rem;
		padding: 1rem;
		background: var(--raised);
		border: 1px solid var(--rule);
		border-radius: var(--r-2);
	}
	.entry .notice {
		grid-column: 1 / -1;
		margin: 0;
	}
	.picture {
		display: grid;
		place-items: center;
		height: 7rem;
		overflow: hidden;
		color: var(--ink-3);
		background: var(--wash);
		border-radius: var(--r);
	}
	.picture img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.about p:last-child {
		margin-bottom: 0;
	}
	.about .label {
		overflow-wrap: anywhere;
	}
	.small {
		font-size: 0.95rem;
	}
	progress {
		width: 100%;
		accent-color: var(--accent);
	}
	.agreement {
		white-space: pre-line;
		max-height: 18rem;
		overflow-y: auto;
		margin-bottom: 0.75rem;
		padding: 1.1rem 1.25rem;
		background: var(--wash);
		border-radius: var(--r-2);
	}
	.send {
		min-height: 3.5rem;
		padding-inline: 2rem;
		font-size: 1.1rem;
	}
	.hint {
		margin-top: 0.75rem;
		font-size: 0.95rem;
		color: var(--ink-3);
	}
	@media (max-width: 32rem) {
		.entry {
			grid-template-columns: 1fr;
		}
	}
</style>
