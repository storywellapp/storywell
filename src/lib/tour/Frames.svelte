<script lang="ts" module>
	import type { StopPicture, TourStop } from '#lib/server/tours.ts';

	/** What fills the window at a stop: today first and then the old view of it, or the pictures one after another. */
	export function framesOf(stop: Pick<TourStop, 'pair' | 'pictures'>): StopPicture[] {
		const pair = stop.pair && !stop.pair.now.note && !stop.pair.then.note ? [stop.pair.now, stop.pair.then] : [];
		const others = stop.pictures.filter((picture) => !picture.note);
		const scenic = others.filter((picture) => picture.scenic);
		return [...pair, ...(pair.length || scenic.length ? scenic : others)].slice(0, 5);
	}
</script>

<script lang="ts">
	/** Pictures that fill their holder and turn into one another. */
	import { pictureUrl } from './files.ts';

	let {
		pictures,
		pair = null,
		on = true,
		frame = 0,
		src = (url) => url
	}: {
		pictures: StopPicture[];
		/** When there is one, the first two pictures are its two halves. */
		pair?: TourStop['pair'];
		on?: boolean;
		frame?: number;
		src?: (url: string) => string;
	} = $props();
</script>

<div class={['still', { on }]}>
	{#each pictures as picture, f (picture.accession + f)}
		{const both = $derived(f < 2 ? pair : null)}
		<div class={['frame', { on: f === frame, fit: both }]} style:--shape={both ? (both.then.image.width ?? 4) / (both.then.image.height ?? 3) : undefined}>
			<img src={src(pictureUrl(picture.image.id))} alt="" style:transform={both && f === 0 ? `translate(${picture.shift_x * 100}%, ${picture.shift_y * 100}%) scale(${picture.zoom})` : undefined} />
		</div>
	{/each}
</div>

<style>
	.still {
		position: absolute;
		inset: 0;
		overflow: hidden;
		opacity: 0;
		transition: opacity 1.1s var(--ease);
	}
	.still.on {
		opacity: 1;
	}
	.frame {
		position: absolute;
		inset: 0;
		opacity: 0;
		transition: opacity 1.8s ease;
	}
	.frame.on {
		opacity: 1;
	}
	/* Then and now are laid in the same place, so that one turns into the other. */
	.frame.fit {
		inset: auto;
		top: 50%;
		left: 50%;
		width: max(100vw, 100svh * var(--shape));
		aspect-ratio: var(--shape);
		translate: -50% -50%;
		overflow: hidden;
	}
	img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		object-position: 50% 30%;
	}
	@media (prefers-reduced-motion: no-preference) {
		.on > .frame.on {
			animation: near 16s ease-out both;
		}
	}
	@keyframes near {
		from {
			scale: 1.05;
		}
		to {
			scale: 1.12;
		}
	}
</style>
