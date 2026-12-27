<script lang="ts">
	import { enhance } from '#lib/client/forms.ts';
	import { onMount, tick } from 'svelte';
	import Going from './Going.svelte';
	import { canWriteFolders, chooseFolder, makeCopy, type Made, type Progress } from '#lib/client/copy.ts';
	import { usePasskey } from '#lib/client/passkey.ts';
	import { send } from '#lib/client/send.ts';
	import { formatBytes } from '#lib/shared/dates.ts';

	let { collection, title }: { collection: string; title: string } = $props();
	let scope = $state<'everything' | 'public'>('everything');
	let folders = $state(false);
	let progress = $state<Progress | null>(null);
	let made = $state<Made | null>(null);
	let madeScope = $state<'everything' | 'public'>('everything');
	let where = $state('');
	let problem = $state('');
	let recorded = $state(false);

	onMount(() => {
		folders = canWriteFolders();
	});

	const words = $derived.by(() => {
		if (!progress) return '';
		if (progress.stage === 'catalog') return 'Reading the catalog';
		if (progress.stage === 'writing') return 'Writing the lists';
		const kept = progress.kept ? `, ${progress.kept} were there already` : '';
		return `File ${Math.min(progress.done + 1, progress.total)} of ${progress.total}, ${formatBytes(progress.bytes)} of ${formatBytes(progress.totalBytes)}${kept}`;
	});

	async function start(toFolder: boolean) {
		problem = '';
		made = null;
		recorded = false;
		try {
			// The browser asks for the folder only right after a click, so this comes first.
			const folder = toFolder ? await chooseFolder() : null;
			await usePasskey('confirm');
			const { token } = await send<{ token: string }>('/desk/api/copy-key', { collection });
			where = folder?.name ?? '';
			madeScope = scope;
			made = await makeCopy({ key: token, scope, folder, name: scope === 'public' ? `${title} website` : `${title} copy`, onProgress: (now) => (progress = { ...now }) });
			// The link has to be on the page before it can be pressed.
			await tick();
			if (made.downloads.length === 1) document.querySelector<HTMLAnchorElement>('a.save')?.click();
		} catch (error) {
			if ((error as Error).name !== 'AbortError') problem = (error as Error).message;
		} finally {
			progress = null;
		}
	}
</script>

{#if progress}
	<Going {words} value={progress.stage === 'writing' ? 1 : progress.bytes} max={progress.stage === 'writing' ? 1 : progress.totalBytes} />
{:else}
	<fieldset class="what">
		<legend class="visually-hidden">What to copy</legend>
		<label class="check">
			<input type="radio" bind:group={scope} value="everything" />
			<span><strong>Everything.</strong> <span class="muted">Every file and all that is written about them, private things too. An archive can be made from it again.</span></span>
		</label>
		<label class="check">
			<input type="radio" bind:group={scope} value="public" />
			<span><strong>Only what visitors can see.</strong> <span class="muted">A small website in a folder. Open it without the internet, hand it out, or put it on any web host.</span></span>
		</label>
	</fieldset>
	<div class="row">
		{#if folders}
			<button type="button" class="btn" onclick={() => start(true)}>Save it to a folder or a drive</button>
			<button type="button" class="btn quiet" onclick={() => start(false)}>Save it as a ZIP file</button>
		{:else}
			<button type="button" class="btn" onclick={() => start(false)}>Save it as a ZIP file</button>
		{/if}
	</div>
	<p class="hint muted">
		{#if folders}
			Choose a USB drive, or a folder that Google Drive, Dropbox or OneDrive keeps in step. Choose the same place next time, and only what is new is copied.
		{:else}
			A large archive comes in several ZIP files. In Chrome or Edge on a computer you can also save straight to a drive, and later copy only what is new.
		{/if}
	</p>
{/if}

{#if problem}<p class="notice" role="alert">{problem}</p>{/if}

{#if made}
	<div class="notice good" role="status">
		<p>
			<strong>{made.downloads.length ? 'The copy is ready to save.' : 'The copy is made.'}</strong>
			{made.items} {made.items === 1 ? 'item' : 'items'} and {made.files} {made.files === 1 ? 'file' : 'files'}, {formatBytes(made.bytes)}. Each one matched its fingerprint.
		</p>
		{#if made.downloads.length}
			<ul class="plain">
				{#each made.downloads as one (one.url)}
					<li><a class="save" href={one.url} download={one.name}>Save {one.name}</a> <span class="label">{formatBytes(one.size)}</span></li>
				{/each}
			</ul>
			<p>
				{#if made.downloads.length > 1}Save all of them, and keep them together.{:else}Your browser should have saved it already. If you cannot find it among your downloads, press the link.{/if}
				Then move it to where it will be kept. Leaving this page throws away what has not been saved.
			</p>
		{:else}
			<p>It is in “{where}”. Open {madeScope === 'public' ? 'index.html' : 'START-HERE.html'} there to read it, with or without the internet.</p>
		{/if}
		{#if made.leftOver}<p>{made.leftOver} files in that folder are no longer in the archive. They were left alone, and are listed in data/catalog/left-over-files.csv.</p>{/if}
		{#if made.removed}<p>{made.removed} {made.removed === 1 ? 'file was' : 'files were'} taken out of the folder, because visitors can no longer see {made.removed === 1 ? 'it' : 'them'} or {made.removed === 1 ? 'it is' : 'they are'} no longer needed.</p>{/if}
		{#if madeScope === 'public'}<p>If you put it on a web host where an older one is, delete the older one there first. Otherwise things you have closed since would still be on the web.</p>{/if}
		{#if made.refused.length}<p>Your browser would not write {made.refused.length} of the files because of their names: {made.refused.slice(0, 5).join(', ')}. Save a ZIP file as well to have those.</p>{/if}
	</div>
	{#if madeScope === 'everything' && !recorded}
		<form method="POST" action="?/addCopy" {@attach enhance(() => async ({ update, result }) => { await update({ reset: false }); recorded = result.type === 'success'; })}>
			<input type="hidden" name="collection" value={collection} />
			<p>Write down where it is, so that someone can find it when you are not here.</p>
			<div class="pair">
				<div class="field"><label for="made-location">Where it is kept</label><input id="made-location" name="location" type="text" required value={where} placeholder="Drive in the church office safe" /></div>
				<div class="field"><label for="made-keeper">Who keeps it</label><input id="made-keeper" name="keeper" type="text" /></div>
			</div>
			<button class="btn quiet">Write it down</button>
		</form>
	{/if}
{/if}

<style>
	.what {
		border: 0;
		padding: 0;
		margin: 0 0 1rem;
		max-width: 44rem;
	}
	.hint {
		margin-top: 0.6rem;
		font-size: 0.925rem;
	}
	.notice {
		margin-block: 1.25rem;
	}
	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
		gap: 0 0.75rem;
		max-width: 44rem;
	}
</style>
