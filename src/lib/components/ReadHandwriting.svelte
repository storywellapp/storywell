<script lang="ts">
	import { onDestroy } from 'svelte';
	import Going from '#lib/components/copies/Going.svelte';
	import type { HandScan, HandStep } from '#lib/client/helpers.ts';
	import { MODEL_BYTES } from '#lib/shared/reading-model.ts';

	let {
		scans,
		help,
		button,
		page,
		ondone
	}: {
		scans: HandScan[];
		help: { engine: string; name: string; left: number };
		button: string;
		/** Reads this one page and no other. */
		page?: number;
		ondone?: () => void | Promise<void>;
	} = $props();

	let stopper = $state<AbortController | null>(null);
	let step = $state<HandStep>({ words: '', done: 0, total: 1 });
	let question = $state<'' | 'open' | 'download'>('');
	let read = $state(0);
	let blank = $state(0);
	let finished = $state<'' | 'done' | 'stopped'>('');
	let problems = $state<string[]>([]);

	const here = $derived(help.engine === 'browser');
	const closed = $derived(scans.filter((scan) => scan.asks));
	const megabytes = Math.round(MODEL_BYTES / 1_000_000);

	async function begin() {
		problems = [];
		finished = '';
		if (here) {
			const { isHere, whyNotHere } = await import('#lib/client/handwriting.ts');
			const no = await whyNotHere();
			if (no) problems = [no];
			else if (await isHere()) await go(scans);
			else question = 'download';
		} else if (closed.length) question = 'open';
		else await go(scans);
	}

	async function go(chosen: HandScan[]) {
		question = '';
		const control = new AbortController();
		stopper = control;
		read = blank = 0;
		step = { words: 'Getting ready', done: 0, total: 1 };
		let broke = false;
		try {
			const { readHandwriting } = await import('#lib/client/helpers.ts');
			await readHandwriting([...chosen], {
				engine: help.engine,
				sure: help.name,
				only: page,
				signal: control.signal,
				report: (now) => (step = { ...now, words: now.words || step.words }),
				read: (found) => (found ? read++ : blank++),
				failed: (message) => problems.push(message)
			});
		} catch (problem) {
			broke = true;
			if (!control.signal.aborted) problems.push((problem as Error).message || 'The reading software could not start.');
		}
		finished = control.signal.aborted || broke ? 'stopped' : 'done';
		stopper = null;
		await ondone?.();
	}

	onDestroy(() => stopper?.abort());
	const pages = (count: number) => `${count} ${count === 1 ? 'page' : 'pages'}`;
</script>

{#if stopper}
	<div class="reading">
		<Going words={step.words} value={step.done} max={Math.max(step.total, 1)} />
		<button type="button" class="btn quiet" disabled={stopper.signal.aborted} onclick={() => stopper?.abort()}>Stop after this page</button>
	</div>
{:else if question === 'download'}
	<div class="notice">
		<p><strong>The first time, this browser downloads {megabytes} MB.</strong> That is the software that reads handwriting. It stays in this browser, so it is needed only once on this computer.</p>
		<p>While it reads it needs about 4 GB of memory. A page takes 10 seconds on a fast computer, and longer on an older one. Nothing from the archive leaves this computer.</p>
		<div class="row"><button type="button" class="btn" onclick={() => go(scans)}>Download it and start</button><button type="button" class="btn quiet" onclick={() => (question = '')}>Not now</button></div>
	</div>
{:else if question === 'open'}
	<div class="notice" role="alert">
		<p><strong>{closed.length === 1 ? (scans.length === 1 ? 'This scan is' : 'One of these scans is') : `${closed.length} of these scans are`} not open to everyone.</strong> May {closed.length === 1 ? 'its picture' : 'their pictures'} go to {help.name} to be read?</p>
		{#if scans.length > 1}<p class="muted">{closed.slice(0, 8).map((scan) => scan.label).join(', ')}{closed.length > 8 ? ` and ${closed.length - 8} more` : ''}</p>{/if}
		<div class="row">
			<button type="button" class="btn" onclick={() => go(scans)}>Yes, send {closed.length === 1 ? 'it' : 'them'} to {help.name}</button>
			{#if closed.length < scans.length}<button type="button" class="btn quiet" onclick={() => go(scans.filter((scan) => !scan.asks))}>Leave {closed.length === 1 ? 'it' : 'them'} out</button>{/if}
			<button type="button" class="btn quiet" onclick={() => (question = '')}>Not now</button>
		</div>
	</div>
{:else}
	<button type="button" class="btn quiet" disabled={scans.length === 0 || (!here && help.left === 0)} onclick={begin}>{button}</button>
	{#if !here && help.left === 0}<p class="muted small">This month’s pages are used up. A steward can change the number in <a href="/desk/settings/helpers">Settings</a>.</p>{/if}
{/if}
{#if finished}
	<p class={['notice', { good: finished === 'done' && read > 0 }]} role="status">
		{finished === 'stopped' ? 'Stopped. ' : ''}{read ? `There is a draft for ${pages(read)}. Nobody else sees it until one of you has checked it.` : page ? '' : 'No drafts were made.'}
		{#if blank}The software found nothing it could read on {pages(blank)}.{/if}
	</p>
{/if}
{#each problems as problem}<p class="notice" role="alert">{problem}</p>{/each}

<style>
	.reading {
		max-width: 32rem;
	}
	.reading .btn {
		margin-top: 0.6rem;
	}
	.notice {
		margin-top: 0.75rem;
	}
	.small {
		margin-top: 0.5rem;
		font-size: 0.95rem;
	}
</style>
