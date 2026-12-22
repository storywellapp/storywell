<script lang="ts">
	import { enhance } from '$app/forms';
	import type { Logo } from '#lib/server/site.ts';

	/** The logo, the link back to the organization's own website, and what the home page opens with. */
	let {
		site,
		exhibits
	}: {
		site: { name: string; logo: Logo | null; homeUrl: string; front: string };
		exhibits: { id: string; title: string; collection_title: string }[];
	} = $props();

	let width = $state('');
	let height = $state('');
	let preview = $state('');
	let problem = $state('');

	/**
	 * Logos are often large, or drawings that a website should not show as they
	 * are. This browser redraws one as a small plain picture before it is sent.
	 */
	async function prepare(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		problem = '';
		width = height = preview = '';
		if (!file) return;
		const source = URL.createObjectURL(file);
		try {
			const image = new Image();
			image.src = source;
			await image.decode();
			const drawing = file.type === 'image/svg+xml';
			const natural = { w: image.naturalWidth || 400, h: image.naturalHeight || 160 };
			const fit = Math.min(800 / natural.w, 240 / natural.h);
			const scale = drawing ? fit : Math.min(1, fit);
			const canvas = document.createElement('canvas');
			canvas.width = Math.max(1, Math.round(natural.w * scale));
			canvas.height = Math.max(1, Math.round(natural.h * scale));
			canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
			const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
			if (!blob) throw new Error();
			const files = new DataTransfer();
			files.items.add(new File([blob], 'logo.png', { type: 'image/png' }));
			input.files = files.files;
			width = String(canvas.width);
			height = String(canvas.height);
			preview = canvas.toDataURL('image/png');
		} catch {
			input.value = '';
			problem = 'This browser could not open that picture. Try a PNG or a JPEG.';
		} finally {
			URL.revokeObjectURL(source);
		}
	}
</script>

<form
	method="POST"
	action="?/look"
	enctype="multipart/form-data"
	use:enhance={() =>
		async ({ update }) => {
			await update({ reset: false });
			width = height = preview = '';
		}}
>
	<div class="field">
		<label for="logo">Logo <span class="muted">(optional)</span></label>
		{#if preview}<img class="shown" src={preview} alt="The logo you chose" />
		{:else if site.logo}<img class="shown" src="/logo/{site.logo.sha256}" alt="The logo now" />{/if}
		<input id="logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onchange={prepare} />
		<input type="hidden" name="logo_width" value={width} />
		<input type="hidden" name="logo_height" value={height} />
		<span class="hint">It takes the place of the rings at the top of every page. A PNG with a clear background works best.</span>
		{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
	</div>
	<label class="check"><input type="checkbox" name="logo_alone" checked={site.logo?.alone ?? false} /> <span>The logo already shows our name, so do not write “{site.name}” beside it.</span></label>
	{#if site.logo}<label class="check"><input type="checkbox" name="remove_logo" /> <span>Take the logo away.</span></label>{/if}

	<div class="field web">
		<label for="home_url">Your main website <span class="muted">(optional)</span></label>
		<input id="home_url" name="home_url" type="text" inputmode="url" value={site.homeUrl} placeholder="www.example.org" />
		<span class="hint">A link to it appears at the top of every page, so visitors can find their way back.</span>
	</div>

	<div class="field">
		<label for="front">The home page opens with</label>
		<select id="front" name="front" value={site.front}>
			<option value="wall">The newest items, on a wall</option>
			<option value="collections">A list of collections</option>
			{#if exhibits.length}
				<optgroup label="An exhibit">
					{#each exhibits as exhibit (exhibit.id)}
						<option value="exhibit:{exhibit.id}">{exhibit.title} ({exhibit.collection_title})</option>
					{/each}
				</optgroup>
			{/if}
		</select>
		<span class="hint">{exhibits.length ? 'If that exhibit is later taken down, the home page goes back to the newest items.' : 'Once an exhibit is published for everyone, you can choose it here.'}</span>
	</div>
	<p><button class="btn quiet">Save how it looks</button></p>
</form>

<style>
	.shown {
		width: auto;
		max-width: 16rem;
		height: 3.5rem;
		padding: 0.4rem;
		object-fit: contain;
		object-position: left center;
		background: #fbfbf9;
		border: 1px solid var(--rule);
	}
	input[type='file'] {
		min-height: 2.75rem;
		width: 100%;
		min-width: 0;
		font: inherit;
	}
	.web {
		margin-top: 1.15rem;
	}
</style>
