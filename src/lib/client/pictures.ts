/**
 * Opens a picture in the browser and makes smaller copies of it. A copy is drawn
 * afresh, so it carries the picture and nothing else: no camera details, no
 * names, and no place.
 */

import type { Small } from '../picture/smaller.ts';
import type { Task } from '../picture/worker.ts';

export { WEB_SIZE } from '../shared/pages.ts';
const QUALITY = 0.82;
/** The whole file has to be in memory while it is read. */
const LARGEST_READ_HERE = 320 * 1024 * 1024;
/** Nothing asks for a copy larger than this. The largest is a picture to look around in. */
const LARGEST_DRAWN = 4096;

export interface Picture {
	/** As it is seen, after any rotation the camera noted. */
	width: number;
	height: number;
	/** Draws it with its long side at most this many pixels. */
	draw(longSide: number): HTMLCanvasElement;
	close(): void;
}

function sized(width: number, height: number, longSide: number) {
	const scale = Math.min(1, longSide / Math.max(width, height));
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.round(width * scale));
	canvas.height = Math.max(1, Math.round(height * scale));
	return canvas;
}

/** `bitmap` may already be smaller than the picture, which is `width` by `height`. */
const fromBitmap = (bitmap: ImageBitmap, width = bitmap.width, height = bitmap.height): Picture => ({
	width,
	height,
	draw(longSide) {
		const canvas = sized(width, height, Math.min(longSide, Math.max(bitmap.width, bitmap.height)));
		const context = canvas.getContext('2d')!;
		context.imageSmoothingQuality = 'high';
		context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		return canvas;
	},
	close: () => bitmap.close()
});

/** The two kinds we read ourselves where the browser cannot, known by how they begin. */
async function kindOf(blob: Blob): Promise<Task['kind'] | null> {
	const start = String.fromCharCode(...new Uint8Array(await blob.slice(0, 12).arrayBuffer()));
	if (start.startsWith('II*\0') || start.startsWith('MM\0*')) return 'tiff';
	return /^.{4}ftyp(hei[cxms]|hev[cxms]|mif1|msf1)/s.test(start) ? 'heic' : null;
}

/** A camera's raw file is a TIFF whose first picture can be the size of a stamp. That is not what the photograph looks like. */
const isStamp = (blob: Blob, bytes: number) => blob.size > 1024 * 1024 && blob.size > 10 * bytes;

/** Null when this browser cannot read the picture, and neither can we. */
export async function openPicture(blob: Blob): Promise<Picture | null> {
	const kind = await kindOf(blob);
	const picture = await createImageBitmap(blob).then(fromBitmap, () => (kind && blob.size <= LARGEST_READ_HERE ? readHere(kind, blob).catch(() => null) : null));
	if (picture && kind === 'tiff' && isStamp(blob, picture.width * picture.height * 3)) {
		picture.close();
		return null;
	}
	return picture;
}

/** Reads a TIFF or an iPhone picture in a worker, and gives back a copy no larger than any we make. */
async function readHere(kind: Task['kind'], file: Blob): Promise<Picture | null> {
	const worker = new Worker(new URL('../picture/worker.ts', import.meta.url), { type: 'module' });
	try {
		const small = await new Promise<Small | null>((resolve, reject) => {
			worker.onmessage = ({ data }) => resolve(data);
			worker.onerror = reject;
			worker.postMessage({ kind, file, longSide: LARGEST_DRAWN } satisfies Task);
		});
		return small && fromBitmap(await createImageBitmap(new ImageData(small.pixels, small.across, small.down)), small.width, small.height);
	} finally {
		worker.terminate();
	}
}

const encode = (canvas: HTMLCanvasElement, type: string) =>
	new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, QUALITY));

/** WebP, or JPEG where the browser cannot write WebP, which includes Safari. */
export async function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
	const webp = await encode(canvas, 'image/webp');
	if (webp?.type === 'image/webp') return webp;
	const flat = document.createElement('canvas');
	flat.width = canvas.width;
	flat.height = canvas.height;
	const context = flat.getContext('2d')!;
	context.fillStyle = '#fff';
	context.fillRect(0, 0, flat.width, flat.height);
	context.drawImage(canvas, 0, 0);
	return encode(flat, 'image/jpeg');
}
