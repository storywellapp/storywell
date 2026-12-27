<script lang="ts">
	import OtherLanguages from '#lib/components/OtherLanguages.svelte';
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import DescribePicture from '#lib/components/DescribePicture.svelte';
	import PrivateDetails from '#lib/components/PrivateDetails.svelte';
	import Suggestions from '#lib/components/Suggestions.svelte';
	import FileCare from '#lib/components/FileCare.svelte';
	import { pagesBefore } from '#lib/shared/pages.ts';
	import { confirmFirst } from '#lib/client/confirm.ts';
	import { formatChosenDay, formatMoment } from '#lib/shared/dates.ts';
	import Approve from '#lib/components/Approve.svelte';
	import KindSelect from '#lib/components/KindSelect.svelte';
	import OwnFieldInputs from '#lib/components/OwnFieldInputs.svelte';
	import TermLookup from '#lib/components/TermLookup.svelte';
	import { LINK_CHOICES } from '#lib/shared/links.ts';
	import { startingPoint } from '#lib/shared/starting-points.ts';
	import { BASES, permissionLabel } from '#lib/shared/basis.ts';
	import { makeWebCopy } from '#lib/client/intake.ts';
	import { invalidateAll } from '$app/navigation';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { WEB_SIZE } from '#lib/shared/pages.ts';
	import { CHECKLIST, LICENSES, RIGHTS } from '#lib/shared/vocab.ts';

	let { data, form }: PageProps = $props();

	const item = $derived(data.item);
	const before = $derived(pagesBefore(data.files));
	const hasPicture = $derived(data.files.some((file) => file.mime.startsWith('image/')));
	const stateLabel = { draft: 'Draft', review: 'Waiting for review', published: 'Published', withdrawn: 'Withdrawn' };

	// svelte-ignore state_referenced_locally
	let recordAccess = $state(data.item.record_access as string);
	// svelte-ignore state_referenced_locally
	let fileAccess = $state(data.item.file_access as string);
	let problem = $state('');

	/** Standard terms picked since the page was opened. They are kept when the item is saved. */
	let terms = $state<string[]>([]);
	const linkProblem = $derived(form && 'at' in form && form.at === 'links' ? ((form as { problem?: string }).problem ?? '') : '');
	const linking = $derived(form && 'linking' in form ? form.linking : null);

	/** Puts a term in the Subjects box, with semicolons if any of them has a comma in it, as many do. */
	function addSubject(term: { label: string; uri: string }) {
		const box = document.getElementById('subjects') as HTMLInputElement;
		const now = box.value.split(box.value.includes(';') ? ';' : ',').map((words) => words.trim()).filter(Boolean);
		const all = now.includes(term.label) ? now : [...now, term.label];
		box.value = all.some((words) => words.includes(',')) ? `${all.join('; ')};` : all.join(', ');
		terms = [...terms, `${term.label}\t${term.uri}`];
	}

	/** A draft by software goes into the box, where a person changes and saves it. */
	function useDescription(words: string) {
		const box = document.getElementById('alt_text') as HTMLTextAreaElement;
		box.value = words;
		box.focus();
	}

	// svelte-ignore state_referenced_locally
	let basis = $state(data.item.basis as string);
	const reason = $derived(BASES.find((choice) => choice.key === basis));
	const letter = $derived(data.permissions.find((permission) => permission.id === item.permission_id));
	const at = (place: string) => (form && 'at' in form && form.at === place ? (form as { problem?: string; saved?: boolean; newOwner?: string | null }) : null);
	let making = $state('');

	/** Once visitors get small copies only, every picture needs one, or there is nothing for them to see. */
	async function makeSmallCopies() {
		const without = data.files.filter((file) => file.mime.startsWith('image/') && file.mime !== 'image/svg+xml' && file.web_width === null && !file.public_copy);
		let failed = 0;
		for (const [index, file] of without.entries()) {
			making = `Making a small copy, ${index + 1} of ${without.length}`;
			try {
				if (!(await makeWebCopy(file, undefined, WEB_SIZE)).made) failed++;
			} catch {
				failed++;
			}
		}
		if (without.length) await invalidateAll();
		making = failed ? `${failed === 1 ? 'One picture has' : `${failed} pictures have`} no small copy yet. Add one under Files.` : '';
	}

	const explain = $derived.by(() => {
		const findable = { public: 'Anyone can find this record', circle: 'Only the circles you choose can find this record', stewards: 'Only stewards can find this record' }[recordAccess];
		const openable = { public: 'anyone can open the files', circle: 'only chosen circles can open the files', stewards: 'only stewards can open the files', none: 'the files are not available online' }[fileAccess];
		return `${findable}, and ${openable}.`;
	});

