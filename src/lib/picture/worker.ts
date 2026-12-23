/**
 * Reads the pictures this browser cannot, away from the page, so that the page
 * goes on working meanwhile. One worker reads one picture and is then closed,
 * which gives all of its memory back.
 */
import programUrl from 'libheif-js/libheif-wasm/libheif.wasm?url';
import { readTiff, type OpenJpeg } from './tiff.ts';

export interface Task {
	kind: 'tiff' | 'heic';
	file: Blob;
	longSide: number;
}

const openJpeg: OpenJpeg = async (bytes) => {
	const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
	const { width, height } = bitmap;
	const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
	context.drawImage(bitmap, 0, 0);
	bitmap.close();
	return context.getImageData(0, 0, width, height);
};

async function read({ kind, file, longSide }: Task) {
	const bytes = new Uint8Array(await file.arrayBuffer());
	if (kind === 'tiff') return readTiff(bytes, longSide, openJpeg);
	// Fetched only now, so nobody waits for it who does not need it.
	const [{ readHeic }, program] = await Promise.all([import('./heic.ts'), fetch(programUrl).then((response) => response.arrayBuffer())]);
	return readHeic(bytes, longSide, program);
}

self.onmessage = async ({ data }: MessageEvent<Task>) => {
	try {
		const small = await read(data);
		self.postMessage(small, { transfer: [small.pixels.buffer] });
	} catch {
		self.postMessage(null);
	}
};
