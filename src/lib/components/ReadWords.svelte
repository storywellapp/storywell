<script lang="ts" module>
	export interface Readable {
		id: string;
		name: string;
		mime: string;
		pages: number | null;
		/** What to call it while it is being read. */
		label: string;
	}
</script>

<script lang="ts">
	import { onDestroy } from 'svelte';
	import { post } from '#lib/client/intake.ts';
	import type { PageWords } from '#lib/client/ocr.ts';

	let {
		scans,
		button = 'Read the printed words',
		again = false,
		page,
		ondone
	}: {
		scans: Readable[];
		button?: string;
		/** Reads pages that already have words too. */
		again?: boolean;
		/** Reads this one page and no other. */
		page?: number;
		ondone?: () => void | Promise<void>;
	} = $props();

	let stopper = $state<AbortController | null>(null);
	let now = $state('');
	let done = $state(0);
	let total = $state(0);
	let read = $state(0);
	let blank = $state(0);
	let finished = $state<'' | 'done' | 'stopped'>('');
	let problems = $state<string[]>([]);

	async function start() {
		const chosen = [...scans];
		const control = new AbortController();
		stopper = control;
		finished = '';
		problems = [];
		done = read = blank = 0;
		total = page ? 1 : chosen.reduce((sum, scan) => sum + (scan.pages ?? 1), 0);
		now = 'Getting the reading software ready. The first time takes longest.';
		try {
			const { readScans } = await import('#lib/client/ocr.ts');
			await readScans(chosen, {
				signal: control.signal,
				report({ scan, page, pages, result }) {
					if (!result) now = `Reading ${scan.label}${pages > 1 ? `, page ${page} of ${pages}` : ''}`;
					else {
						done++;
						if (result.body) read++;
						else blank++;
					}
				},
				only: page,
				async skip(scan) {
					if (again || page) return new Set();
					const response = await fetch(`/desk/api/files/${scan.id}/words`);
					const pages = new Set(((await response.json()) as { pages: number[] }).pages);
					done += pages.size;
					return pages;
				},
				async save(scan, pages: PageWords[], complete) {
					await post(`/desk/api/files/${scan.id}/words`, {
						source: 'machine',
						pages: pages.map(({ page, body }) => ({ page, body })),
						finished: complete
					});
				},
				failed: (scan, message) => problems.push(`${scan.label}: ${message}`)
			});
			finished = control.signal.aborted ? 'stopped' : 'done';
		} catch (error) {
			problems.push((error as Error).message || 'The reading software could not start.');
		}
		stopper = null;
		await ondone?.();
	}

	onDestroy(() => stopper?.abort());
</script>

{#if stopper}
	<div class="reading">
		<p aria-live="polite">{now}</p>
		<progress value={done} max={Math.max(total, done, 1)} aria-label="Pages read"></progress>
		<p class="label">{done} of {Math.max(total, done)} pages. Keep this page open.</p>
		<button type="button" class="btn quiet" disabled={stopper.signal.aborted} onclick={() => stopper?.abort()}>Stop after this page</button>
	</div>
{:else}
	<button type="button" class="btn quiet" disabled={scans.length === 0} onclick={start}>{button}</button>
{/if}
{#if finished}
	<p class={['notice', { good: finished === 'done' && read > 0 }]} role="status">
		{finished === 'stopped' ? 'Stopped. ' : ''}Words were found on {read} {read === 1 ? 'page' : 'pages'}{#if read}, and they are saved{/if}.
		{#if blank}The software could not make out printed words on {blank} {blank === 1 ? 'page' : 'pages'}, which is usual for handwriting, photographs and blank sheets. You can type those out.{/if}
	</p>
{/if}
{#each problems as problem}<p class="notice" role="alert">{problem}</p>{/each}

<style>
	.reading {
		max-width: 32rem;
		padding: 0.9rem 1rem 1rem;
		border: 1px solid var(--rule);
		background: var(--raised);
	}
	.reading p {
		margin-bottom: 0.4rem;
	}
	progress {
		display: block;
		width: 100%;
		height: 0.4rem;
		margin-bottom: 0.4rem;
		accent-color: var(--accent);
	}
	.notice {
		margin-top: 0.75rem;
	}
</style>
