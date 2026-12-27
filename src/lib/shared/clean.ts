/**
 * Takes the hidden details out of a picture, a film or a sound: where it was made,
 * when, and with whose phone. What can be seen and heard stays exactly as it was.
 *
 * Pictures are written again without those parts. In films, which can be too large
 * to hold in memory, the parts are overwritten with zeros where they stand, so
 * nothing else in the file moves.
 */

const ascii = (bytes: Uint8Array, at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length));
const read = async (blob: Blob, from: number, to: number) => new Uint8Array(await blob.slice(from, to).arrayBuffer());
const join = (parts: BlobPart[], type: string) => new Blob(parts, { type });
/** TypeScript keeps views on shared memory apart. These never are. */
const part = (bytes: Uint8Array) => bytes as Uint8Array<ArrayBuffer>;

/** What came out, or null when this kind of file cannot be cleaned here. */
export async function cleanFile(file: Blob): Promise<Blob | null> {
	const head = await read(file, 0, 16);
	if (head[0] === 0xff && head[1] === 0xd8) return cleanJpeg(file);
	if (head[0] === 0x89 && ascii(head, 1, 3) === 'PNG') return cleanPng(file);
	if (ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 4) === 'WEBP') return cleanWebp(file);
	if (ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 4) === 'WAVE') return cleanWav(file);
	if (/^(ftyp|moov|mdat|free|skip|wide)$/.test(ascii(head, 4, 4))) return cleanBoxes(file);
	if (ascii(head, 0, 3) === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)) return cleanMp3(file);
	// What a browser records holds a sound or a film, and the name of the browser.
	if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return file;
	return null;
}

// ---------------------------------------------------------------------------
// Pictures

/** How the camera was held, from the details that are about to go. 1 is upright. */
function turnOf(exif: Uint8Array): number {
	const view = new DataView(exif.buffer, exif.byteOffset, exif.byteLength);
	if (exif.length < 14) return 1;
	const little = ascii(exif, 6, 2) === 'II';
	const at = 6 + view.getUint32(10, little);
	if (at + 2 > exif.length) return 1;
	const count = view.getUint16(at, little);
	for (let n = 0; n < count && at + 2 + n * 12 + 12 <= exif.length; n++) {
		const entry = at + 2 + n * 12;
		if (view.getUint16(entry, little) === 0x0112) {
			const turn = view.getUint16(entry + 8, little);
			return turn >= 1 && turn <= 8 ? turn : 1;
		}
	}
	return 1;
}
/** The details again, with nothing in them but which way is up. */
// prettier-ignore
const onlyTurn = (turn: number) => new Uint8Array([
	0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8,
	0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0
]);

async function cleanJpeg(file: Blob): Promise<Blob | null> {
	const bytes = await read(file, 0, file.size);
	const kept: Uint8Array[] = [];
	let turn = 1;
	let at = 2;
	while (at + 1 < bytes.length) {
		if (bytes[at] !== 0xff) return null;
		const marker = bytes[at + 1];
		if (marker === 0xff) {
			at++;
			continue;
		}
		// The end of the picture. Phones hang more behind it: a second picture, or a few seconds of film with sound.
		if (marker === 0xd9) {
			const start = turn === 1 ? [new Uint8Array([0xff, 0xd8])] : [new Uint8Array([0xff, 0xd8]), onlyTurn(turn)];
			return join([...start, ...kept, new Uint8Array([0xff, 0xd9])].map(part), 'image/jpeg');
		}
		if (at + 4 > bytes.length) return null;
		const end = at + 2 + (bytes[at + 2] << 8) + bytes[at + 3];
		if (end > bytes.length || end < at + 4) return null;
		if (marker === 0xe1 && ascii(bytes, at + 4, 4) === 'Exif') turn = turnOf(bytes.subarray(at + 4, end));
		// Color profiles, and how the colors are stored, belong to the picture. Every other note, and every comment, goes.
		const profile = marker === 0xe2 && ascii(bytes, at + 4, 11) === 'ICC_PROFILE';
		const note = (marker >= 0xe1 && marker <= 0xef && marker !== 0xee && !profile) || marker === 0xfe;
		if (!note) kept.push(bytes.subarray(at, end));
		at = end;
		if (marker === 0xda) {
			// The picture itself runs until the next marker that is not part of it.
			const from = at;
			while (at + 1 < bytes.length && !(bytes[at] === 0xff && bytes[at + 1] !== 0 && !(bytes[at + 1] >= 0xd0 && bytes[at + 1] <= 0xd7) && bytes[at + 1] !== 0xff)) at++;
			// A file that was cut off has no end, and still shows what arrived.
			if (at + 1 >= bytes.length) {
				kept.push(bytes.subarray(from));
				return join([new Uint8Array([0xff, 0xd8]), ...(turn === 1 ? [] : [onlyTurn(turn)]), ...kept].map(part), 'image/jpeg');
			}
			kept.push(bytes.subarray(from, at));
		}
	}
	return null;
}

