<script lang="ts">
	import { invalidateAll } from '$app/navigation';

	let {
		help,
		scan,
		draft,
		use
	}: {
		help: { engine: string; name: string; asks: boolean; refused: string | null; left: number };
		scan: { id: string; name: string; mime: string; pages: number | null };
		draft: { body: string } | null;
		/** Puts the words where a person can change and save them. */
		use: (words: string) => void;
	} = $props();

	let busy = $state(false);
	let question = $state(false);
	let problem = $state('');

	async function draftIt() {
		question = false;
		busy = true;
		problem = '';
		try {
			const { ask, drawPage } = await import('#lib/client/helpers.ts');
			await ask(`/desk/api/helpers/describe/${scan.id}${help.asks ? `?sure=${encodeURIComponent(help.name)}` : ''}`, 'POST', await drawPage(scan, 1));
			await invalidateAll();
		} catch (error) {
			problem = (error as Error).message;
		}
		busy = false;
	}

	async function drop() {
		const { ask } = await import('#lib/client/helpers.ts');
		await ask(`/desk/api/helpers/describe/${scan.id}`, 'DELETE').catch((error: Error) => (problem = error.message));
		await invalidateAll();
	}
</script>

<div class="help">
	{#if draft}
		<div class="notice">
			<p class="label">A draft by software. Nobody has checked it, and visitors cannot see it.</p>
			{#if draft.body}
				<p>{draft.body}</p>
				<p class="muted">Compare it with the picture. Software is told not to say who someone is, or to guess their race, age or feelings. Take out anything like that.</p>
				<div class="row"><button type="button" class="btn quiet" onclick={() => use(draft.body)}>Put it in the box</button><button type="button" class="link-btn" onclick={drop}>Throw it away</button></div>
			{:else}
				<p>The software could not make out what this picture shows.</p>
				<button type="button" class="link-btn" onclick={drop}>All right</button>
			{/if}
		</div>
	{:else if question}
		<div class="notice" role="alert">
			<p><strong>This picture is not open to everyone.</strong> May it go to {help.name} to be described?</p>
			<div class="row"><button type="button" class="btn" onclick={draftIt}>Yes, send it to {help.name}</button><button type="button" class="btn quiet" onclick={() => (question = false)}>Not now</button></div>
		</div>
	{:else if help.refused}
		<p class="muted small">{help.refused}</p>
	{:else}
		<button type="button" class="btn quiet" disabled={busy || help.left === 0} onclick={() => (help.asks ? (question = true) : draftIt())}>{busy ? 'Looking at the picture' : 'Ask software for a draft'}</button>
		<span class="muted small">{help.left === 0 ? 'This month’s pages are used up.' : `The picture goes to ${help.name}.`}</span>
	{/if}
	{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
</div>

<style>
	.help {
		margin: -0.25rem 0 1.25rem;
	}
	.small {
		font-size: 0.95rem;
	}
	.notice {
		margin-top: 0.5rem;
	}
</style>
