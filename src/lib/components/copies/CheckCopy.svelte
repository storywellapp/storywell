<script lang="ts">
	import ChooseCopy from './ChooseCopy.svelte';
	import Going from './Going.svelte';
	import { checkCopy, type Checked } from '#lib/client/copy.ts';
	import { findCopy } from '#lib/client/shelf.ts';

	let at = $state<{ done: number; total: number } | null>(null);
	let result = $state<Checked | null>(null);
	let problem = $state('');
	const bad = $derived((result?.changed.length ?? 0) + (result?.missing.length ?? 0));

	async function check(files: File[]) {
		problem = '';
		result = null;
		at = { done: 0, total: 0 };
		try {
			const shelf = await findCopy(files);
			if (!shelf) throw new Error('There is no copy in that folder. Choose the one that has START-HERE.html in it.');
			result = await checkCopy(shelf, (done, total) => (at = { done, total }));
		} catch (error) {
			problem = (error as Error).message;
		} finally {
			at = null;
		}
	}
</script>

<p class="muted">Drives wear out quietly. This reads every file in a copy again and compares it with the fingerprint taken when the copy was made. Your browser does it, and nothing is sent anywhere.</p>
{#if at}
	<Going words={at.total ? `${at.done} of ${at.total} files read` : 'Opening the copy'} value={at.done} max={at.total} />
{:else}
	<ChooseCopy onchoose={check} />
{/if}
{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
{#if result}
	<div class={['notice', { good: bad === 0 }]} role="status">
		{#if bad === 0}
			<p><strong>This copy is sound.</strong> All {result.checked} files are as they were on {result.made || 'the day it was made'}.</p>
		{:else}
			<p><strong>{bad} of {result.checked} files {bad === 1 ? 'is' : 'are'} not right.</strong> Make a new copy on another drive soon, and do not rely on this one.</p>
			<ul class="list">
				{#each [...result.missing.map((path) => ['Missing', path]), ...result.changed.map((path) => ['Changed', path])].slice(0, 20) as [what, path] (path)}
					<li>{what}: {path}</li>
				{/each}
			</ul>
			{#if bad > 20}<p>And {bad - 20} more.</p>{/if}
		{/if}
		{#if result.extra}<p>{result.extra} other {result.extra === 1 ? 'file is' : 'files are'} in the folder, which the copy did not put there.</p>{/if}
	</div>
{/if}

<style>
	.notice {
		margin-top: 1.25rem;
	}
	.list {
		margin: 0.5rem 0;
		padding-left: 1.2em;
		overflow-wrap: anywhere;
	}
</style>
