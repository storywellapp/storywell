<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { flip } from 'svelte/animate';
	import type { PageProps } from './$types';
	import { enhance } from '#lib/client/forms.ts';
	import { beforeNavigate } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import { OPENINGS, PARTS, readFront, type FrontPart, type Opening } from '#lib/shared/front.ts';
	import { CORNERS, FONTS, LOOKS, lookStyle, PALETTES, readLook, TEXT_FONTS, TITLE_FONTS, wholeLook, type ChosenLook, type Corner, type FontKey, type LookKey, type PaletteKey, type Pictures, type Tone } from '#lib/shared/looks.ts';
	import LogoField from './LogoField.svelte';
	import LookCard from './LookCard.svelte';

	let { data, form }: PageProps = $props();

	// svelte-ignore state_referenced_locally
	let look = $state<ChosenLook>(readLook(data.site.look));
	// svelte-ignore state_referenced_locally
	let front = $state(readFront(data.site.frontPage));
	// svelte-ignore state_referenced_locally
	let instead = $state(data.site.front.startsWith('exhibit:') ? data.site.front : 'wall');
	// svelte-ignore state_referenced_locally
	let homeUrl = $state(data.site.homeUrl);
	const whole = $derived(wholeLook(look));
	const now = $derived(JSON.stringify([look, front, instead, homeUrl]));
	// svelte-ignore state_referenced_locally
	let saved = $state(JSON.stringify([readLook(data.site.look), readFront(data.site.frontPage), instead, homeUrl]));
	let logoChanged = $state(false);
	const changed = $derived(now !== saved || logoChanged);
	let saving = $state(false);
	let logo = $state<LogoField>();

	const TONE: Record<Tone, string> = { auto: 'Follows the visitor’s device', light: 'Always light', dark: 'Always dark' };
	const CORNER: Record<Corner, string> = { square: 'Square', soft: 'Soft', round: 'Round' };
	const PICTURE: Record<Pictures, string> = { rows: 'Rows', columns: 'Columns', squares: 'Squares' };

	/** A choice that is the same as the look's own is left out, so the look can be improved later without holding on to old values. */
	function set<K extends 'tone' | 'title' | 'text' | 'corner' | 'pictures'>(key: K, value: ChosenLook[K]) {
		const next = { ...look };
		if ((value as string) === LOOKS[look.look][key]) delete next[key];
		else next[key] = value;
		look = next;
	}
	function paint(palette: PaletteKey) {
		const { accent: _own, palette: _old, ...rest } = look;
		look = palette === LOOKS[look.look].palette ? rest : { ...rest, palette };
	}
	function own(accent: string) {
		const { palette: _old, ...rest } = look;
		look = { ...rest, accent };
	}

	function move(index: number, by: number) {
		const parts = [...front.parts];
		const [part] = parts.splice(index, 1);
		parts.splice(index + by, 0, part);
		front.parts = parts;
		showing = part.kind;
	}
	function pick(accession: string) {
		front.picks = front.picks.includes(accession) ? front.picks.filter((one) => one !== accession) : [...front.picks, accession].slice(-6);
		showing = '';
	}

	/* ---- The preview: the archive's own home page, dressed in what is chosen here. ---- */
	let frame = $state<HTMLIFrameElement>();
	let room = $state(0);
	let phone = $state(false);
	let showing = $state<FrontPart | ''>('');
	const size = $derived(phone ? { w: 390, h: 780 } : { w: 1280, h: 860 });
	const scale = $derived(room ? Math.min(phone ? 0.86 : 1, room / size.w) : 0);
	const address = () => `/?try=${encodeURIComponent(JSON.stringify(front))}&look=${encodeURIComponent(JSON.stringify(look))}`;

	function dress() {
		const root = frame?.contentDocument?.documentElement;
		if (!root) return;
		root.setAttribute('style', lookStyle(look));
		Object.assign(root.dataset, { look: whole.key, tone: whole.tone, corner: whole.corner, pictures: whole.pictures });
	}
	function loaded() {
		dress();
		const page = frame?.contentDocument;
		if (!page) return;
		if (showing) page.querySelector(`[data-part="${showing}"]`)?.scrollIntoView({ block: 'center' });
		else page.defaultView?.scrollTo(0, 0);
	}
	$effect(() => {
		void look;
		dress();
	});
	const parts = $derived(JSON.stringify(front));
	let ready = $state(false);
	onMount(() => {
		// Written into the page, this would be refused by the archive's own rule against scripts in markup.
		frame?.addEventListener('load', loaded);
		ready = true;
	});
	$effect(() => {
		void parts;
		if (!ready || !frame) return;
		const timer = setTimeout(() => frame && frame.contentWindow?.location.replace(address()), 350);
		return () => clearTimeout(timer);
	});

	beforeNavigate((navigation) => {
		if (changed && !saving && !confirm('You have not saved how the archive looks. Leave without saving?')) navigation.cancel();
	});
