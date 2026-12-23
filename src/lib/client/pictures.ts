/**
 * Opens a picture in the browser and makes smaller copies of it. A copy is drawn
 * afresh, so it carries the picture and nothing else: no camera details, no
 * names, and no place.
 */

export const WEB_SIZE = 2000;
const QUALITY = 0.82;
/** Reading a TIFF needs about twice its size in memory. */
const LARGEST_TIFF = 320 * 1024 * 1024;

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

const isTiff = async (blob: Blob) => {
	const [a, b, c, d] = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
	return (a === 0x49 && b === 0x49 && c === 42 && d === 0) || (a === 0x4d && b === 0x4d && c === 0 && d === 42);
};

/** A camera's raw file is a TIFF whose first picture can be the size of a stamp. That is not what the photograph looks like. */
const isStamp = (blob: Blob, bytes: number) => blob.size > 1024 * 1024 && blob.size > 10 * bytes;

/** Null when this browser cannot read the picture. */
export async function openPicture(blob: Blob): Promise<Picture | null> {
	try {
		const bitmap = await createImageBitmap(blob);
		if ((await isTiff(blob)) && isStamp(blob, bitmap.width * bitmap.height * 3)) {
			bitmap.close();
			return null;
		}
		return {
			width: bitmap.width,
			height: bitmap.height,
			draw(longSide) {
				const canvas = sized(bitmap.width, bitmap.height, longSide);
				const context = canvas.getContext('2d')!;
				context.imageSmoothingQuality = 'high';
				context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
				return canvas;
			},
			close: () => bitmap.close()
		};
	} catch {
		return (await isTiff(blob)) && blob.size <= LARGEST_TIFF ? openTiff(blob).catch(() => null) : null;
	}
}

/**
 * Most browsers cannot show TIFF, the format most scanners save. The `tiff`
 * package reads the usual kinds of scan: grey, colour or black and white,
 * uncompressed or packed with LZW or Deflate. Others give null here.
 */
async function openTiff(blob: Blob): Promise<Picture | null> {
	const { decode } = await import('tiff');
	const [image] = decode(await blob.arrayBuffer(), { pages: [0] });
	const { width, height, data, samplesPerPixel: samples, bitsPerSample: bits } = image;
	if (isStamp(blob, data.byteLength)) return null;
	const planar = image.fields.get(284) === 2;
	if (![1, 8, 16].includes(bits) || planar || (image.tiled && samples > 1)) return null;
	const palette = image.type === 3 ? image.palette : undefined;
	if (image.type === 3 && !palette) return null;
	const grey = image.type !== 2 && !palette;
	if (!grey && !palette && samples < 3) return null;
	const top = bits === 16 ? 257 : bits === 1 ? 1 / 255 : 1;

	return {
		width,
		height,
		draw(longSide) {
			const canvas = sized(width, height, longSide);
			const context = canvas.getContext('2d')!;
			const out = context.createImageData(canvas.width, canvas.height);
			// Each new pixel is the average of the ones it stands for.
			for (let y = 0; y < canvas.height; y++) {
				const y0 = Math.floor((y * height) / canvas.height);
				const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / canvas.height));
				for (let x = 0; x < canvas.width; x++) {
					const x0 = Math.floor((x * width) / canvas.width);
					const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / canvas.width));
					let r = 0;
					let g = 0;
					let b = 0;
					for (let sy = y0; sy < y1; sy++) {
						for (let at = (sy * width + x0) * samples, end = (sy * width + x1) * samples; at < end; at += samples) {
							if (palette) {
								const colour = palette[data[at]] ?? [0, 0, 0];
								r += colour[0] / 257;
								g += colour[1] / 257;
								b += colour[2] / 257;
							} else {
								r += data[at];
								if (!grey) {
									g += data[at + 1];
									b += data[at + 2];
								}
							}
						}
					}
					const count = (y1 - y0) * (x1 - x0) * (palette ? 1 : top);
					const to = (y * canvas.width + x) * 4;
					out.data[to] = r / count;
					out.data[to + 1] = grey ? r / count : g / count;
					out.data[to + 2] = grey ? r / count : b / count;
					out.data[to + 3] = 255;
				}
			}
			context.putImageData(out, 0, 0);
			return canvas;
		},
		close() {}
	};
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
