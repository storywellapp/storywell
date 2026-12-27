<script lang="ts">
	import type { PageProps } from './$types';
	import { goto } from '$app/navigation';
	import { describePrepared, guessKind, prepareFile, sendPrepared, type Prepared } from '#lib/client/intake.ts';
	import { withoutDetails } from '#lib/client/private.ts';
	import CoverFaces from '#lib/components/CoverFaces.svelte';
	import Guest from '#lib/components/Guest.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Part from '#lib/components/Part.svelte';
	import VoiceNote from '#lib/components/VoiceNote.svelte';
	import { formatBytes } from '#lib/shared/dates.ts';
	import { NOTE_KINDS, WIDEST_WORDS, type NoteKind, type Widest } from '#lib/shared/gatherings.ts';
	import T from '#lib/i18n/T.svelte';
	import { translator } from '#lib/i18n/context.ts';
	import { phrase } from '#lib/i18n/say.ts';

	const t = translator();

	let { data }: PageProps = $props();

	interface Entry {
		key: number;
		file: File;
		title: string;
		stage: string;
		fraction: number;
		prepared: Prepared | null;
		problem: string;
		covered: boolean;
	}
	let entries = $state<Entry[]>([]);
	let notes = $state<Record<NoteKind, string>>({ learned: '', hope: '', question: '', next: '', plan: '' });
	let name = $state('');
	let widest = $state<Widest | ''>('');
	let busy = $state(false);
	let problem = $state('');
	let covering = $state<number | null>(null);
	let nextKey = 0;

	const FIRST = NOTE_KINDS.filter((kind) => ['learned', 'hope', 'question'].includes(kind.key));
	const REST = NOTE_KINDS.filter((kind) => !['learned', 'hope', 'question'].includes(kind.key));
	const usable = $derived(entries.filter((entry) => entry.prepared && !entry.problem));
	const working = $derived(entries.some((entry) => !entry.prepared && !entry.problem));
	const written = $derived(Object.values(notes).some((note) => note.trim()));
	const missing = $derived([written || usable.length ? '' : t('a few words, a picture or a recording'), widest ? '' : t('who may see it')].filter(Boolean));
	const choices = $derived((['open', 'group', 'stewards'] as Widest[]).filter((value) => value !== 'group' || (data.open && data.group)));

	const pictures = new Map<string, string>();
	const picture = (entry: Entry) => {
		const key = `${entry.key}-${entry.prepared!.sha256}`;
		if (!pictures.has(key)) pictures.set(key, URL.createObjectURL(entry.prepared!.thumb!));
		return pictures.get(key)!;
	};

	async function ready(entry: Entry, file: File) {
		entry.file = file;
		entry.prepared = await prepareFile(file, (stage, fraction = 0) => {
			entry.stage = stage;
			entry.fraction = fraction;
		});
		entry.fraction = 0;
		entry.stage = phrase('Ready');
	}

	async function add(files: Iterable<File>) {
		const added = [...files].map((file) => entries[entries.push({ key: nextKey++, file, title: '', stage: phrase('Taking out hidden details'), fraction: 0, prepared: null, problem: '', covered: false }) - 1]);
		for (const entry of added) {
			try {
				const { file, clean } = await withoutDetails(entry.file);
				if (!clean) entry.problem = phrase('This kind of file cannot be sent from here, because hidden details in it cannot be taken out. A photo, a film or a recording from your phone will work.');
				else await ready(entry, file);
			} catch {
				entry.problem = phrase('This file could not be read.');
			}
		}
	}

	async function cover(entry: Entry, blob: Blob) {
		await ready(entry, new File([blob], entry.file.name.replace(/\.[a-z0-9]+$/i, '.jpg'), { type: 'image/jpeg', lastModified: 0 }));
		entry.covered = true;
		covering = null;
	}

	async function send(event: SubmitEvent) {
		event.preventDefault();
		if (!data.open) return;
		busy = true;
		problem = '';
		try {
			const items = [];
			for (const entry of usable) {
				const file = await sendPrepared(`/take-part/${data.token}/upload`, entry.file, entry.prepared!, (stage, fraction = 0) => {
					entry.stage = stage;
					entry.fraction = fraction;
				});
				entry.stage = phrase('Sent');
				entry.fraction = 0;
				items.push({ title: entry.title, kind: guessKind(entry.prepared!.mime, entry.file.name), file });
			}
			const response = await fetch(`/take-part/${data.token}/submit`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ name, widest, notes: NOTE_KINDS.map(({ key }) => ({ kind: key, body: notes[key] })), items })
			});
			const result = (await response.json()) as { mine: string; message: string };
			if (!response.ok) throw new Error(result.message);
			await goto(result.mine);
		} catch (error) {
			problem = (error as Error).message || phrase('That did not work. Please try again.');
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>{t('Tell us what stayed with you')} · {data.site.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if !data.open}
	<Guest title={t('This link has ended')} icon="lock" tone={2}>
		<p class="lede"><T of="This page was open for a limited time. Ask the person who sent it for a new link." both /></p>
		<p><a class="btn quiet" href="/">{t('Go to the archive')}</a></p>
	</Guest>
{:else}
	<Guest title={t('Tell us what stayed with you')} label={[data.title, data.date_text].filter(Boolean).join(', ')} icon="people" tone={3}>
		{#snippet words()}
			{#if data.words}<p class="note" lang={t.own(data.words)}>{data.words}</p>{/if}
			<p><T of={'Answer any of these, or none, and add pictures or your voice if you like. You do not need an account, and you do not have to give a name. It goes to the stewards of {collection}, who look after this archive.'} values={{ collection: data.collectionTitle }} both /></p>
		{/snippet}

		<form onsubmit={send}>
			<Part n={1} title={t('In your words')}>
				{#each FIRST as kind (kind.key)}
					<div class="field"><label for={kind.key}>{t(kind.ask)}</label><textarea id={kind.key} rows="3" maxlength="4000" bind:value={notes[kind.key]}></textarea></div>
				{/each}
				<details>
					<summary>{t('Two more questions')}</summary>
					{#each REST as kind (kind.key)}
						<div class="field"><label for={kind.key}>{t(kind.ask)}</label><textarea id={kind.key} rows="3" maxlength="4000" bind:value={notes[kind.key]}></textarea></div>
					{/each}
				</details>
			</Part>

			{#if data.files}
				<Part n={2} title={t('Pictures, films and voices')}>
					<p class="muted"><T of="Before anything leaves your phone, the place, the time and the kind of phone are taken out of it. What can be seen and heard stays, so look at each picture again: who is in it, and would they mind?" both /></p>
					<div class="row">
						<label class="btn quiet"><input class="visually-hidden" type="file" accept="image/*,video/*,audio/*" multiple onchange={(event) => { if (event.currentTarget.files) void add(event.currentTarget.files); }} />{entries.length ? t('Add more') : t('Choose pictures or films')}</label>
						<VoiceNote onrecorded={(file) => void add([file])} />
					</div>
					{#each entries as entry, index (entry.key)}
						<div class="entry">
							{#if entry.problem}
								<p class="notice">{t(entry.problem)}</p>
							{:else if covering === entry.key}
								<div class="whole"><CoverFaces file={entry.file} done={({ blob }) => cover(entry, blob)} cancel={() => (covering = null)} /></div>
							{:else}
								<div class="picture">{#if entry.prepared?.thumb}<img src={picture(entry)} alt="" />{:else}<Icon name={entry.file.type.startsWith('audio/') ? 'voice' : 'scan'} size={28} />{/if}</div>
								<div class="about">
									<div class="field"><label for="t{entry.key}">{t('What is it?')} <span class="muted">{t('(optional)')}</span></label><input id="t{entry.key}" type="text" bind:value={entry.title} /></div>
									<p class="label">{entry.prepared ? `${formatBytes(entry.prepared.size)} · ` : ''}{t(entry.stage)}</p>
									{#if entry.fraction > 0 && entry.fraction < 1}<progress value={entry.fraction} aria-label={t('How much has been sent')}></progress>{/if}
									<div class="row">
										{#if entry.prepared?.width}<button type="button" class="btn quiet" disabled={busy} onclick={() => (covering = entry.key)}>{entry.covered ? t('Cover more') : t('Cover faces')}</button>{/if}
										<button type="button" class="btn quiet" disabled={busy} aria-label={t('Leave out number {n}', { n: index + 1 })} onclick={() => (entries = entries.filter((one) => one.key !== entry.key))}>{t('Leave out')}</button>
									</div>
								</div>
							{/if}
						</div>
					{/each}
				</Part>
			{/if}

			<Part n={data.files ? 3 : 2} title={t('Who may see it?')}>
				<p class="muted"><T of="The stewards read it first. They can show it to fewer people than you choose here, and never to more." both /></p>
				{#each choices as value (value)}
					<label class="option"><input type="radio" name="widest" {value} bind:group={widest} /> <span><T of={WIDEST_WORDS[value]} both />{#if value === 'group'}<span class="muted" lang={t.own(data.group ?? '')}>{data.group}</span>{/if}</span></label>
				{/each}
				<p class="muted"><T of="An archive can be made to hand over what it keeps, by a court for example. Do not send anything that could hurt you or somebody else if that happened." both /></p>
			</Part>

			<Part n={data.files ? 4 : 3} title={t('Your name, if you like')}>
				<div class="field"><label for="name">{t('Name')} <span class="muted">{t('(optional)')}</span></label><input id="name" type="text" autocomplete="off" bind:value={name} /><span class="hint"><T of="Whoever can see what you send can see the name too. Leave it empty to stay out of it." both /></span></div>
			</Part>

			{#if problem}<p class="notice" role="alert">{t(problem)}</p>{/if}
			<button class="btn bright send" disabled={busy || working || missing.length > 0 || covering !== null}>{busy ? t('Sending') : t('Send to the stewards')}</button>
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
	.whole,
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
	progress {
		width: 100%;
		accent-color: var(--accent);
	}
	.option .muted {
		display: block;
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
			grid-template-columns: 5rem minmax(0, 1fr);
			gap: 0.9rem;
		}
		.picture {
			height: 5rem;
		}
	}
</style>
