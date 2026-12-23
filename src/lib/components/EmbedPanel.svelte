<script lang="ts">
	/**
	 * "Show this on your website": the two lines to paste, a few choices that
	 * change them, and where they go in the usual website builders.
	 */
	import { page } from '$app/state';
	import { ANY_SITE, EMBED_LOOKS, embedSnippet, frameAddress, readEmbedSites, type EmbedLook } from '#lib/shared/embed.ts';

	let {
		path,
		collection,
		published,
		what = 'exhibit'
	}: {
		/** The ordinary address of the page, starting with a slash. */
		path: string;
		collection: { id: string; slug: string; embed_sites?: string };
		published: boolean;
		/** What it is called in the instructions. */
		what?: 'exhibit' | 'tour';
	} = $props();

	const uid = $props.id();
	const LOOK_LABEL: Record<EmbedLook, string> = {
		page: 'Take the colors of my website',
		light: 'White wall',
		paper: 'Warm paper',
		dark: 'Dark room'
	};

	let look = $state<EmbedLook>('page');
	let ownAccent = $state(false);
	let accent = $state('');
	let full = $state(false);
	let intro = $state(true);
	let copied = $state('');
	let box = $state<HTMLTextAreaElement>();

	const known = $derived(
		collection.embed_sites ?? ((page.data.mine ?? []) as { id: string; embed_sites?: string }[]).find((row) => row.id === collection.id)?.embed_sites
	);
	const sites = $derived(readEmbedSites(known));
	const choices = $derived({ look, accent: ownAccent && /^#[0-9a-f]{6}$/i.test(accent) ? accent : '', full, intro });
	const archive = $derived(page.url.origin);
	const linkText = $derived(`Open this at ${page.data.site?.name ?? 'the archive'}`);
	const snippet = $derived(embedSnippet(archive, path, linkText, choices));
	const frame = $derived(frameAddress(archive, path, choices));

	async function copy(what: string, value: string) {
		try {
			await navigator.clipboard.writeText(value);
			copied = what;
			setTimeout(() => (copied = ''), 2500);
		} catch {
			box?.select();
		}
	}
</script>

<div class="panel">
	<h2>Show this {what === 'tour' ? 'tour ' : ''}on your website</h2>
	<p class="muted">
		Paste two lines into a page of your own website, and this appears there in your website’s own type and colors. It stays up to date by itself. If it is taken down here,
		it is gone from there too.
	</p>

	{#if !published}
		<p class="notice">This is not public yet. You can paste the lines now. Until it is published for anyone to read, your website shows a plain link in its place.</p>
	{/if}
	{#if known !== undefined && sites.length === 0}
		<p class="notice">
			No other website may show this collection yet. <a href="/desk/settings?c={collection.id}#other-websites">Add your website in Settings</a> first.
		</p>
	{:else if sites.length && !sites.includes(ANY_SITE)}
		<p class="muted small">
			Allowed on {sites.join(', ')}. <a href="/desk/settings?c={collection.id}#other-websites">Change this in Settings</a>.
		</p>
	{:else if sites.includes(ANY_SITE)}
		<p class="muted small">Any website may show this collection. <a href="/desk/settings?c={collection.id}#other-websites">Change this in Settings</a>.</p>
	{/if}

	<div class="choices">
		<div class="field">
			<label for="{uid}-look">Look</label>
			<select id="{uid}-look" bind:value={look}>
				{#each EMBED_LOOKS as value (value)}<option {value}>{LOOK_LABEL[value]}</option>{/each}
			</select>
		</div>
		<div>
			<label class="check"><input type="checkbox" bind:checked={full} /> <span>Fill the width of the window, where the page allows it</span></label>
			<label class="check"><input type="checkbox" checked={!intro} onchange={(event) => (intro = !event.currentTarget.checked)} /> <span>Leave out the title and summary, because my page has its own</span></label>
			<label class="check"><input type="checkbox" bind:checked={ownAccent} /> <span>Choose the color of links and marks</span></label>
			{#if ownAccent}
				<div class="field accent">
					<label for="{uid}-accent">Color</label>
					<input id="{uid}-accent" type="text" bind:value={accent} placeholder="#a63d2f" maxlength="7" autocapitalize="off" spellcheck="false" />
					<span class="hint">A hex color, such as #a63d2f.</span>
				</div>
			{/if}
		</div>
	</div>

	<div class="field">
		<label for="{uid}-lines">The lines to paste</label>
		<textarea id="{uid}-lines" bind:this={box} readonly rows="5" value={snippet} onfocus={(event) => event.currentTarget.select()}></textarea>
	</div>
	<p class="row">
		<button type="button" class="btn" onclick={() => copy('lines', snippet)}>Copy the lines</button>
		<span class="muted small" role="status">{copied === 'lines' ? 'Copied. Now paste them into your page.' : ''}</span>
	</p>

	<h3>Where they go</h3>
	<div class="where">
		<details>
			<summary>WordPress</summary>
			<p>Edit the page and add a block called <strong>Custom HTML</strong>. Press <strong>Edit HTML</strong>, paste the lines under the HTML tab, press <strong>Update</strong>, and save the page. While you are editing, WordPress shows only a link. Look at the page itself to see the {what}.</p>
			<p>An administrator or editor has to do it, because WordPress removes scripts other people paste. They can save the block as a synced pattern, which an author can then add to a post. On WordPress.com this needs a paid plan with hosting features turned on.</p>
			<p>If you cannot do that, paste this page’s ordinary address on a line of its own. WordPress then shows it in a frame that scrolls.</p>
		</details>
		<details>
			<summary>Squarespace</summary>
			<p>Edit the page, add a <strong>Code</strong> block, choose HTML, and paste the lines. This works on the Core plan and above. Squarespace may show a note in place of the exhibit while you are editing. Look at the page signed out to see it. If visitors see only a link until they reload, turn off Ajax loading in Site Styles.</p>
		</details>
		<details>
			<summary>Wix</summary>
			<p>Add a <strong>Custom Element</strong>. For its source choose Server URL and give <code>{archive}/embed/v1.js</code>. For its tag name give <code>storywell-embed</code>. Then add an attribute called <code>src</code> with the value <code>{archive}{path}</code>. Wix asks for a Premium plan and your own domain for this. Do not use Embed HTML for the lines above, because it hides which website they are on.</p>
			<p>Without those, use the frame below.</p>
		</details>
		<details>
			<summary>Shopify</summary>
			<p>In the theme editor, open the page, add a <strong>Custom Liquid</strong> section, and paste the lines.</p>
		</details>
		<details>
			<summary>Google Sites</summary>
			<p>Google Sites does not take scripts into the page itself, so use the frame below: Insert, then Embed, then By URL. Google shows it from addresses of its own, so it works only for a collection that any website may show. Otherwise, add a button that links here.</p>
		</details>
		<details>
			<summary>Someone else looks after our website</summary>
			<p>Send them the lines above and say: “Please paste this where the {what} should appear on the page.” The website’s address also has to be on the list in Settings.</p>
		</details>
		<details>
			<summary>My website builder does not allow scripts</summary>
			<p>Use this address wherever it asks for a page to embed or a frame. It looks like the archive rather than like your website, and you choose its height.</p>
			<div class="field"><label for="{uid}-frame" class="visually-hidden">Address for a frame</label><input id="{uid}-frame" type="text" readonly value={frame} onfocus={(event) => event.currentTarget.select()} /></div>
			<p class="row"><button type="button" class="btn quiet" onclick={() => copy('frame', frame)}>Copy the address</button><span class="muted small" role="status">{copied === 'frame' ? 'Copied.' : ''}</span></p>
		</details>
	</div>
</div>

<style>
	.panel {
		max-width: 44rem;
	}
	h2 {
		margin-bottom: 0.5rem;
	}
	h3 {
		margin: 1.75rem 0 0.5rem;
	}
	.notice {
		margin-block: 0.75rem;
	}
	.small {
		font-size: 0.875rem;
	}
	.choices {
		margin-block: 1.25rem 0.5rem;
	}
	.choices select {
		max-width: 22rem;
	}
	.accent {
		margin: 0.25rem 0 0.75rem 1.8rem;
		max-width: 12rem;
	}
	textarea,
	.where input {
		font-family: var(--mono);
		font-size: 0.8rem;
		line-height: 1.55;
		overflow-wrap: anywhere;
	}
	.where {
		border-top: 1px solid var(--rule);
	}
	details {
		border-bottom: 1px solid var(--rule);
	}
	summary {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-height: 2.75rem;
		cursor: pointer;
	}
	summary::before {
		content: '+';
		width: 0.8rem;
		color: var(--ink-3);
	}
	details[open] summary::before {
		content: '−';
	}
	summary::-webkit-details-marker {
		display: none;
	}
	details p {
		margin-left: 1.4rem;
	}
	details .field {
		margin: 0 0 0.75rem 1.4rem;
	}
	code {
		font-family: var(--mono);
		font-size: 0.85em;
		overflow-wrap: anywhere;
	}
</style>
