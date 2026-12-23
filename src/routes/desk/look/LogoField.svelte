<script lang="ts">
	import type { Logo } from '#lib/server/site.ts';

	let { logo, name }: { logo: Logo | null; name: string } = $props();

	let width = $state('');
	let height = $state('');
	let preview = $state('');
	let problem = $state('');

	export function clear() {
		width = height = preview = '';
	}

	/**
	 * Logos are often large, or drawings that a website should not show as they
	 * are. This browser redraws one as a small plain picture before it is sent.
	 */
	async function prepare(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		problem = '';
		clear();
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

<div class="field">
	<label for="logo">Logo <span class="muted">(optional)</span></label>
	{#if preview}<img class="shown" src={preview} alt="The logo you chose" />
	{:else if logo}<img class="shown" src="/logo/{logo.sha256}" alt="The logo now" />{/if}
	<input id="logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onchange={prepare} />
	<input type="hidden" name="logo_width" value={width} />
	<input type="hidden" name="logo_height" value={height} />
	<span class="hint">It takes the place of the rings at the top of every page. A PNG with a clear background works best.</span>
	{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
</div>
<label class="check"><input type="checkbox" name="logo_alone" checked={logo?.alone ?? false} /> <span>The logo already shows our name, so do not write “{name}” beside it.</span></label>
{#if logo}<label class="check"><input type="checkbox" name="remove_logo" /> <span>Take the logo away.</span></label>{/if}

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
		border-radius: var(--r);
	}
	input[type='file'] {
		width: 100%;
		min-width: 0;
		min-height: 2.75rem;
		font: inherit;
	}
</style>