/** Everything a PNG needs to look right. All other parts are notes of some kind. */
const PNG_PARTS = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'cICP', 'sBIT', 'bKGD', 'pHYs', 'acTL', 'fcTL', 'fdAT']);
async function cleanPng(file: Blob): Promise<Blob | null> {
	const bytes = await read(file, 0, file.size);
	const view = new DataView(bytes.buffer);
	const kept = [bytes.subarray(0, 8)];
	for (let at = 8; at + 12 <= bytes.length; ) {
		const end = at + 12 + view.getUint32(at);
		if (end > bytes.length) return null;
		const name = ascii(bytes, at + 4, 4);
		if (PNG_PARTS.has(name)) kept.push(bytes.subarray(at, end));
		if (name === 'IEND') return join(kept.map(part), 'image/png');
		at = end;
	}
	return null;
}

async function cleanWebp(file: Blob): Promise<Blob | null> {
	const bytes = await read(file, 0, file.size);
	const view = new DataView(bytes.buffer);
	const kept: Uint8Array[] = [];
	for (let at = 12; at + 8 <= bytes.length; ) {
		const size = view.getUint32(at + 4, true);
		const end = at + 8 + size + (size % 2);
		if (at + 8 + size > bytes.length) return null;
		const name = ascii(bytes, at, 4);
		if (/^(VP8 |VP8L|VP8X|ALPH|ANIM|ANMF|ICCP)$/.test(name)) {
			const chunk = bytes.slice(at, Math.min(end, bytes.length));
			// The first part lists what else is in the file.
			if (name === 'VP8X') chunk[8] &= ~0x0c;
			kept.push(chunk);
		}
		at = end;
	}
	if (!kept.length) return null;
	const head = new Uint8Array(12);
	head.set(bytes.subarray(0, 12));
	new DataView(head.buffer).setUint32(4, 4 + kept.reduce((sum, chunk) => sum + chunk.length, 0), true);
	return join([head, ...kept].map(part), 'image/webp');
}

// ---------------------------------------------------------------------------
// Sound

async function cleanMp3(file: Blob): Promise<Blob> {
	let from = 0;
	let to = file.size;
	for (;;) {
		const head = await read(file, from, from + 10);
		if (head.length < 10 || ascii(head, 0, 3) !== 'ID3') break;
		from += 10 + ((head[6] & 127) << 21) + ((head[7] & 127) << 14) + ((head[8] & 127) << 7) + (head[9] & 127) + (head[5] & 0x10 ? 10 : 0);
	}
	if (to - from > 128 && ascii(await read(file, to - 128, to - 125), 0, 3) === 'TAG') to -= 128;
	if (to - from > 32) {
		const foot = await read(file, to - 32, to);
		if (ascii(foot, 0, 8) === 'APETAGEX') {
			const view = new DataView(foot.buffer);
			to -= view.getUint32(12, true) + (view.getUint32(20, true) & 0x80000000 ? 32 : 0);
		}
	}
	return from < to ? file.slice(from, to, 'audio/mpeg') : file;
}

/** Changes to a file, by where they go. The rest of it is never read. */
class Patches {
	#list: { at: number; bytes: Uint8Array }[] = [];
	put(at: number, bytes: Uint8Array) {
		if (bytes.length) this.#list.push({ at, bytes });
	}
	zero(at: number, length: number) {
		// In pieces, so that wiping a long part does not need as much memory.
		for (let done = 0; done < length; done += 1 << 20) this.put(at + done, new Uint8Array(Math.min(1 << 20, length - done)));
	}
	apply(file: Blob): Blob {
		const parts: BlobPart[] = [];
		let at = 0;
		for (const patch of this.#list.sort((a, b) => a.at - b.at)) {
			// Two changes to one place: the first one stands, and the rest of the second follows it.
			const skip = Math.max(0, at - patch.at);
			if (skip >= patch.bytes.length) continue;
			if (patch.at > at) parts.push(file.slice(at, patch.at));
			parts.push(part(patch.bytes.subarray(skip)));
			at = patch.at + patch.bytes.length;
		}
		parts.push(file.slice(at));
		return join(parts, file.type);
	}
}

