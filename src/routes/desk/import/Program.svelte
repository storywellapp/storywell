<script lang="ts">
	import Markdown from '#lib/components/Markdown.svelte';
	import { dropped, handOver } from '#lib/client/dropped.ts';
	import { pieceOf, type Piece } from '#lib/shared/bring/gather.ts';
	import type { Program } from '#lib/shared/bring/programs.ts';
	import { sampleCsv, SAMPLES, sampleXlsx, type Sample } from '#lib/shared/bring/samples.ts';
	import { renderMarkdown } from '#lib/shared/markdown.ts';

	let { program, reading, onfiles, onpaste }: { program: Program; reading: boolean; onfiles: (pieces: Piece[]) => void; onpaste: (html: string, text: string) => void } = $props();

	let words = $state('');
	let html = '';
	const steps = (list: string[]) => renderMarkdown(list.map((step, index) => `${index + 1}. ${step}`).join('\n'));
	const points = (list: string[]) => renderMarkdown(list.map((step) => `- ${step}`).join('\n'));

	function choose(event: Event & { currentTarget: HTMLInputElement }) {
		const files = [...(event.currentTarget.files ?? [])];
		// The same file can be chosen again after it has been mended.
		event.currentTarget.value = '';
		if (files.length) onfiles(files.map((file) => pieceOf(file)));
	}
	async function drop(event: DragEvent) {
		event.preventDefault();
		const pieces = await dropped(event.dataTransfer);
		if (pieces.length) onfiles(pieces);
	}
	function keep(event: ClipboardEvent) {
		// Word and Excel put a table on the clipboard twice: once as it looks, and once as plain words.
		html = event.clipboardData?.getData('text/html') ?? '';
	}
	const file = (sample: Sample, kind: 'xlsx' | 'csv') =>
		handOver(kind === 'xlsx' ? sampleXlsx(sample) : new Blob([sampleCsv(sample)], { type: 'text/csv' }), `storywell-${sample.key}-sample.${kind}`);
</script>

<p class="label"><a href="/desk/import">Choose something else</a></p>
<h2>{program.label}</h2>
{#if program.know}<p class="notice">{program.know}</p>{/if}

<section>
	<h3>1. Get your list</h3>
	<div class="prose steps"><Markdown blocks={program.list.length > 1 && program.key !== 'paper' && program.key !== 'other' ? steps(program.list) : points(program.list)} /></div>
	{#if program.key === 'paper'}
		<ul class="rows samples">
			{#each SAMPLES as sample (sample.key)}
				<li>
					<div>
						<strong>{sample.label}</strong>
						<p class="muted">{sample.headings.join(', ')}</p>
					</div>
					<div class="row">
						<button class="btn quiet" onclick={() => file(sample, 'xlsx')}>Excel<span class="visually-hidden">, {sample.label}</span></button>
						<button class="btn quiet" onclick={() => file(sample, 'csv')}>CSV<span class="visually-hidden">, {sample.label}</span></button>
					</div>
				</li>
			{/each}
		</ul>
		<p class="muted">Leave a box empty when you do not know. You can delete a column you do not need, or add one of your own.</p>
	{/if}
</section>

<section>
	<h3>2. Get your pictures</h3>
	<div class="prose steps"><Markdown blocks={points(program.pictures)} /></div>
</section>

<section>
	<h3>3. Choose the list here</h3>
	<label class="drop" ondragover={(event) => event.preventDefault()} ondrop={drop}>
		<input class="visually-hidden" type="file" multiple disabled={reading} onchange={choose} />
		<span class="big">{reading ? 'Reading' : 'Choose the file with your list'}</span>
		<span class="muted">It is read here in your browser. Nothing is sent until you have checked it. If you have a ZIP file with the list and the pictures in it, choose that.</span>
	</label>
	{#if program.paste}
		<div class="field paste">
			<label for="paste">Or paste a table or a list here</label>
			<textarea id="paste" rows="5" bind:value={words} onpaste={keep} oninput={(event) => { if (event instanceof InputEvent && event.inputType !== 'insertFromPaste') html = ''; }}></textarea>
			<p class="hint">Copy it from Word, Excel, Google Docs or a web page. A list with one thing on each line works too.</p>
			<button class="btn" disabled={!words.trim() || reading} onclick={() => onpaste(html, words)}>Use what I pasted</button>
		</div>
	{/if}
</section>

{#if program.sources.length}
	<p class="muted sources">
		These steps were read in December 2026 from: {#each program.sources as [who, address], index}{index ? ', ' : ''}<a href={address} rel="noopener noreferrer" target="_blank">{who}</a>{/each}. If a menu has moved since, look there.
	</p>
{/if}

<style>
	h2 {
		margin-bottom: 0.75rem;
	}
	h3 {
		margin: 2rem 0 0.6rem;
	}
	.steps :global(li) {
		margin-bottom: 0.5rem;
		overflow-wrap: anywhere;
	}
	.notice {
		max-width: 44rem;
	}
	.samples {
		max-width: 52rem;
		margin-bottom: 0.75rem;
	}
	.samples li {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 0.75rem 2rem;
		padding-block: 0.9rem;
	}
	.samples li > div:first-child {
		flex: 1 1 20rem;
	}
	.samples p {
		margin: 0.2rem 0 0;
		font-size: 0.9rem;
	}
	.drop {
		display: grid;
		gap: 0.4rem;
		justify-items: center;
		text-align: center;
		padding: clamp(1.75rem, 5vw, 3rem) 1.25rem;
		border: 1px dashed var(--rule-2);
		background: var(--raised);
		cursor: pointer;
	}
	.drop:hover {
		border-color: var(--accent-text);
	}
	.drop:focus-within {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
	}
	.drop .muted {
		max-width: 54ch;
	}
	.big {
		font-family: var(--serif);
		font-size: clamp(1.4rem, 3vw, 1.85rem);
	}
	.paste {
		max-width: 44rem;
		margin-top: 1.5rem;
	}
	.paste .btn {
		justify-self: start;
	}
	.sources {
		max-width: 60rem;
		margin-top: 2rem;
		font-size: 0.9rem;
	}
</style>