</script>

<svelte:head><title>Look · Desk</title></svelte:head>

<div class="head">
	<h1>Look</h1>
	<p class="lede">Choose how the archive looks to visitors. What you change shows at once in the picture of your home page, and visitors see it after you press Save.</p>
</div>

<form
	method="POST"
	action="?/save"
	enctype="multipart/form-data"
	oninput={(event) => {
		if ((event.target as HTMLInputElement).name?.includes('logo')) logoChanged = true;
	}}
	{@attach enhance(() => {
		saving = true;
		return async ({ result, update }) => {
			await update({ reset: false });
			await tick();
			saving = false;
			if (result.type === 'success') {
				saved = now;
				logoChanged = false;
				logo?.clear();
				if (frame) frame.contentWindow?.location.replace(address());
			}
		};
	})}
>
	<input type="hidden" name="look" value={JSON.stringify(look)} />
	<input type="hidden" name="front_page" value={JSON.stringify(front)} />
	<input type="hidden" name="front" value={instead} />

	<div class="choices">
		<section>
			<h2>Start from a look</h2>
			<div class="looks">
				{#each Object.keys(LOOKS) as key (key)}
					<LookCard look={key as LookKey} on={look.look === key} choose={() => (look = { look: key as LookKey })} />
				{/each}
			</div>
		</section>

		<section>
			<h2>Colors</h2>
			<div class="paints" role="group" aria-label="Colors">
				{#each Object.entries(PALETTES) as [key, [name, ...colors]] (key)}
					<button type="button" class="paint" aria-pressed={!look.accent && (look.palette ?? LOOKS[look.look].palette) === key} onclick={() => paint(key as PaletteKey)}>
						<span class="dots" aria-hidden="true">{#each colors as color (color)}<i style:background={color}></i>{/each}</span>
						{name}
					</button>
				{/each}
				<label class={['paint own', { on: look.accent }]}>
					<input type="color" value={look.accent ?? whole.accent} oninput={(event) => own(event.currentTarget.value)} />
					Your own color
				</label>
			</div>
			<p class="hint">If words in a color you pick would be hard to read, a darker or lighter shade of it is used for them.</p>
			<div class="field">
				<label for="tone">Light or dark</label>
				<select id="tone" value={whole.tone} onchange={(event) => set('tone', event.currentTarget.value as Tone)}>
					{#each Object.entries(TONE) as [key, label] (key)}<option value={key}>{label}</option>{/each}
				</select>
			</div>
		</section>

		<section>
			<h2>Typefaces</h2>
			<p class="sub" id="title-type">For titles</p>
			<div class="types" role="group" aria-labelledby="title-type">
				{#each TITLE_FONTS as key (key)}
					<button type="button" aria-pressed={whole.title === key} style:font-family={FONTS[key].stack} style:font-weight={FONTS[key].weight} onclick={() => set('title', key as FontKey)}>{FONTS[key].name}</button>
				{/each}
			</div>
			<p class="sub" id="text-type">For reading</p>
			<div class="types" role="group" aria-labelledby="text-type">
				{#each TEXT_FONTS as key (key)}
					<button type="button" class="plain-type" aria-pressed={whole.text === key} style:font-family={FONTS[key].stack} onclick={() => set('text', key as FontKey)}>{FONTS[key].name}</button>
				{/each}
			</div>
			<p class="hint">Atkinson Hyperlegible was drawn by the Braille Institute for people with low vision.</p>
		</section>

		<section>
			<h2>Shapes</h2>
			<div class="pair">
				<fieldset>
					<legend>Corners</legend>
					<div class="pick">{#each Object.keys(CORNERS) as key (key)}<button type="button" aria-pressed={whole.corner === key} onclick={() => set('corner', key as Corner)}>{CORNER[key as Corner]}</button>{/each}</div>
				</fieldset>
				<fieldset>
					<legend>Pictures are laid out in</legend>
					<div class="pick">{#each Object.entries(PICTURE) as [key, label] (key)}<button type="button" aria-pressed={whole.pictures === key} onclick={() => ((showing = 'newest'), set('pictures', key as Pictures))}>{label}</button>{/each}</div>
				</fieldset>
			</div>
		</section>

		<section>
			<h2>The top of the home page</h2>
			<div class="openings" role="group" aria-label="The top of the home page">
				{#each Object.entries(OPENINGS) as [key, [label, line]] (key)}
					<button type="button" class="opening" aria-pressed={front.opening === key} onclick={() => ((front.opening = key as Opening), (showing = ''))}>
						<svg viewBox="0 0 80 50" aria-hidden="true">
							{#if key === 'slides'}<rect class="fill" width="80" height="50" rx="4" /><path class="words" d="M8 34h34M8 41h22" />
							{:else if key === 'wall'}{#each [2, 19, 36] as y, r (y)}{#each [0, 1, 2, 3] as n (n)}<rect class="fill" x={n * 22 - (r % 2) * 9} {y} width="19" height="13" rx="2" />{/each}{/each}<path class="words" d="M20 26h40" />
							{:else if key === 'split'}<rect class="fill" x="42" width="38" height="50" rx="4" /><path class="words dark" d="M4 20h30M4 28h20" />
							{:else}<path class="words dark big" d="M6 18h60M6 31h42" />{/if}
						</svg>
						<strong>{label}</strong>
						<span>{line}</span>
					</button>
				{/each}
			</div>
			{#if front.opening !== 'words' && data.pictures.length}
				<details>
					<summary>Choose the pictures yourself{front.picks.length ? ` (${front.picks.length} chosen)` : ''}</summary>
					<p class="hint">Up to six, shown in the order you press them. With none chosen, the newest large pictures are used.</p>
					<ul class="plain picks">
						{#each data.pictures as picture (picture.accession)}
							{const place = $derived(front.picks.indexOf(picture.accession))}
							<li>
								<button type="button" aria-pressed={place >= 0} onclick={() => pick(picture.accession)} aria-label={picture.title} title={picture.title}>
									<img src="/file/{picture.id}/thumb" alt="" loading="lazy" />
									{#if place >= 0}<b>{place + 1}</b>{/if}
								</button>
							</li>
						{/each}
					</ul>
				</details>
			{/if}
		</section>

		<section>
			<h2>What follows on the home page</h2>
			<p class="hint">Turn a part on or off, and move it up or down. A part with nothing in it yet stays hidden until there is something to show.</p>
			<ol class="plain parts">
				{#each front.parts as part, index (part.kind)}
					<li animate:flip={{ duration: 260 }} class={{ off: !part.on }}>
						<label class="switch">
							<input type="checkbox" role="switch" bind:checked={part.on} onchange={() => (showing = part.on ? part.kind : '')} />
							<span class="track" aria-hidden="true"></span>
							<span><strong>{PARTS[part.kind][0]}</strong><span class="line">{PARTS[part.kind][1]}</span></span>
						</label>
						<span class="moves">
							<button type="button" class="round" disabled={index === 0} onclick={() => move(index, -1)} aria-label="Move {PARTS[part.kind][0]} up"><Icon name="up" size={18} /></button>
							<button type="button" class="round" disabled={index === front.parts.length - 1} onclick={() => move(index, 1)} aria-label="Move {PARTS[part.kind][0]} down"><Icon name="down" size={18} /></button>
						</span>
						{#if part.kind === 'words' && part.on}
							<div class="own-words">
								<div class="field"><label for="own-title">Heading</label><input id="own-title" type="text" maxlength="120" bind:value={front.words.title} placeholder="Visit us" /></div>
								<div class="field"><label for="own-body">Words</label><textarea id="own-body" rows="4" maxlength="900" bind:value={front.words.body} placeholder="We are open on Saturdays from ten to four, at the old church hall."></textarea></div>
								<div class="pair">
									<div class="field"><label for="own-button">Words on the button <span class="muted">(optional)</span></label><input id="own-button" type="text" maxlength="60" bind:value={front.words.button} placeholder="Plan a visit" /></div>
									<div class="field"><label for="own-link">Where it goes</label><input id="own-link" type="text" inputmode="url" maxlength="300" bind:value={front.words.link} placeholder="www.example.org/visit" /></div>
								</div>
							</div>
						{/if}
					</li>
				{/each}
			</ol>
			{#if data.exhibits.length}
				<div class="field">
					<label for="instead">Or open with one exhibit instead</label>
					<select id="instead" bind:value={instead}>
						<option value="wall">No, use the home page above</option>
						{#each data.exhibits as exhibit (exhibit.id)}<option value="exhibit:{exhibit.id}">{exhibit.title} ({exhibit.collection_title})</option>{/each}
					</select>
					<span class="hint">Visitors who open your address go straight to that exhibit. If it is taken down, they see the home page again.</span>
				</div>
			{/if}
		</section>

		<section>
			<h2>Logo and your main website</h2>
			<LogoField bind:this={logo} logo={data.site.logo} name={data.site.name} />
			<div class="field web">
				<label for="home_url">Your main website <span class="muted">(optional)</span></label>
				<input id="home_url" name="home_url" type="text" inputmode="url" bind:value={homeUrl} placeholder="www.example.org" />
				<span class="hint">A link to it appears at the top of every page, so visitors can find their way back.</span>
			</div>
		</section>
	</div>

	<div class="side">
		<div class="preview">
			<div class="over">
				<p class="label">Your home page</p>
				<div class="pick" role="group" aria-label="Size of the preview">
					<button type="button" aria-pressed={!phone} onclick={() => (phone = false)}>Computer</button>
					<button type="button" aria-pressed={phone} onclick={() => (phone = true)}>Phone</button>
				</div>
			</div>
			<div class={['room', { phone }]} bind:clientWidth={room} style:height="{size.h * scale}px">
				<!-- The page inside is this archive's own, seen as the owner sees it. -->
				<iframe bind:this={frame} title="Your home page with these choices" style:width="{size.w}px" style:height="{size.h}px" style:transform="scale({scale})" tabindex="-1"></iframe>
			</div>
		</div>
	</div>

	<div class={['save', { changed }]}>
		<p aria-live="polite">{#if form?.problem}{form.problem}{:else if changed}Not saved yet. Visitors still see the old look.{:else}Visitors see it as it is here.{/if}</p>
		{#if changed}
			<button type="button" class="btn quiet" onclick={() => ([look, front, instead, homeUrl] = JSON.parse(saved))}>Undo</button>
		{/if}
		<button class="btn" disabled={saving || !changed}>{saving ? 'Saving' : 'Save'}</button>
	</div>
</form>

<style>
	.head {
		margin-bottom: 1.5rem;
	}
	form {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
		gap: 0 clamp(1.5rem, 3vw, 3rem);
	}
	section {
		padding-block: 1.75rem;
		border-top: 1px solid var(--rule);
	}
	section:first-child {
		padding-top: 0;
		border-top: 0;
	}
	h2 {
		margin-bottom: 0.9rem;
		font: 600 1.25rem/1.3 var(--sans);
		letter-spacing: -0.01em;
	}
	.sub,
	legend {
		margin: 0 0 0.5rem;
		padding: 0;
		font-weight: 500;
	}
	.sub:not(:first-of-type) {
		margin-top: 1.1rem;
	}
	.hint {
		margin: 0.7rem 0 0;
	}
	.looks {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 13.5rem), 1fr));
		gap: 0.5rem;
		margin-inline: -0.4rem;
	}
	.paints {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.paint {
		display: inline-flex;
		align-items: center;
		gap: 0.6rem;
		min-height: 2.9rem;
		padding: 0.35rem 1rem 0.35rem 0.6rem;
		font: 500 0.98rem/1.2 var(--sans);
		color: inherit;
		background: var(--raised);
		border: 1px solid var(--rule-2);
		border-radius: 99px;
		cursor: pointer;
	}
	.paint:hover {
		border-color: var(--ink);
	}
	.paint[aria-pressed='true'],
	.paint.on {
		border-color: var(--ink);
		box-shadow: inset 0 0 0 1px var(--ink);
	}
	.dots {
		display: inline-flex;
	}
	.dots i {
		width: 1.5rem;
		height: 1.5rem;
		margin-right: -0.5rem;
		border: 2px solid var(--raised);
		border-radius: 50%;
	}
	.dots i:last-child {
		margin-right: 0;
	}
	.own input {
		width: 2rem;
		height: 2rem;
		min-height: 0;
		padding: 0;
		background: none;
		border: 0;
		cursor: pointer;
	}
	.own:focus-within {
		outline: 3px solid var(--accent-text);
		outline-offset: 2px;
	}
	.paints ~ .field {
		max-width: 22rem;
		margin-top: 1.1rem;
	}
	.types {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.types button {
		min-height: 3.2rem;
		padding: 0.4rem 1.1rem;
		font-size: 1.25rem;
		line-height: 1.2;
		color: inherit;
		background: var(--raised);
		border: 1px solid var(--rule-2);
		border-radius: var(--r);
		cursor: pointer;
	}
	.types .plain-type {
		font-size: 1.05rem;
	}
	.types button:hover {
		border-color: var(--ink);
	}
	.types button[aria-pressed='true'] {
		border-color: var(--ink);
		box-shadow: inset 0 0 0 1px var(--ink);
	}
	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
		gap: 0 1.25rem;
	}
	fieldset {
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}
	.openings {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 12.5rem), 1fr));
		gap: 0.6rem;
	}
	.opening {
		display: grid;
		align-content: start;
		gap: 0.15rem;
		padding: 0.8rem 0.9rem 1rem;
		font: inherit;
		color: inherit;
		text-align: left;
		background: var(--raised);
		border: 1px solid var(--rule-2);
		border-radius: var(--r-2);
		cursor: pointer;
	}
	.opening:hover {
		border-color: var(--ink);
	}
	.opening[aria-pressed='true'] {
		border-color: var(--ink);
		box-shadow: inset 0 0 0 1px var(--ink);
	}
	.opening svg {
		width: 6.5rem;
		margin-bottom: 0.4rem;
		overflow: hidden;
	}
	.opening strong {
		font-weight: 600;
	}
	.opening span,
	.line {
		display: block;
		font-size: 0.92rem;
		line-height: 1.4;
		color: var(--ink-2);
	}
	.fill {
		fill: var(--c2);
	}
	.words {
		fill: none;
		stroke: var(--ground);
		stroke-width: 4;
		stroke-linecap: round;
	}
	.words.dark {
		stroke: var(--ink);
	}
	.words.big {
		stroke-width: 7;
	}
	details {
		margin-top: 1rem;
	}
	summary {
		min-height: 2.75rem;
		padding-block: 0.6rem;
		font-weight: 600;
		cursor: pointer;
	}
	.picks {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(5.5rem, 1fr));
		gap: 0.4rem;
		max-height: 22rem;
		margin-top: 0.8rem;
		overflow-y: auto;
	}
	.picks button {
		position: relative;
		display: block;
		width: 100%;
		aspect-ratio: 1;
		padding: 0;
		overflow: hidden;
		background: var(--wash);
		border: 0;
		border-radius: var(--r);
		cursor: pointer;
	}
	.picks img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.picks button[aria-pressed='true'] {
		box-shadow: 0 0 0 3px var(--ground), 0 0 0 6px var(--accent-text);
		margin: 0;
	}
	.picks li {
		padding: 6px;
	}
	.picks b {
		position: absolute;
		top: 0.35rem;
		left: 0.35rem;
		display: grid;
		place-items: center;
		width: 1.7rem;
		height: 1.7rem;
		color: var(--ground);
		background: var(--ink);
		border-radius: 50%;
	}
	.parts {
		margin-block: 1rem 1.5rem;
	}
	.parts li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		gap: 0.5rem 1rem;
		padding: 0.8rem 0;
		background: var(--ground);
		border-bottom: 1px solid var(--rule);
	}
	.parts li.off strong,
	.parts li.off .line {
		color: var(--ink-3);
	}
	.parts strong {
		font-weight: 600;
	}
	.switch {
		position: relative;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		gap: 0.9rem;
		cursor: pointer;
	}
	/* The real switch lies on top of the drawn one, so that a finger or a screen reader lands on it. */
	.switch input {
		position: absolute;
		z-index: 1;
		left: 0;
		width: 3rem;
		height: 2.75rem;
		min-height: 0;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
	.track {
		position: relative;
		width: 3rem;
		height: 1.75rem;
		background: var(--rule-2);
		border-radius: 99px;
		transition: background-color 0.2s;
	}
	.track::after {
		content: '';
		position: absolute;
		top: 0.2rem;
		left: 0.2rem;
		width: 1.35rem;
		height: 1.35rem;
		background: #fff;
		border-radius: 50%;
		transition: transform 0.25s var(--spring);
	}
	input:checked + .track {
		background: var(--accent-text);
	}
	input:checked + .track::after {
		transform: translateX(1.25rem);
	}
	input:focus-visible + .track {
		outline: 3px solid var(--accent-text);
		outline-offset: 3px;
	}
	.moves {
		display: flex;
		gap: 0.3rem;
	}
	.moves button:disabled {
		opacity: 0.35;
		cursor: default;
	}
	.own-words {
		grid-column: 1 / -1;
		padding: 1rem 0 0.5rem;
	}
	.web {
		margin-top: 1.2rem;
	}
	.side {
		min-width: 0;
	}
	.preview {
		position: sticky;
		top: calc(var(--head) + 1rem);
	}
	.over {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 0.6rem;
	}
	.over p {
		margin: 0;
	}
	.room {
		overflow: hidden;
		border-radius: var(--r-2);
		box-shadow: 0 0 0 1px var(--rule-2), var(--lift-2);
	}
	.room.phone {
		display: flex;
		justify-content: center;
		box-shadow: none;
	}
	iframe {
		flex: none;
		border: 0;
		transform-origin: 0 0;
		background: var(--wash);
	}
	.phone iframe {
		transform-origin: 50% 0;
		border-radius: 2.2rem;
		box-shadow: inset 0 0 0 1px var(--rule-2);
	}
	.save {
		position: sticky;
		bottom: 0;
		z-index: 5;
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 0.75rem;
		margin-top: 1rem;
		padding: 0.8rem 0;
		background: var(--ground);
		border-top: 1px solid var(--rule);
	}
	.save p {
		margin: 0 auto 0 0;
		color: var(--ink-2);
	}
	.changed p {
		font-weight: 600;
		color: var(--ink);
	}
	@media (max-width: 64rem) {
		form {
			grid-template-columns: minmax(0, 1fr);
		}
		.side {
			order: -1;
			margin-bottom: 1.5rem;
		}
		.preview {
			position: static;
		}
	}
</style>
