import { cleanFile, plainName } from '#lib/shared/clean.ts';
import { canvasBlob, openPicture } from './pictures.ts';
import { mimeOf } from './intake.ts';

export interface WithoutDetails {
	file: File;
	/** False when this kind of file cannot be cleaned here, and is as it was. */
	clean: boolean;
}

let count = 0;

/**
 * The same picture, film or sound without the place, the time and the phone it
 * came from, under a plain name. A picture of a kind that cannot be cleaned is
 * drawn again as a JPEG.
 */
export async function withoutDetails(file: File): Promise<WithoutDetails> {
	const mime = mimeOf(file);
	const kind = mime.startsWith('image/') ? 'photo' : mime.startsWith('video/') ? 'film' : mime.startsWith('audio/') ? 'sound' : null;
	if (!kind) return { file, clean: false };
	const named = (blob: Blob, type: string) => new File([blob], plainName(kind, ++count, type), { type, lastModified: 0 });
	const clean = await cleanFile(file).catch(() => null);
	if (clean) return { file: named(clean, mime), clean: true };
	if (kind !== 'photo') return { file, clean: false };
	const picture = await openPicture(file);
	if (!picture) return { file, clean: false };
	const canvas = picture.draw(Math.max(picture.width, picture.height));
	const drawn = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
	picture.close();
	return drawn ? { file: named(drawn, 'image/jpeg'), clean: true } : { file, clean: false };
}

export interface Cover {
	/** Parts of the picture, from 0 to 1. */
	x: number;
	y: number;
	w: number;
	h: number;
}

/** Large enough to read a banner in, and not as large as the original. */
const COVERED_SIZE = 2000;

/** Draws the picture again with solid black over the covers. What was under them is not in the new file. */
export async function drawCovered(source: Blob, covers: Cover[]): Promise<{ blob: Blob; width: number; height: number } | null> {
	const picture = await openPicture(source);
	if (!picture) return null;
	const canvas = picture.draw(COVERED_SIZE);
	picture.close();
	const paint = canvas.getContext('2d');
	if (!paint) return null;
	paint.fillStyle = '#000';
	for (const { x, y, w, h } of covers) paint.fillRect(Math.floor(x * canvas.width), Math.floor(y * canvas.height), Math.ceil(w * canvas.width), Math.ceil(h * canvas.height));
	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
	return blob && { blob, width: canvas.width, height: canvas.height };
}

/** A small one for lists, from the covered picture. */
export async function smallOf(blob: Blob): Promise<Blob | null> {
	const picture = await openPicture(blob);
	if (!picture) return null;
	const canvas = picture.draw(Math.max(640, Math.round((640 * picture.height) / picture.width)));
	picture.close();
	return canvasBlob(canvas);
}
