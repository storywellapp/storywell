<script lang="ts">
	import { NOTE_KINDS } from '#lib/shared/gatherings.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	interface Shown {
		id: string;
		kind: string;
		body: string;
		topic: string;
		said_by: string;
		who: string;
		due_on: string;
		settled_at: number | null;
		outcome: string;
		/** Where it came from, on a page with notes from many gatherings. */
		gathering?: string;
		href?: string;
		date_text?: string;
	}
	/** What people took away, like paper notes put up on a wall, in a row for each of the five questions. */
	let { notes, heading = 'h2' }: { notes: Shown[]; heading?: 'h2' | 'h3' } = $props();
	const rows = $derived(NOTE_KINDS.map((kind, index) => ({ kind, tone: (index % 4) + 1, notes: notes.filter((note) => note.kind === kind.key) })).filter((row) => row.notes.length));
</script>

{#each rows as { kind, tone, notes } (kind.key)}
	<section>
		<svelte:element this={heading} class="title">{t(kind.title)}</svelte:element>
		<ul class="plain" style="--tone: var(--tile-{tone})">
			{#each notes as note (note.id)}
				<li class={{ settled: note.settled_at !== null }}>
					<p class="body" lang={t.own(note.body)}>{note.body}</p>
					{#if note.outcome}<p class="outcome"><strong>{note.kind === 'question' ? t('An answer:') : t('What came of it:')}</strong> <span lang={t.own(note.outcome)}>{note.outcome}</span></p>{/if}
					{#if note.who || note.due_on}<p class="small">{[note.who, note.due_on].filter(Boolean).join(' · ')}</p>{/if}
					{#if note.said_by || note.topic || note.settled_at !== null}
						<p class="small">{[note.said_by, note.topic, note.settled_at === null ? '' : note.kind === 'question' ? t('Answered') : t('Done')].filter(Boolean).join(' · ')}</p>
					{/if}
					{#if note.href}<p class="small from"><a href={note.href} lang={t.own(note.gathering ?? '')}>{note.gathering}</a>{#if note.date_text}, {note.date_text}{/if}</p>{/if}
				</li>
			{/each}
		</ul>
	</section>
{/each}

<style>
	section {
		display: grid;
		gap: 1rem 2.5rem;
		padding-block: clamp(1.5rem, 4vw, 2.75rem);
		border-top: 1px solid var(--rule);
	}
	.title {
		margin: 0;
		font-size: calc(clamp(1.5rem, 2.6vw, 2.1rem) * var(--title-size));
		line-height: 1.1;
	}
	@media (min-width: 56rem) {
		section {
			grid-template-columns: 14rem minmax(0, 1fr);
		}
	}
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr));
		gap: 0.9rem;
		align-items: start;
	}
	li {
		display: grid;
		gap: 0.6rem;
		padding: 1.15rem 1.25rem;
		background: var(--tone);
		border-radius: var(--r);
		break-inside: avoid;
	}
	li p {
		margin: 0;
	}
	.body {
		font-size: 1.08rem;
		line-height: 1.45;
		white-space: pre-line;
		overflow-wrap: anywhere;
	}
	.outcome {
		padding-top: 0.6rem;
		border-top: 1px solid color-mix(in srgb, currentColor 25%, transparent);
	}
	.small {
		font-size: 0.92rem;
	}
	@media print {
		li {
			background: none;
			border: 1px solid #999;
		}
	}
</style>