</script>

{#snippet privateDetails()}
	{#if data.checking}
		<!-- Saved words are new words, so what was marked before them is cleared. -->
		{#key data.checking.version}<PrivateDetails itemId={item.id} help={data.checking.help} auto={data.checking.auto} />{/key}
	{/if}
{/snippet}

{#snippet nextStep()}
<section class="ledger step">
	<div class="margin label">Next step</div>
	<div class="body">
		{#if item.status === 'draft'}
			{@render privateDetails()}
			<form method="POST" action="?/submit" {@attach enhance()}>
				<h2>Before this is published</h2>
				<p class="muted">{data.secondReview ? 'A second steward will look at it before it goes live.' : 'This will publish it.'}</p>
				{#if item.record_access === 'stewards'}<p class="notice">Visitors will not see it yet, because it is still set to “Stewards only”. You can change that under <a href="#who">Who can see this</a>.</p>{/if}
				{#each CHECKLIST as question}
					<label class="check">
						<input type="checkbox" name={question.key} />
						<span><strong>{question.title}.</strong> {question.text}</span>
					</label>
				{/each}
				<p class="send"><button class="btn">{data.secondReview ? 'Send for review' : 'Publish'}</button></p>
			</form>
		{:else if item.status === 'review'}
			{#if data.steward && !(data.secondReview && data.isSubmitter)}
				<h2>Approve this?</h2>
				<p class="muted">Read it through. Approving makes it visible to the people chosen under “Who can see this”.{#if data.files.some((file) => file.web_width)}&#32;Under Files, compare the copy visitors get with the original.{/if}</p>
				{@render privateDetails()}
				<div class="row">
					<Approve revision={item.revision} />
					<form method="POST" action="?/sendBack" {@attach enhance()}><button class="btn quiet">Send back to draft</button></form>
				</div>
			{:else}
				<h2>Waiting for a second steward</h2>
				<p class="muted">Someone other than the person who sent this needs to approve it.</p>
			{/if}
		{:else if item.status === 'published'}
			{#if data.steward}
				<h2>This is published</h2>
				<details>
					<summary>Withdraw this item</summary>
					<form method="POST" action="?/withdraw" {@attach enhance()} class="stack">
						<p class="muted">It leaves public view and search immediately. One steward can do this, and it can be undone.</p>
						<div class="field">
							<label for="tombstone">What visitors will read <span class="muted">(optional)</span></label>
							<input id="tombstone" name="tombstone" type="text" placeholder="Withdrawn at the request of the family." />
						</div>
						<button class="btn danger">Withdraw now</button>
					</form>
				</details>
			{:else}
				<p class="muted">This is published. A steward can make changes.</p>
			{/if}
		{:else if data.steward}
			<h2>This is withdrawn</h2>
			<p class="muted">It is hidden from everyone except stewards.</p>
			<div class="row">
				<form method="POST" action="?/restore" {@attach enhance()}><button class="btn quiet">Send back to review</button></form>
				{#if data.canDelete}
					<form method="POST" action="?/destroy" {@attach enhance(confirmFirst((message) => (problem = message)))}>
						<button class="btn danger">Delete for good</button>
					</form>
				{:else if data.secondReview}
					<span class="muted small">A second steward can delete this for good.</span>
				{/if}
			</div>
		{/if}
	</div>
</section>
{/snippet}

<svelte:head><title>{item.title} · Desk</title></svelte:head>

<div class="spread top">
	<div>
		<p class="number">{item.accession} · {stateLabel[item.status]}</p>
		<h1>{item.title}</h1>
	</div>
	<div class="row"><OtherLanguages kind="item" id={item.id} /><a class="btn quiet" href="/i/{item.accession}">See it as visitors do</a></div>
</div>

{#if form?.problem || problem}<p class="notice" role="alert">{form?.problem || problem}</p>{/if}
{#if form?.movedToReview}<p class="notice">This has gone back for review, and it is hidden until a second steward approves it.</p>{:else if form?.saved}<p class="notice good" role="status">Saved.</p>{/if}

{#if data.deposit}
	<section class="ledger">
		<div class="margin label">Given by</div>
		<div class="body">
			<p><a href="/desk/deposits/{data.deposit.id}">{data.deposit.depositor_name}</a></p>
			<p class="muted">
				{data.deposit.terms.show_public ? 'Asked for this to be shown publicly.' : 'Did not ask for this to be shown publicly.'}
				{data.deposit.terms.allow_download ? ' Downloads allowed.' : ' Downloads not allowed.'}
			</p>
		</div>
	</section>
{/if}

{#if data.interview}
	<section class="ledger interview">
		<div class="margin label">Interview</div>
		<div class="body">
			<p class="narrator">{data.interview.narrator}</p>
			<p><span class="pill" data-status={data.interview.status}>{data.interview.statusLabel}</span></p>
			<p class="muted">
				{#if data.interview.lines}{data.interview.lines} lines of transcript{#if data.interview.private}, {data.interview.private} kept private{/if}.{:else}No transcript yet.{/if}
			</p>
			<p><a class="btn quiet" href="/desk/items/{item.id}/interview">Open the interview tools</a></p>
		</div>
	</section>
{/if}

{#if item.status !== 'draft'}{@render nextStep()}{/if}

<form method="POST" action="?/save" {@attach enhance(() => ({ update }) => update({ reset: false }))}>
	<section class="ledger">
		<div class="margin label">What it is</div>
		<div class="body fields">
			{#if item.thumb_file_id}
				{#snippet picture()}<img class="seen" src="/file/{item.thumb_file_id}/small" alt={item.alt_text || 'The picture this page is about'} />{/snippet}
				{#if item.content_note}<details class="covered"><summary>Show the picture</summary>{@render picture()}</details>{:else}{@render picture()}{/if}
			{/if}
			<div class="field"><label for="title">Title</label><input id="title" name="title" type="text" value={item.title} required /><span class="hint">Describe it in respectful, plain terms.</span></div>
			<div class="field"><label for="title_as_found">Title as found <span class="muted">(optional)</span></label><input id="title_as_found" name="title_as_found" type="text" value={item.title_as_found} /><span class="hint">The original wording, kept for accuracy, even if harmful.</span></div>
			<div class="pair">
				<div class="field">
					<label for="kind">Kind</label>
					<KindSelect id="kind" name="kind" value={item.kind} collectionKind={data.collectionKind} />
				</div>
				<div class="field"><label for="date_text">Date</label><input id="date_text" name="date_text" type="text" value={item.date_text} placeholder="about 1893" /></div>
			</div>
			<div class="pair">
				<div class="field">
					<label for="series">Part of <span class="muted">(optional)</span></label>
					<input id="series" name="series" type="text" value={item.series} list="all-series" maxlength="300" />
					<datalist id="all-series">{#each data.allSeries as name (name)}<option value={name}></option>{/each}</datalist>
					<span class="hint">A series, album, box or body of work, such as Auburn Avenue, 1978-1984. Items with the same words here are shown together.</span>
				</div>
				<div class="field"><label for="local_id">Your own number <span class="muted">(optional)</span></label><input id="local_id" name="local_id" type="text" value={item.local_id} maxlength="100" /><span class="hint">The object or catalog number you already use, such as 1994.12.3.</span></div>
			</div>
			<div class="field"><label for="summary">One-line summary</label><input id="summary" name="summary" type="text" value={item.summary} /></div>
			<div class="field"><label for="description">Description</label><textarea id="description" name="description" rows="6">{item.description}</textarea></div>
			{#if hasPicture}
				<div class="field"><label for="alt_text">What the picture shows</label><textarea id="alt_text" name="alt_text" rows="2" maxlength="1000">{item.alt_text}</textarea><span class="hint">For people who cannot see it. Say who and what is in the picture in a sentence or two, as you would to a friend on the phone.</span></div>
				{#if data.describing}<DescribePicture {...data.describing} use={useDescription} />{/if}
			{/if}
			<div class="field"><label for="content_note">Note before viewing <span class="muted">(optional)</span></label><textarea id="content_note" name="content_note" rows="2">{item.content_note}</textarea><span class="hint">Warn people about violence, racist language or images of the dead.</span></div>
		</div>
	</section>
	<section class="ledger">
		<div class="margin label">Where it came from</div>
		<div class="body fields">
			<div class="pair">
				<div class="field"><label for="creator">By</label><input id="creator" name="creator" type="text" value={item.creator} /></div>
				<div class="field"><label for="publisher">Publisher</label><input id="publisher" name="publisher" type="text" value={item.publisher} /></div>
			</div>
			<div class="pair">
				<div class="field"><label for="place">Place</label><input id="place" name="place" type="text" value={item.place} /></div>
				<div class="field"><label for="language">Language</label><input id="language" name="language" type="text" value={item.language} maxlength="20" /><span class="hint">For example English. Leave it empty if there are no words.</span></div>
			</div>
			<div class="field"><label for="source">Source</label><input id="source" name="source" type="text" value={item.source} /><span class="hint">Who holds the original, and where.</span></div>
			<div class="field"><label for="source_url">Link to the original</label><input id="source_url" name="source_url" type="url" value={item.source_url} /></div>
			<div class="field"><label for="subjects">Subjects</label><input id="subjects" name="subjects" type="text" value={data.subjects.some((subject) => subject.includes(',')) ? data.subjects.join('; ') + ';' : data.subjects.join(', ')} /><span class="hint">Separate with commas, or with semicolons if a subject has a comma in it.</span></div>
			{#each terms as term (term)}<input type="hidden" name="term" value={term} />{/each}
			{#if data.steward}<TermLookup id="look-up-subject" collectionId={item.collection_id} kind="subjects" choose={addSubject} />{/if}
		</div>
	</section>
	<OwnFieldInputs fields={data.own} suggest={data.steward ? startingPoint(data.collectionKind).fields.map((field) => field.label) : []} settings="/desk/settings?c={item.collection_id}#fields" />
	<section class="ledger">
		<div class="margin label">Rights</div>
		<div class="body fields">
			<div class="field">
				<label for="rights">Copyright status</label>
				<select id="rights" name="rights" value={item.rights}><optgroup label="What the archive knows">{#each RIGHTS as [value, label]}<option {value}>{label}</option>{/each}</optgroup><optgroup label="A license from the person who owns the rights">{#each LICENSES as [value, label]}<option {value}>{label}</option>{/each}</optgroup></select>
				<span class="hint">Choose a Creative Commons license only if you own the rights, or the owner has said yes in writing. It cannot be taken back.</span>
			</div>
			<div class="field"><label for="rights_holder">Rights holder</label><input id="rights_holder" name="rights_holder" type="text" value={item.rights_holder} /></div>
			<div class="field"><label for="rights_note">Notes on rights</label><input id="rights_note" name="rights_note" type="text" value={item.rights_note} /></div>
			<button class="btn">Save changes</button>
			{#if item.status === 'published' && data.secondReview}<p class="muted hint after">Changes to a published item go back for review, and it is hidden until a second steward approves them.</p>{/if}
		</div>
	</section>
</form>

{#if data.steward && item.status !== 'withdrawn'}
	<section class="ledger" id="why">
		<div class="margin label">Why it may be here</div>
		<div class="body fields">
			<div class="spread"><p class="muted">For you and the stewards after you. Visitors read a line about it only where it says so.</p><HelpLink topic="things-that-are-not-yours" /></div>
			{#if at('why')?.problem}<p class="notice" role="alert">{at('why')?.problem}</p>{/if}
			{#if at('why')?.newOwner}<p class="notice good">The owner is written down, and the files are closed until they say yes. <a href="/desk/rights/{at('why')?.newOwner}">Write to them, and keep their answer</a></p>{/if}
			<form method="POST" action="?/reason#why" {@attach enhance(() => async ({ result, update }) => { await update({ reset: false }); if (result.type === 'success' && item.small_only) await makeSmallCopies(); })}>
				<fieldset>
					<legend class="visually-hidden">Why it may be here</legend>
					{#each BASES as choice (choice.key)}
						<label class="option"><input type="radio" name="basis" value={choice.key} bind:group={basis} /> <span><strong>{choice.title}.</strong> <span class="muted">{choice.hint}</span></span></label>
					{/each}
				</fieldset>
				{#if basis === 'permission'}
					<div class="pair">
						<div class="field">
							<label for="permission">Who said so</label>
							<select id="permission" name="permission" value={item.permission_id ?? ''}>
								<option value="">Choose the owner</option>
								{#each data.permissions as permission (permission.id)}<option value={permission.id}>{permission.owner} ({permissionLabel(permission.state).toLowerCase()})</option>{/each}
							</select>
						</div>
						<div class="field"><label for="new_owner">Or write somebody new</label><input id="new_owner" name="new_owner" type="text" maxlength="300" /></div>
					</div>
				{/if}
				{#if letter}<p class="label"><a href="/desk/rights/{letter.id}">What {letter.owner} said</a> · {permissionLabel(letter.state)}{#if letter.state === 'given' && letter.ends_at}, until {formatChosenDay(letter.ends_at)}{/if}</p>{/if}
				{#if reason?.visitors}<p class="label">Visitors read: “{reason.visitors}”</p>{/if}
				{#if reason?.note}<div class="field"><label for="basis_note">Your note <span class="muted">(only stewards see it)</span></label><textarea id="basis_note" name="basis_note" rows="3" placeholder={reason.note}>{item.basis_note}</textarea></div>{:else}<input type="hidden" name="basis_note" value={item.basis_note} />{/if}
				<div class="field"><label for="credit_line">Credit, word for word <span class="muted">(optional)</span></label><input id="credit_line" name="credit_line" type="text" maxlength="500" value={item.credit_line} /><span class="hint">Use it when the owner told you what to print. Without it, the credit is made from the maker, the rights holder and your archive’s name.</span></div>
				<label class="check"><input type="checkbox" name="small_only" checked={item.small_only === 1} /> <span><strong>Visitors get a smaller copy of the pictures, never the original.</strong> <span class="muted">Up to {WEB_SIZE} pixels on the longer side.</span></span></label>
				<label class="check"><input type="checkbox" name="here_only" checked={item.here_only === 1} /> <span><strong>Keep the files on this archive’s own pages.</strong> <span class="muted">They leave the embeds on other websites, and the addresses other archives read. A visitor can still save what a screen can show.</span></span></label>
				<button class="btn quiet" disabled={making.startsWith('Making')}>Save the reason</button>
				{#if making}<p class="label" role="status">{making}</p>{/if}
			</form>
		</div>
	</section>
{/if}

{#if data.suggesting && item.status !== 'withdrawn'}
	<section class="ledger" id="suggestions">
		<div class="margin label">Suggestions</div>
		<div class="body"><Suggestions itemId={item.id} {...data.suggesting} names={data.features?.names !== false} date={item.date_text} place={item.place} goesBack={item.status === 'published' && data.secondReview} /></div>
	</section>
{/if}

{#if data.steward && item.status !== 'withdrawn'}
	<section class="ledger" id="links">
		<div class="margin label">Links</div>
		<div class="body fields">
			<p class="muted">Tie this to another item in the collection, such as the letter that answers it or the album it came from. Each page then shows the other, to readers who may see both.</p>
			{#if linkProblem}<p class="notice">{linkProblem}</p>{/if}
			{#if data.links.length}
				<ul class="rows">
					{#each data.links as link (link.link)}
						<li class="spread">
							<span><span class="muted">{link.label}</span> <a href="/desk/items/{link.id}">{link.title}</a> <span class="number">{link.accession}</span></span>
							<form method="POST" action="?/unlink" {@attach enhance()}><input type="hidden" name="link" value={link.link} /><button class="link-btn" aria-label="Remove the link to {link.title}">Remove</button></form>
						</li>
					{/each}
				</ul>
			{/if}
			{#if linking}
				<div class="notice">
					<p>Which one did you mean by “{linking.words}”?</p>
					<ul class="plain">
						{#each linking.some as other (other.id)}
							<li>
								<form method="POST" action="?/link#links" {@attach enhance()}>
									<input type="hidden" name="how" value={linking.how} /><input type="hidden" name="other_id" value={other.id} />
									<button class="link-btn other">{other.title}</button> <span class="number">{other.local_id || other.accession}</span>
								</form>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
			<form method="POST" action="?/link#links" {@attach enhance()}>
				<div class="pair">
					<div class="field"><label for="how">This item</label><select id="how" name="how" value={linking?.how ?? 'with'}>{#each LINK_CHOICES as choice (choice.value)}<option value={choice.value}>{choice.label.toLowerCase()}</option>{/each}</select></div>
					<div class="field"><label for="other">The other item</label><input id="other" name="other" type="text" maxlength="200" autocomplete="off" /><span class="hint">Its number, or words from its title.</span></div>
				</div>
				<button class="btn quiet">Add the link</button>
				{#if item.status === 'published' && data.secondReview}<p class="muted hint after">A new link sends this item back for review.</p>{/if}
			</form>
		</div>
	</section>
{/if}

{#if data.steward && item.status !== 'withdrawn'}
	<section class="ledger" id="uses">
		<div class="margin label">Where it was used</div>
		<div class="body">
			{#if at('uses')?.problem}<p class="notice" role="alert">{at('uses')?.problem}</p>{/if}
			{#if data.uses.length}
				<ul class="rows">
					{#each data.uses as use (use.id)}<li>{#if use.url}<a href={use.url} rel="noopener noreferrer">{use.title}</a>{:else}{use.title}{/if}{#if use.by_whom}, {use.by_whom}{/if}{#if use.year}, {use.year}{/if} {#if use.status === 'review'}<span class="label">Waiting for a second steward</span>{/if}</li>{/each}
				</ul>
				<p class="label"><a href="/desk/rights#uses">Approve or remove these</a></p>
			{/if}
			<details>
				<summary>Add a book, a film, a class or a website that used it</summary>
				<form method="POST" action="?/addUse#uses" {@attach enhance()} class="stack">
					<div class="field"><label for="u-title">What it was used in</label><input id="u-title" name="title" type="text" required maxlength="300" /></div>
					<div class="pair">
						<div class="field"><label for="u-by">Who made that</label><input id="u-by" name="by_whom" type="text" maxlength="300" /></div>
						<div class="field"><label for="u-year">Year</label><input id="u-year" name="year" type="text" maxlength="40" /></div>
					</div>
					<div class="field"><label for="u-url">Web address <span class="muted">(optional)</span></label><input id="u-url" name="url" type="url" maxlength="800" /></div>
					<button class="btn quiet">Add it</button>
				</form>
			</details>
		</div>
	</section>
{/if}

<section class="ledger" id="files">
	<div class="margin label">Files</div>
	<div class="body">
		{#if data.files.length === 0}<p class="muted">No files.</p>{/if}
		<ul class="plain">
			{#each data.files as file, index (file.id)}
				<FileCare
					{file}
					itemId={item.id}
					accession={item.accession}
					number={index + 1}
					count={data.files.length}
					first={(before.get(file.id) ?? 0) + 1}
					steward={data.steward}
					published={item.status === 'published' && data.secondReview}
					thumb={index === 0 ? item.thumb_file_id : null}
				/>
			{/each}
		</ul>
	</div>
</section>

{#if data.steward}
	<section class="ledger" id="who">
		<div class="margin label">Who can see this</div>
		<div class="body">
			<form method="POST" action="?/access" {@attach enhance(() => ({ update }) => update({ reset: false }))}>
				<fieldset>
					<legend>Who can find this record?</legend>
					{#each [['public', 'Anyone', 'Listed publicly and found in search.'], ['circle', 'Chosen circles', 'Only people in the circles you pick.'], ['stewards', 'Stewards only', 'Hidden from everyone else.']] as [value, title, hint]}
						<label class="check">
							<input type="radio" name="record_access" {value} bind:group={recordAccess} />
							<span><strong>{title}.</strong> <span class="muted">{hint}</span></span>
						</label>
					{/each}
					{#if recordAccess === 'circle'}
						<div class="circles">
							{#each data.circles as circle (circle.id)}
								<label class="check"><input type="checkbox" name="record_circle" value={circle.id} checked={data.chosen.record.includes(circle.id)} /> {circle.name}</label>
							{:else}
								<p class="muted"><a href="/desk/people">Make a circle</a> first.</p>
							{/each}
						</div>
					{/if}
				</fieldset>
				<fieldset>
					<legend>Who can open the files and read their text?</legend>
					{#each [['public', 'Anyone', 'Open and downloadable.'], ['circle', 'Chosen circles', 'Others see the record and can ask for access.'], ['stewards', 'Stewards only', 'Others see the record and can ask for access.'], ['none', 'Not online', 'A catalog entry only. Use this when you do not have permission to host a copy.']] as [value, title, hint]}
						<label class="check">
							<input type="radio" name="file_access" {value} bind:group={fileAccess} />
							<span><strong>{title}.</strong> <span class="muted">{hint}</span></span>
						</label>
					{/each}
					{#if fileAccess === 'circle'}
						<div class="circles">
							{#each data.circles as circle (circle.id)}
								<label class="check"><input type="checkbox" name="file_circle" value={circle.id} checked={data.chosen.file.includes(circle.id)} /> {circle.name}</label>
							{:else}
								<p class="muted"><a href="/desk/people">Make a circle</a> first.</p>
							{/each}
						</div>
					{/if}
				</fieldset>
				<div class="field seal">
					<label for="sealed_until">Closed until <span class="muted">(optional)</span></label>
					<input id="sealed_until" name="sealed_until" type="date" value={item.sealed_until ? new Date(item.sealed_until).toISOString().slice(0, 10) : ''} />
					<span class="hint">
						{#if data.interview?.narratorSealed}The narrator asked for this to stay closed until {new Date(data.interview.narratorSealed).getUTCFullYear()}, so it cannot open sooner.
						{:else}The record can still be found, but the files stay closed to everyone except stewards until this date.{/if}
					</span>
				</div>
				{#if data.interview?.narratorListen === 'stewards'}<p class="muted small">The narrator asked that only stewards can listen.</p>{/if}
				<p class="notice plainly">{explain}{#if item.sealed_until && item.sealed_until > Date.now()} The files are closed until {formatChosenDay(item.sealed_until)}.{/if}</p>
				<button class="btn quiet">Save who can see this</button>
			</form>
		</div>
	</section>
{/if}

{#if item.status === 'draft'}{@render nextStep()}{/if}

{#if data.steward}
	<section class="ledger">
		<div class="margin label">Voices</div>
		<div class="body">
			{#each data.voices as voice (voice.id)}
				<div class="voice">
					<p>{voice.body}</p>
					<p class="label">{voice.author}{#if voice.relation}, {voice.relation}{/if}{#if voice.status === 'review'}&#32;· waiting for a second steward{/if}</p>
					<div class="row">
						{#if voice.status === 'review' && voice.created_by !== data.me}
							<form method="POST" action="?/approveVoice" {@attach enhance()}><input type="hidden" name="id" value={voice.id} /><button class="link-btn small">Approve</button></form>
						{/if}
						<form method="POST" action="?/removeVoice" {@attach enhance()}><input type="hidden" name="id" value={voice.id} /><button class="link-btn small">Remove</button></form>
					</div>
				</div>
			{/each}
			<details>
				<summary>Add someone’s account of this item</summary>
				<form method="POST" action="?/addVoice" {@attach enhance()} class="stack">
					<div class="field"><label for="v-body">In their words</label><textarea id="v-body" name="body" required></textarea></div>
					<div class="pair">
						<div class="field"><label for="v-author">Their name</label><input id="v-author" name="author" type="text" required /></div>
						<div class="field"><label for="v-relation">Connection</label><input id="v-relation" name="relation" type="text" placeholder="granddaughter" /></div>
					</div>
					<button class="btn quiet">Add this voice</button>
				</form>
			</details>
		</div>
	</section>

	<section class="ledger">
		<div class="margin label">Names here</div>
		<div class="body">
			{#each data.mentions as mention (mention.id)}
				<p>{mention.name}{#if mention.as_written} <span class="muted">written “{mention.as_written}”</span>{/if}{#if mention.page} <span class="label">page {mention.page}</span>{/if}</p>
			{:else}
				<p class="muted">No names linked yet.</p>
			{/each}
			{#if data.features.names}<p><a href="/desk/names">Manage names</a></p>{/if}
		</div>
	</section>
{/if}

<section class="ledger">
	<div class="margin label">History</div>
	<div class="body">
		<ul class="plain log">
			{#each data.events as event (event.seq)}
				<li><span class="label">{formatMoment(event.at)}</span> {event.action.replace('item.', '').replaceAll('_', ' ')} <span class="muted">{event.actor_name}</span></li>
			{/each}
		</ul>
	</div>
</section>

<style>
	.other {
		min-height: 2.5rem;
		text-align: left;
	}
	.after {
		margin-top: 0.75rem;
	}
	.interview .narrator {
		font-family: var(--title);
		font-size: 1.35rem;
		margin: 0 0 0.35rem;
	}
	.pill {
		display: inline-block;
		padding: 0.15rem 0.6rem;
		border-radius: 999px;
		font-size: 0.82rem;
		background: var(--wash);
		color: var(--ink-2);
	}
	.pill[data-status='approved'],
	.pill[data-status='waived'] {
		background: color-mix(in srgb, var(--good) 14%, transparent);
		color: var(--good);
	}
	.pill[data-status='changes'],
	.pill[data-status='withdrawn'] {
		background: color-mix(in srgb, var(--warn) 14%, transparent);
		color: var(--warn);
	}
	.seal {
		max-width: 16rem;
	}
	.seen {
		max-width: 100%;
		max-height: 18rem;
		margin-bottom: 1.25rem;
	}
	.covered {
		margin-bottom: 1.25rem;
	}
	.covered .seen {
		margin-top: 0.75rem;
	}
	.top {
		margin-bottom: 1.25rem;
		align-items: flex-start;
	}
	.step h2,
	h2 {
		font-size: 1.5rem;
		margin-bottom: 0.3rem;
	}
	.fields {
		max-width: 44rem;
	}
	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
		align-items: start;
		gap: 0 0.75rem;
	}
	fieldset {
		border: 0;
		padding: 0;
		margin: 0 0 1.25rem;
	}
	legend {
		font-weight: 500;
		padding: 0;
		margin-bottom: 0.25rem;
	}
	.circles {
		padding-left: 1.8rem;
	}
	.plainly {
		max-width: 44rem;
		margin-bottom: 0.9rem;
	}
	summary {
		cursor: pointer;
		padding-block: 0.3rem;
	}
	details form {
		margin-top: 0.75rem;
		max-width: 36rem;
	}
	.send {
		margin-top: 0.85rem;
	}
	.voice {
		margin-bottom: 1rem;
	}
	.voice p {
		margin-bottom: 0.1rem;
	}
	.small {
		font-size: 0.9rem;
	}
	.log li {
		padding-block: 0.1rem;
		font-size: 0.95rem;
	}
	.notice {
		margin-bottom: 1rem;
	}
</style>
