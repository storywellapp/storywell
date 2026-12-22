/**
 * Looks inside a picture file for the place where it was taken. Phones write
 * map coordinates into photographs, and a photograph of a home or a grave then
 * gives away where it is to anyone who downloads it.
 *
 * It reads only the parts it needs, so the server can use it on a file of any
 * size, and it runs in the browser at upload too. It answers yes, no, or could
 * not tell. It never returns the coordinates, so they cannot end up in a page,
 * a log or the history.
 */

export const LOCATION = { none: 0, found: 1, unsure: 2 } as const;
export type Location = (typeof LOCATION)[keyof typeof LOCATION];

const SHOWN_BY_BROWSERS = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
/** The kinds of picture every browser can show. TIFF and HEIC are not among them. */
export const browsersShow = (mime: string) => SHOWN_BY_BROWSERS.has(mime);

/** Returns `length` bytes from `offset`, or fewer at the end of the file. */
export type ReadBytes = (offset: number, length: number) => Promise<Uint8Array>;

const WINDOW = 256 * 1024;
const MOST_TEXT = 1024 * 1024;

/** Keeps the last stretch read, so walking a file does not ask for it byte by byte. */
function buffered(read: ReadBytes, size: number, step: number): ReadBytes {
	let start = 0;
	let held: Uint8Array = new Uint8Array(0);
	return async (offset, length) => {
		const end = Math.min(size, offset + length);
		if (offset >= end) return new Uint8Array(0);
		if (offset < start || end > start + held.length) {
			held = await read(offset, Math.min(size - offset, Math.max(step, length)));
			start = offset;
		}
		return held.subarray(offset - start, end - start);
	};
}

const ascii = (bytes: Uint8Array, from = 0, length = bytes.length) => {
	let text = '';
	for (let i = from; i < Math.min(bytes.length, from + length); i++) text += String.fromCharCode(bytes[i]);
	return text;
};

function indexOf(bytes: Uint8Array, text: string, from = 0): number {
	const first = text.charCodeAt(0);
	for (let i = bytes.indexOf(first, from); i !== -1; i = bytes.indexOf(first, i + 1)) {
		let j = 1;
		while (j < text.length && bytes[i + j] === text.charCodeAt(j)) j++;
		if (j === text.length) return i;
	}
	return -1;
}

/** Editing software writes the coordinates a second time, as text. */
const textLocation = (bytes: Uint8Array): Location =>
	indexOf(bytes, 'GPSLatitude') !== -1 ? LOCATION.found : LOCATION.none;

/** The EXIF block of any format is a small TIFF file, starting at `base`. */
async function tiffLocation(read: ReadBytes, base: number): Promise<Location> {
	const head = await read(base, 8);
	if (head.length < 8) return LOCATION.unsure;
	const little = head[0] === 0x49;
	const u16 = (bytes: Uint8Array, at: number) => (little ? bytes[at] | (bytes[at + 1] << 8) : (bytes[at] << 8) | bytes[at + 1]);
	const u32 = (bytes: Uint8Array, at: number) => (little ? u16(bytes, at) + u16(bytes, at + 2) * 65536 : u16(bytes, at) * 65536 + u16(bytes, at + 2));
	if (u16(head, 2) !== 42) return LOCATION.unsure;

	const entries = async (offset: number) => {
		const count = u16(await read(base + offset, 2), 0);
		if (!count || count > 4096) return null;
		const bytes = (await read(base + offset + 2, count * 12 + 4)).slice();
		if (bytes.length < count * 12) return null;
		const found = Array.from({ length: count }, (_, i) => ({
			tag: u16(bytes, i * 12),
			type: u16(bytes, i * 12 + 2),
			count: u32(bytes, i * 12 + 4),
			value: u32(bytes, i * 12 + 8)
		}));
		return { found, next: bytes.length >= count * 12 + 4 ? u32(bytes, count * 12) : 0 };
	};

	/** Cameras with no signal write empty coordinates. Those give nothing away. */
	const filled = async (offset: number, count: number) =>
		(await read(base + offset, Math.min(count, 3) * 8)).some((byte, i) => i % 8 < 4 && byte !== 0);

	let offset = u32(head, 4);
	for (let turn = 0; offset && turn < 32; turn++) {
		const directory = await entries(offset);
		if (!directory) return LOCATION.unsure;
		for (const entry of directory.found) {
			if (entry.tag === 0x8825) {
				const place = await entries(entry.value);
				if (!place) return LOCATION.unsure;
				for (const part of place.found) {
					if ((part.tag === 2 || part.tag === 4) && (await filled(part.value, part.count))) return LOCATION.found;
				}
			}
			if (entry.tag === 700 && entry.count > 4) {
				if (textLocation(await read(base + entry.value, Math.min(entry.count, MOST_TEXT)))) return LOCATION.found;
			}
		}
		offset = directory.next;
	}
	return LOCATION.none;
}