async function cleanWav(file: Blob): Promise<Blob> {
	const patches = new Patches();
	for (let at = 12; at + 8 <= file.size; ) {
		const head = await read(file, at, at + 8);
		const size = new DataView(head.buffer).getUint32(4, true);
		if (!/^(fmt |data|fact|cue |smpl|ds64|JUNK)$/.test(ascii(head, 0, 4))) {
			patches.put(at, new TextEncoder().encode('JUNK'));
			patches.zero(at + 8, Math.min(size, file.size - at - 8));
		}
		at += 8 + size + (size % 2);
	}
	return patches.apply(file);
}

// ---------------------------------------------------------------------------
// Films, sound and pictures made of boxes: MP4, MOV, M4A, 3GP, HEIC, AVIF

interface Box {
	name: string;
	/** Where it starts in the file, where its content starts, and where it ends. */
	at: number;
	inside: number;
	end: number;
}
const FREE = new TextEncoder().encode('free');
const LARGEST_INDEX = 200 * 1024 * 1024;

async function topBoxes(file: Blob): Promise<Box[] | null> {
	const boxes: Box[] = [];
	for (let at = 0; at + 8 <= file.size && boxes.length < 10000; ) {
		const head = await read(file, at, at + 16);
		const view = new DataView(head.buffer);
		let size = view.getUint32(0);
		let inside = at + 8;
		if (size === 1 && head.length === 16) {
			size = view.getUint32(8) * 2 ** 32 + view.getUint32(12);
			inside = at + 16;
		} else if (size === 0) size = file.size - at;
		if (size < inside - at) return null;
		boxes.push({ name: ascii(head, 4, 4), at, inside, end: Math.min(at + size, file.size) });
		at += size;
	}
	return boxes;
}

/** Boxes inside a box that is in memory. `base` is where the memory starts in the file. */
function within(bytes: Uint8Array, base: number, from: number, to: number): Box[] {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const boxes: Box[] = [];
	for (let at = from; at + 8 <= to; ) {
		let size = view.getUint32(at - base);
		let inside = at + 8;
		if (size === 1 && at + 16 <= to) {
			size = view.getUint32(at - base + 8) * 2 ** 32 + view.getUint32(at - base + 12);
			inside = at + 16;
		} else if (size === 0) size = to - at;
		if (size < inside - at || at + size > to) break;
		boxes.push({ name: ascii(bytes, at - base + 4, 4), at, inside, end: at + size });
		at += size;
	}
	return boxes;
}

function wipe(patches: Patches, box: Box) {
	patches.put(box.at + 4, FREE);
	patches.zero(box.inside, box.end - box.inside);
}

async function cleanBoxes(file: Blob): Promise<Blob | null> {
	const tops = await topBoxes(file);
	if (!tops) return null;
	const patches = new Patches();
	for (const box of tops) {
		if (/^(uuid|udta)$/.test(box.name)) wipe(patches, box);
		if (box.name === 'moov' || box.name === 'meta') {
			if (box.end - box.at > LARGEST_INDEX) return null;
			const bytes = await read(file, box.at, box.end);
			if (box.name === 'moov') cleanMovie(bytes, box, patches);
			else if (!cleanPictureNotes(bytes, box, patches)) return null;
		}
	}
	return patches.apply(file);
}

function cleanMovie(bytes: Uint8Array, moov: Box, patches: Patches) {
	const view = new DataView(bytes.buffer);
	const inside = (box: Box) => within(bytes, moov.at, box.inside, box.end);
	/** When it was made and last changed stand first in each of these. */
	const forgetTime = (box: Box) => patches.zero(box.inside + 4, bytes[box.inside - moov.at] === 1 ? 16 : 8);
	for (const box of inside(moov)) {
		if (/^(udta|meta|uuid)$/.test(box.name)) wipe(patches, box);
		if (box.name === 'mvhd') forgetTime(box);
		if (box.name !== 'trak') continue;
		const parts = inside(box);
		const media = parts.find((part) => part.name === 'mdia');
		const mediaParts = media ? inside(media) : [];
		const handler = mediaParts.find((part) => part.name === 'hdlr');
		const kind = handler ? ascii(bytes, handler.inside - moov.at + 8, 4) : '';
		// A camera can write its position many times a second into a track of its own. Its samples go, and then the track.
		if (!/^(vide|soun|text|sbtl|subt|clcp|tmcd|auxv|pict)$/.test(kind)) {
			const table = mediaParts.filter((part) => part.name === 'minf').flatMap(inside).filter((part) => part.name === 'stbl').flatMap(inside);
			for (const [at, length] of samplesOf(view, moov.at, table)) patches.zero(at, length);
			wipe(patches, box);
			continue;
		}
		for (const part of parts) {
			if (/^(udta|meta|uuid)$/.test(part.name)) wipe(patches, part);
			if (part.name === 'tkhd') forgetTime(part);
		}
		for (const part of mediaParts) if (part.name === 'mdhd') forgetTime(part);
	}
}

