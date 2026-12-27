<script lang="ts">
	/** The setting for which other websites may show a collection's public material. */
	import { enhance } from '#lib/client/forms.ts';
	import { ANY_SITE, readEmbedSites } from '#lib/shared/embed.ts';

	let { collection }: { collection: { id: string; embed_sites: string } } = $props();
	const sites = $derived(readEmbedSites(collection.embed_sites));
	const saved = $derived(sites.includes(ANY_SITE) ? 'any' : sites.length ? 'these' : 'none');
	let picked = $state<string | null>(null);
	const choice = $derived(picked ?? saved);
</script>

<section class="ledger" id="other-websites">
	<div class="margin label">Showing this on other websites</div>
	<div class="body fields">
		<p class="muted">
			A museum, a school or a family can show this collection’s exhibits, stories, items and places inside their own web pages. Choose which websites may do that. They
			only ever get what any visitor can already see here. Drafts, private lines and anything kept to a circle never leave. If you take something down here, it is gone
			from their pages too.
		</p>
		<form
			method="POST"
			action="?/showElsewhere"
			{@attach enhance(() =>
				async ({ update, result }) => {
					await update({ reset: false });
					if (result.type === 'success') picked = null;
				})}
		>
			<input type="hidden" name="collection" value={collection.id} />
			<fieldset>
				<legend class="visually-hidden">Which websites may show this collection</legend>
				<label class="check"><input type="radio" name="show_on" value="none" checked={choice === 'none'} onchange={() => (picked = 'none')} /> <span>No other website</span></label>
				<label class="check"><input type="radio" name="show_on" value="these" checked={choice === 'these'} onchange={() => (picked = 'these')} /> <span>Only the websites listed here</span></label>
				<div class={['field list', { quiet: choice !== 'these' }]}>
					<label for="embed-sites">Websites, one on each line</label>
					<textarea id="embed-sites" name="sites" rows="3" placeholder="yourmuseum.org" autocapitalize="off" autocomplete="off" spellcheck="false" oninput={() => (picked = 'these')}
						>{sites.filter((site) => site !== ANY_SITE).join('\n')}</textarea
					>
					<span class="hint">yourmuseum.org also covers www.yourmuseum.org. Add any other address, such as visit.yourmuseum.org, on a line of its own.</span>
				</div>
				<label class="check"
					><input type="radio" name="show_on" value="any" checked={choice === 'any'} onchange={() => (picked = 'any')} />
					<span>Any website. Choose this if you are glad for anyone to pass the collection on. You will not be told who does.</span></label
				>
			</fieldset>
			<p><button class="btn quiet">Save</button></p>
			<p class="muted small">The change is written in the history.</p>
		</form>
	</div>
</section>

<style>
	.fields {
		max-width: 44rem;
	}
	fieldset {
		margin: 0;
		padding: 0;
		border: 0;
	}
	.list {
		margin: 0.25rem 0 0.75rem 1.8rem;
	}
	.list textarea {
		min-height: 5.5rem;
		font-family: var(--mono);
		font-size: 0.95rem;
	}
	.list.quiet {
		opacity: 1;
	}
	.list.quiet:focus-within {
		opacity: 1;
	}
	.small {
		font-size: 0.875rem;
	}
</style>