async function jpegLocation(read: ReadBytes, size: number): Promise<Location> {
	let offset = 2;
	let answer: Location = LOCATION.none;
	while (offset < size) {
		const head = await read(offset, 4);
		if (head.length < 4) break;
		if (head[0] !== 0xff) return answer || LOCATION.unsure;
		if (head[1] === 0xff) {
			offset++;
			continue;
		}
		// The picture itself starts here, and nothing about it comes after.
		if (head[1] === 0xda || head[1] === 0xd9) break;
		const length = (head[2] << 8) | head[3];
		if (head[1] === 0xe1) {
			const start = (await read(offset + 4, length - 2)).slice();
			const found = ascii(start, 0, 6) === 'Exif\0\0' ? await tiffLocation(read, offset + 10) : textLocation(start);
			if (found === LOCATION.found) return found;
			answer = answer || found;
		}
		offset += 2 + length;
	}
	return answer;
}

async function pngLocation(read: ReadBytes, size: number): Promise<Location> {
	let offset = 8;
	let answer: Location = LOCATION.none;
	while (offset + 8 <= size) {
		const head = await read(offset, 8);
		const length = ((head[0] << 24) | (head[1] << 16) | (head[2] << 8) | head[3]) >>> 0;
		const kind = ascii(head, 4, 4);
		let found: Location = LOCATION.none;
		if (kind === 'eXIf') found = await tiffLocation(read, offset + 8);
		else if (kind === 'iTXt' || kind === 'tEXt' || kind === 'zTXt') {
			const text = (await read(offset + 8, Math.min(length, MOST_TEXT))).slice();
			const name = ascii(text, 0, 40);
			found = textLocation(text);
			const packed = kind === 'zTXt' || (kind === 'iTXt' && text[text.indexOf(0) + 1] === 1);
			if (!found && (/^Raw profile type (exif|app1)/i.test(name) || (packed && /xmp|exif/i.test(name)))) found = LOCATION.unsure;
		}
		if (found === LOCATION.found) return found;
		answer = answer || found;
		if (kind === 'IEND') break;
		offset += 12 + length;
	}
	return answer;
}

async function webpLocation(read: ReadBytes, size: number): Promise<Location> {
	let offset = 12;
	while (offset + 8 <= size) {
		const head = await read(offset, 8);
		const kind = ascii(head, 0, 4);
		const length = (head[4] | (head[5] << 8) | (head[6] << 16) | (head[7] << 24)) >>> 0;
		if (kind === 'EXIF') {
			const named = ascii(await read(offset + 8, 6)) === 'Exif\0\0';
			const found = await tiffLocation(read, offset + 8 + (named ? 6 : 0));
			if (found) return found;
		}
		if (kind === 'XMP ' && textLocation(await read(offset + 8, Math.min(length, MOST_TEXT)))) return LOCATION.found;
		offset += 8 + length + (length % 2);
	}
	return LOCATION.none;
}

/** HEIC, the format iPhones use, and AVIF. */
async function heifLocation(read: ReadBytes, size: number): Promise<Location> {
	const start = (await read(0, Math.min(size, 4 * MOST_TEXT))).slice();
	if (textLocation(start)) return LOCATION.found;
	let blocks = 0;
	for (let at = indexOf(start, 'Exif\0\0'); at !== -1; at = indexOf(start, 'Exif\0\0', at + 6)) {
		const mark = ascii(start, at + 6, 4);
		if (mark !== 'II*\0' && mark !== 'MM\0*') continue;
		blocks++;
		const found = await tiffLocation(read, at + 6);
		if (found) return found;
	}
	return !blocks && indexOf(start, 'Exif') !== -1 ? LOCATION.unsure : LOCATION.none;
}

/** Goes by what the file holds, never by its name or the type it claims. */
export async function findLocation(source: ReadBytes, size: number): Promise<Location> {
	try {
		const head = await source(0, 16);
		const start = ascii(head);
		if (head[0] === 0xff && head[1] === 0xd8) return await jpegLocation(buffered(source, size, WINDOW), size);
		if (start.startsWith('\x89PNG')) return await pngLocation(buffered(source, size, WINDOW * 16), size);
		if (start.startsWith('RIFF') && start.slice(8, 12) === 'WEBP') return await webpLocation(buffered(source, size, WINDOW), size);
		if (start.startsWith('II*\0') || start.startsWith('MM\0*')) return await tiffLocation(buffered(source, size, 4096), 0);
		if (start.startsWith('II+\0') || start.startsWith('MM\0+')) return LOCATION.unsure;
		if (start.slice(4, 8) === 'ftyp' && /^(hei|hev|mif|msf|avi[fs])/.test(start.slice(8, 12))) {
			return await heifLocation(buffered(source, size, WINDOW), size);
		}
		return LOCATION.none;
	} catch {
		return LOCATION.unsure;
	}
}

export const readerFor = (blob: Blob): ReadBytes => async (offset, length) =>
	new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer());