/** Where the samples of one track stand in the file. */
function samplesOf(view: DataView, base: number, table: Box[]): [number, number][] {
	const find = (name: string) => table.find((box) => box.name === name);
	const offsets = find('stco') ?? find('co64');
	const sizes = find('stsz');
	const groups = find('stsc');
	if (!offsets || !sizes || !groups) return [];
	const at = (box: Box, by: number) => view.getUint32(box.inside - base + by);
	const wide = offsets.name === 'co64';
	const chunks = Math.min(at(offsets, 4), (offsets.end - offsets.inside - 8) / (wide ? 8 : 4));
	const same = at(sizes, 4);
	const samples = at(sizes, 8);
	const runs = at(groups, 4);
	const out: [number, number][] = [];
	let sample = 0;
	let run = 0;
	for (let chunk = 0; chunk < chunks && sample < samples; chunk++) {
		while (run + 1 < runs && at(groups, 8 + (run + 1) * 12) <= chunk + 1) run++;
		const many = at(groups, 8 + run * 12 + 4);
		let length = 0;
		for (let n = 0; n < many && sample < samples; n++, sample++) length += same || at(sizes, 12 + sample * 4);
		out.push([wide ? at(offsets, 8 + chunk * 8) * 2 ** 32 + at(offsets, 12 + chunk * 8) : at(offsets, 8 + chunk * 4), length]);
	}
	return out;
}

/** Camera details, as such a picture keeps them, that say only which way is up. */
// prettier-ignore
const NO_DETAILS = new Uint8Array([0, 0, 0, 6, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0]);

/** A HEIC or AVIF picture keeps its notes as things beside the picture, listed by number. */
function cleanPictureNotes(bytes: Uint8Array, meta: Box, patches: Patches): boolean {
	const view = new DataView(bytes.buffer);
	const base = meta.at;
	const boxes = within(bytes, base, meta.inside + 4, meta.end);
	const list = boxes.find((box) => box.name === 'iinf');
	const places = boxes.find((box) => box.name === 'iloc');
	const held = boxes.find((box) => box.name === 'idat');
	if (!list || !places) return true;
	/** By number. True for camera details, which other programs expect to be able to read. */
	const notes = new Map<number, boolean>();
	const listVersion = bytes[list.inside - base];
	for (const entry of within(bytes, base, list.inside + (listVersion === 0 ? 6 : 8), list.end)) {
		if (entry.name !== 'infe') continue;
		const at = entry.inside - base;
		const version = bytes[at];
		if (version < 2) continue;
		const id = version === 2 ? view.getUint16(at + 4) : view.getUint32(at + 4);
		const type = ascii(bytes, at + (version === 2 ? 8 : 10), 4);
		if (/^(Exif|mime|uri )$/.test(type)) notes.set(id, type === 'Exif');
	}
	if (!notes.size) return true;
	let at = places.inside - base;
	const version = bytes[at];
	const [offsetSize, lengthSize] = [bytes[at + 4] >> 4, bytes[at + 4] & 15];
	const [baseSize, indexSize] = [bytes[at + 5] >> 4, version > 0 ? bytes[at + 5] & 15 : 0];
	at += 6;
	const number = (size: number) => {
		let value = 0;
		for (let n = 0; n < size; n++) value = value * 256 + bytes[at++];
		return value;
	};
	const count = number(version < 2 ? 2 : 4);
	for (let n = 0; n < count; n++) {
		if (at >= places.end - base) return false;
		const id = number(version < 2 ? 2 : 4);
		const how = version > 0 ? number(2) & 15 : 0;
		number(2);
		const from = number(baseSize);
		for (let extents = number(2); extents > 0; extents--) {
			number(indexSize);
			const offset = from + number(offsetSize);
			const length = number(lengthSize);
			if (!notes.has(id)) continue;
			const start = how === 0 ? offset : how === 1 && held ? held.inside + offset : -1;
			if (start < 0 || !length) return false;
			if (notes.get(id) && length >= NO_DETAILS.length) {
				patches.put(start, NO_DETAILS);
				patches.zero(start + NO_DETAILS.length, length - NO_DETAILS.length);
			} else patches.zero(start, length);
		}
	}
	return true;
}

/** A name that gives nothing away. Phones put the day and the minute into theirs. */
export const plainName = (kind: 'photo' | 'film' | 'sound', n: number, mime: string): string => {
	const ending: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/avif': 'avif', 'video/quicktime': 'mov', 'video/webm': 'webm', 'audio/webm': 'webm', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a' };
	return `${kind}-${n}.${ending[mime] ?? (kind === 'photo' ? 'jpg' : kind === 'film' ? 'mp4' : 'm4a')}`;
};
