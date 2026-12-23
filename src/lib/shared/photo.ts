/**
 * Looks inside a file for the place where it was made. Phones write map
 * coordinates into photographs and videos, and a picture of a home or a grave
 * then gives away where it is to anyone who downloads it. The same photograph
 * may also sit inside a PDF or a Word file.
 *
 * People write places into photographs as well. Newspapers and photo programs
 * have a box for the city and one for the street, and a photographer's own
 * address can sit beside them. A country or a state alone gives nobody away.
 *
 * It answers yes, no, or could not tell. "No" is only for kinds of file named
 * here: one that nobody has taught it to read is "could not tell". It runs on
 * the server for a file of any size, and in the browser at upload, so its work
 * has a limit, and past that the answer is "could not tell" too. It never
 * returns the coordinates, so they cannot end up in a page, a log or the history.
 */

/** `typed` is a town, a street or an address that somebody wrote into the file. */
export const LOCATION = { none: 0, found: 1, unsure: 2, typed: 3 } as const;
export type Location = (typeof LOCATION)[keyof typeof LOCATION];

const SHOWN_BY_BROWSERS = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
/** The kinds of picture every browser can show. TIFF and HEIC are not among them. */
export const browsersShow = (mime: string) => SHOWN_BY_BROWSERS.has(mime);

const NEVER_PLAYED = new Set(['audio/x-ms-wma', 'audio/amr', 'video/x-msvideo', 'video/avi', 'video/msvideo', 'video/x-ms-wmv', 'video/x-ms-asf', 'video/mpeg']);
/** False for the older kinds of recording and film that no browser plays, where a player would stay silent. */
export const browsersPlay = (mime: string) => !NEVER_PLAYED.has(mime);

/** Returns `length` bytes from `offset`, or fewer at the end of the file. */
export type ReadBytes = (offset: number, length: number) => Promise<Uint8Array>;

const WINDOW = 256 * 1024;
const MOST_TEXT = 1024 * 1024;
const SPAN = 4 * MOST_TEXT;

/** A file can be made so that reading it never ends. Everything that reads one goes through here, and stops here. */
const MOST_STEPS = 100_000;
const MOST_FETCHES = 500;
const MOST_BYTES = 512 * MOST_TEXT;

/** Keeps the last stretch read, so walking a file does not ask for it byte by byte. */
function buffered(read: ReadBytes, size: number, step: number): ReadBytes {
	let start = 0;
	let held: Uint8Array = new Uint8Array(0);
	let steps = 0;
	let fetches = 0;
	let given = 0;
	return async (offset, length) => {
		const end = Math.min(size, offset + length);
		given += Math.max(0, end - offset);
		if (++steps > MOST_STEPS || given > MOST_BYTES) throw new Error('This file takes too long to read.');
		if (offset >= end) return new Uint8Array(0);
		if (offset < start || end > start + held.length) {
			if (++fetches > MOST_FETCHES) throw new Error('This file takes too long to read.');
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

const LATITUDE = /gps_?latitude|latitude\s*[=>]/i;
/** The last of these is a place as recorders write it: +12.3456-045.6789 */
const PLACE = new RegExp(`${LATITUDE.source}|iso.?6709|location_gps>\\s*[^<\\s]|[+-]\\d{2,6}\\.\\d{2,}[+-]\\d{3,7}\\.\\d{2,}`, 'i');

/**
 * The boxes for a city, a street, the name of a place and the photographer's own
 * address, with something in them: https://www.iptc.org/std/photometadata/specification/
 */
const TYPED = /[<\s](?:photoshop:City|\w+:(?:Location|City|Sublocation|LocationName|CiAdrExtadr|CiAdrCity|CiAdrPcode))(?:\s*=\s*(?:"\s*[^"\s]|'\s*[^'\s])|(?:\s[^>/]*)?>\s*(?:<(?!\/)[^>]*[^>/]>\s*)*[^<\s])/;

/** The same boxes in the older way of labelling pictures, where each part has a number: city, street, and the name of a place. */
function iptcLocation(bytes: Uint8Array): Location {
	for (let at = 0; at + 5 <= bytes.length && bytes[at] === 0x1c; ) {
		const length = (bytes[at + 3] << 8) | bytes[at + 4];
		if (length > 32767) return LOCATION.unsure;
		if (bytes[at + 1] === 2 && [27, 90, 92].includes(bytes[at + 2]) && bytes.subarray(at + 5, at + 5 + length).some((byte) => byte > 32)) return LOCATION.typed;
		at += 5 + length;
	}
	return LOCATION.none;
}

/** The blocks Photoshop keeps about a picture. One holds those numbered parts, and others what a camera or a program wrote. */
async function photoshopLocation(bytes: Uint8Array, depth = 0): Promise<Location> {
	let answer: Location = LOCATION.none;
	for (let at = 0; at + 12 <= bytes.length && ascii(bytes, at, 4) === '8BIM'; ) {
		const id = (bytes[at + 4] << 8) | bytes[at + 5];
		const named = bytes[at + 6] + 1;
		const start = at + 6 + named + (named % 2);
		const length = u32(bytes, start);
		const data = bytes.slice(start + 4, start + 4 + length);
		const found = id === 0x0404 ? iptcLocation(data) : id === 0x0424 ? textLocation(data) : id === 0x0422 && depth === 0 ? await tiffLocation(inMemory(data), 0) : LOCATION.none;
		if (found === LOCATION.found) return found;
		answer = answer || found;
		at = start + 4 + length + (length % 2);
	}
	return answer;
}

/**
 * Photoshop's own files: a header, a list of colors, then those blocks. A layer
 * can hold a whole photograph with all it carries, so no place here is never a no.
 */
async function psdLocation(read: ReadBytes): Promise<Location> {
	const colors = u32((await read(26, 4)).slice(), 0);
	const length = u32((await read(30 + colors, 4)).slice(), 0);
	if (length > SPAN) return LOCATION.unsure;
	return (await photoshopLocation((await read(34 + colors, length)).slice())) || LOCATION.unsure;
}

/** Some text puts an empty byte after every letter. */
const words = (bytes: Uint8Array) => new TextDecoder().decode(bytes).replaceAll('\0', '');

/**
 * Editing software writes the coordinates a second time, as text, and drones
 * only write them that way. A picture that moves has a video behind it, which
 * may hold a place of its own.
 */
function textLocation(bytes: Uint8Array): Location {
	const text = words(bytes);
	return PLACE.test(text) ? LOCATION.found : TYPED.test(text) ? LOCATION.typed : /MotionPhoto|MicroVideo/.test(text) ? LOCATION.unsure : LOCATION.none;
}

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

	let answer: Location = LOCATION.none;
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
				const found = textLocation(await read(base + entry.value, Math.min(entry.count, MOST_TEXT)));
				if (found === LOCATION.found) return found;
				answer = answer || found;
			}
			if ((entry.tag === 33723 || entry.tag === 34377) && entry.count > 4) {
				// Some programs count these in fours and not in single bytes.
				const length = Math.min(entry.count * (entry.type === 4 ? 4 : 1), MOST_TEXT);
				const data = (await read(base + entry.value, length)).slice();
				const found = entry.tag === 33723 ? iptcLocation(data) : await photoshopLocation(data, 1);
				if (found === LOCATION.found) return found;
				answer = answer || found;
			}
		}
		offset = directory.next;
	}
	return answer;
}

async function jpegLocation(read: ReadBytes, size: number, from = 0): Promise<Location> {
	let offset = from + 2;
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
		if (length < 2) return answer || LOCATION.unsure;
		if (head[1] === 0xe1) {
			const start = (await read(offset + 4, length - 2)).slice();
			const found = ascii(start, 0, 6) === 'Exif\0\0' ? await tiffLocation(read, offset + 10) : textLocation(start);
			if (found === LOCATION.found) return found;
			answer = answer || found;
		}
		if (head[1] === 0xed) {
			const start = (await read(offset + 4, length - 2)).slice();
			if (ascii(start, 0, 14) === 'Photoshop 3.0\0') answer = answer || (await photoshopLocation(start.subarray(14), 1));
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
			if (!found && (/^Raw profile type (exif|app1|iptc|8bim|xmp)/i.test(name) || (packed && /xmp|exif/i.test(name)))) found = LOCATION.unsure;
		}
		if (found === LOCATION.found) return found;
		answer = answer || found;
		if (kind === 'IEND') break;
		offset += 12 + length;
	}
	return answer;
}

async function webpLocation(read: ReadBytes, size: number): Promise<Location> {
	let answer: Location = LOCATION.none;
	let offset = 12;
	while (offset + 8 <= size) {
		const head = await read(offset, 8);
		const kind = ascii(head, 0, 4);
		const length = (head[4] | (head[5] << 8) | (head[6] << 16) | (head[7] << 24)) >>> 0;
		if (kind === 'EXIF') {
			const named = ascii(await read(offset + 8, 6)) === 'Exif\0\0';
			const found = await tiffLocation(read, offset + 8 + (named ? 6 : 0));
			if (found === LOCATION.found) return found;
			answer = answer || found;
		}
		if (kind === 'XMP ') {
			const found = textLocation(await read(offset + 8, Math.min(length, MOST_TEXT)));
			if (found === LOCATION.found) return found;
			answer = answer || found;
		}
		offset += 8 + length + (length % 2);
	}
	return answer;
}

/** HEIC, the format iPhones use, and AVIF. */
async function heifLocation(read: ReadBytes, size: number): Promise<Location> {
	const start = (await read(0, Math.min(size, SPAN))).slice();
	const written = textLocation(start);
	if (written && written !== LOCATION.typed) return written;
	let blocks = 0;
	for (let at = indexOf(start, 'Exif\0\0'); at !== -1; at = indexOf(start, 'Exif\0\0', at + 6)) {
		const mark = ascii(start, at + 6, 4);
		if (mark !== 'II*\0' && mark !== 'MM\0*') continue;
		blocks++;
		const found = await tiffLocation(read, at + 6);
		if (found) return found;
	}
	if (written) return written;
	return !blocks && indexOf(start, 'Exif') !== -1 ? LOCATION.unsure : LOCATION.none;
}

const u32 = (bytes: Uint8Array, at: number) => ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;

const HOLDS_MORE = new Set(['moov', 'udta', 'trak', 'mdia', 'minf', 'stbl', 'meta', 'ilst']);
/** The sound and picture themselves, lists of where each piece of them is, and cover art. */
const NO_WORDS = new Set(['mdat', 'stts', 'stsz', 'stz2', 'stco', 'co64', 'ctts', 'stss', 'stsc', 'sdtp', 'sbgp', 'sgpd', 'covr']);
const PLACE_BOXES = new Set(['\xa9xyz', 'loci', 'gps ', 'GPS ', 'gps0']);
/** Tracks in which action cameras and drones note things second by second, often the place. */
const NOTES_TRACK = /gpmd|camm|djmd|rtmd/;

/** MP4, MOV, M4A and 3GP: boxes inside boxes, each starting with its length and its name. */
async function movieLocation(read: ReadBytes, from: number, to: number): Promise<Location> {
	const whole = from === 0;
	let answer: Location = whole ? LOCATION.unsure : LOCATION.none;
	for (let at = from; at + 8 <= to; ) {
		const head = await read(at, 16);
		const kind = ascii(head, 4, 4);
		let length = u32(head, 0);
		let start = at + 8;
		if (length === 1) {
			length = u32(head, 8) * 2 ** 32 + u32(head, 12);
			start = at + 16;
		} else if (length === 0) {
			if (!whole) break;
			length = to - at;
		}
		if (length < start - at) return LOCATION.unsure;
		const end = Math.min(to, at + length);
		// Live recordings go on in small pieces from here, and what is said about them came first.
		if (whole && kind === 'moof') break;

		let found: Location = LOCATION.none;
		if (PLACE_BOXES.has(kind)) return LOCATION.found;
		if (kind === 'cmov') found = LOCATION.unsure;
		else if (HOLDS_MORE.has(kind)) {
			const bare = kind !== 'meta' || ascii(await read(start + 4, 4)) === 'hdlr';
			found = await movieLocation(read, bare ? start : start + 4, end);
			if (kind === 'moov' && whole && answer === LOCATION.unsure) answer = LOCATION.none;
		} else if (!NO_WORDS.has(kind)) {
			const text = await read(start, Math.min(end - start, MOST_TEXT));
			found = textLocation(text) || (kind === 'stsd' && NOTES_TRACK.test(ascii(text, 0, 4096)) ? LOCATION.unsure : LOCATION.none);
		}
		if (found === LOCATION.found) return found;
		answer = answer || found;
		at += length;
	}
	return answer;
}

const inMemory = (bytes: Uint8Array): ReadBytes => async (offset, length) => bytes.subarray(offset, offset + length);

/** Unpacks the start of something packed the way ZIP and PDF files pack things, or null. */
async function unpack(packed: Uint8Array, bare: boolean): Promise<Uint8Array | null> {
	const { Inflate, Unzlib } = await import('fflate');
	const parts: Uint8Array[] = [];
	let size = 0;
	const keep = (part: Uint8Array) => {
		parts.push(part);
		size += part.length;
	};
	const stream = bare ? new Inflate(keep) : new Unzlib(keep);
	try {
		for (let at = 0; at < packed.length && size < MOST_TEXT; at += 16384) stream.push(packed.slice(at, at + 16384));
	} catch {
		// It is damaged, or it is not packed this way at all.
	}
	if (!size) return null;
	const out = new Uint8Array(size);
	let at = 0;
	for (const part of parts) {
		out.set(part, at);
		at += part.length;
	}
	return out;
}

/** One stream of a PDF: a picture that is packed again, notes about a picture, or a file attached to it. Says where it stopped reading. */
async function streamLocation(read: ReadBytes, at: number, about: string, depth: number): Promise<[Location, number]> {
	const picture = /\/DCT(Decode)?\b/.test(about);
	const notes = /\/Type\s*\/Metadata\b/.test(about);
	if (!picture && !notes && !/\/EmbeddedFile\b/.test(about)) return [LOCATION.none, at];
	const packed = /\/Fl(ateDecode)?\b/.test(about);
	if (picture) {
		const first = await read(at, 2);
		// A picture that sits in the file as it is gets looked at on the way past.
		if (first[0] === 0xff && first[1] === 0xd8) return [LOCATION.none, at];
		if (!packed) return [LOCATION.unsure, at];
	}
	const data = (await read(at, MOST_TEXT)).slice();
	const marked = indexOf(data, 'endstream');
	const body = data.subarray(0, marked === -1 ? data.length : marked);
	const end = at + body.length;
	const open = packed ? await unpack(body, false) : body;
	if (!open || (picture && open[0] !== 0xff)) return [LOCATION.unsure, end];
	if (notes) return [textLocation(open) || (/xpacket|xmpmeta|rdf:/i.test(words(open)) ? LOCATION.none : LOCATION.unsure), end];
	return [await findLocation(inMemory(open), open.length, depth + 1), end];
}

const FURTHEST_BACK = 4096;

/** The parts a JPEG may hold before its picture: tables, sizes, notes and what software adds. */
const isPart = (mark: number) => (mark >= 0xc0 && mark <= 0xcf) || (mark >= 0xda && mark <= 0xef) || mark === 0xfe;

/** The next byte from `i` on that may begin a photograph, a stream, or the word latitude in either case. */
function nextMark(part: Uint8Array, i: number, stop: number): number {
	for (; i < stop; i++) {
		const byte = part[i];
		if (byte === 0xff) {
			if (part[i + 1] === 0xd8 && part[i + 2] === 0xff) return i;
		} else if (byte === 0x73) {
			if (part[i + 1] === 0x74 && part[i + 2] === 0x72 && part[i + 3] === 0x65 && part[i - 1] !== 0x64) return i;
		} else if ((byte | 32) === 0x6c && (part[i + 1] | 32) === 0x61 && (part[i + 2] | 32) === 0x74) return i;
	}
	return -1;
}

/**
 * Finds photographs, and notes about them, inside something larger. PDFs and
 * old Word files hold a photograph just as the camera wrote it.
 */
async function insideLocation(read: ReadBytes, size: number, depth: number): Promise<Location> {
	let answer: Location = LOCATION.none;
	let done = 0;
	for (let from = 0; from < size; from += SPAN) {
		const back = Math.min(from, FURTHEST_BACK);
		const part = await read(from - back, back + SPAN + 32);
		const stop = Math.min(part.length, back + SPAN);
		for (let i = nextMark(part, back, stop); i !== -1; i = nextMark(part, i + 1, stop)) {
			const at = from - back + i;
			let found: Location = LOCATION.none;
			if (part[i] === 0xff) {
				// These bytes turn up by chance in packed pages. A photograph goes on with a named part, and another where that ends.
				const first = await read(at + 2, 4);
				const length = (first[2] << 8) | first[3];
				const next = await read(at + 4 + length, 2);
				if (isPart(first[1]) && length > 1 && next[0] === 0xff && (isPart(next[1]) || next[1] === 0xff)) found = await jpegLocation(read, size, at);
			} else if (part[i] === 0x73) {
				const line = ascii(part, i, 8).match(/^stream(\r\n|\r|\n)/)?.[0].length;
				if (!line) continue;
				let first = i;
				while (first > 0 && i - first < FURTHEST_BACK && !(part[first] === 0x6f && part[first + 1] === 0x62 && part[first + 2] === 0x6a)) first--;
				// Streams never overlap, except in a file made to be read over and over.
				if (at < done) found = LOCATION.unsure;
				else [found, done] = await streamLocation(read, at + line, ascii(part, first, i - first), depth);
			} else if (LATITUDE.test(ascii(part, Math.max(0, i - 4), 20))) found = LOCATION.found;
			if (found === LOCATION.found) return found;
			answer = answer || found;
		}
	}
	return answer;
}

const PICTURE_NAME = /\.(jpe?g|jfif|png|webp|avif|hei[cf]|hif|tiff?|dng|mov|mp4|m4[av]|3gp|pdf)$/i;

/** Word files, and any other ZIP. A picture or video inside counts if it says where it was made. */
async function zipLocation(read: ReadBytes, size: number, depth: number): Promise<Location> {
	const tail = (await read(Math.max(0, size - 65557), 65557)).slice();
	let end = tail.length - 22;
	while (end >= 0 && ascii(tail, end, 4) !== 'PK\x05\x06') end--;
	if (end < 0) return LOCATION.none;
	const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const list = (await read(view(tail).getUint32(end + 16, true), Math.min(view(tail).getUint32(end + 12, true), SPAN))).slice();
	const entries = view(list);
	for (let at = 0; at + 46 <= list.length && ascii(list, at, 4) === 'PK\x01\x02'; ) {
		const named = entries.getUint16(at + 28, true);
		const length = entries.getUint32(at + 20, true);
		if (PICTURE_NAME.test(ascii(list, at + 46, named))) {
			const offset = entries.getUint32(at + 42, true);
			const local = (await read(offset, 30)).slice();
			if (local.length < 30) break;
			const start = offset + 30 + view(local).getUint16(26, true) + view(local).getUint16(28, true);
			let found: Location = LOCATION.none;
			if (entries.getUint16(at + 10, true) === 0) {
				found = await findLocation((from, span) => read(start + from, Math.min(span, length - from)), length, depth + 1);
			} else {
				const open = await unpack((await read(start, Math.min(length, MOST_TEXT))).slice(), true);
				if (open) found = await findLocation(inMemory(open), open.length, depth + 1);
			}
			if (found === LOCATION.found) return found;
		}
		at += 46 + named + entries.getUint16(at + 30, true) + entries.getUint16(at + 32, true);
	}
	return LOCATION.none;
}

/**
 * Sound, older video and simple pictures. What they say about themselves is
 * near the start or the end, and they seldom name a place. How each one starts:
 */
const NOTES_AT_ENDS = [
	'ID3', // MP3
	'OggS',
	'fLaC',
	'\x1aE\xdf\xa3', // WebM and Matroska
	'0&\xb2u', // Windows Media
	'RF64', // very long WAV
	'FORM', // AIFF
	'caff',
	'#!AMR',
	'MThd', // MIDI
	'\0\0\x01\xba', // MPEG
	'\0\0\x01\xb3',
	'GIF8',
	'BM', // Windows bitmap
	'AT&TFORM' // DjVu
];

async function endsLocation(read: ReadBytes, size: number, depth: number): Promise<Location> {
	const last = textLocation(await read(Math.max(0, size - MOST_TEXT), MOST_TEXT));
	const first = textLocation(await read(0, MOST_TEXT));
	for (const sure of [LOCATION.found, LOCATION.typed]) if (last === sure || first === sure) return sure;
	// The cover of a recording is a picture too.
	return foundOnly(await insideLocation(read, Math.min(size, MOST_TEXT), depth));
}

/** A scanned object: a list of what is in it, then its points and pictures. */
async function glbLocation(read: ReadBytes, size: number, depth: number): Promise<Location> {
	const start = await read(0, 20);
	const u32 = (at: number) => (start[at] | (start[at + 1] << 8) | (start[at + 2] << 16) | (start[at + 3] << 24)) >>> 0;
	const length = u32(12);
	if (u32(8) > size || length > 8 * 1024 * 1024) return LOCATION.unsure;
	const text = new TextDecoder().decode(await read(20, length));
	if (/latitude|longitude|geolocation|"gps|"(lat|lng|lon)"/i.test(text)) return LOCATION.found;
	const { images = [], bufferViews = [] } = JSON.parse(text) as { images?: { bufferView?: number }[]; bufferViews?: { byteOffset?: number; byteLength: number }[] };
	let answer: Location = LOCATION.none;
	for (const image of images.slice(0, 64)) {
		const view = bufferViews[image.bufferView ?? -1];
		if (!view) return LOCATION.unsure;
		const from = 28 + length + (view.byteOffset ?? 0);
		const found = await findLocation((offset, count) => read(from + offset, Math.min(count, view.byteLength - offset)), view.byteLength, depth + 1);
		if (found === LOCATION.found) return found;
		answer = answer || found;
	}
	return answer;
}

/** For kinds that are safe unless they plainly say otherwise. */
const foundOnly = (found: Location): Location => (found === LOCATION.unsure ? LOCATION.none : found);

/** Nothing but letters, line ends and the like: notes, tables, web pages. Two marks show the other way of writing text. */
const isText = (head: Uint8Array) =>
	(head[0] === 0xff && head[1] === 0xfe) ||
	(head[0] === 0xfe && head[1] === 0xff) ||
	!head.some((byte) => byte < 32 && !(byte >= 9 && byte <= 13) && byte !== 26 && byte !== 27);

/** Goes by what the file holds, never by its name or the type it claims. */
export async function findLocation(source: ReadBytes, size: number, depth = 0): Promise<Location> {
	try {
		if (size === 0) return LOCATION.none;
		if (depth > 3) return LOCATION.unsure;
		const head = await source(0, Math.min(size, 65536));
		if (head.length === 0) return LOCATION.unsure;
		const start = ascii(head, 0, 16);
		const kind = start.slice(4, 8);
		const read = (step: number) => buffered(source, size, step);

		if (head[0] === 0xff && head[1] === 0xd8) return await jpegLocation(read(WINDOW), size);
		if (start.startsWith('\x89PNG')) return await pngLocation(read(SPAN), size);
		if (start.startsWith('RIFF') && start.slice(8, 12) === 'WEBP') return await webpLocation(read(WINDOW), size);
		if (start.startsWith('II*\0') || start.startsWith('MM\0*')) return await tiffLocation(read(4096), 0);
		if (kind === 'ftyp' && /^(hei|hev|mif|msf|avi[fs])/.test(start.slice(8, 12))) return await heifLocation(read(WINDOW), size);
		// A Canon photograph looks like a video from here.
		if (kind === 'ftyp' && start.startsWith('crx', 8)) return LOCATION.unsure;
		if (/^(ftyp|moov|mdat|wide|free|skip|pnot)$/.test(kind)) return await movieLocation(read(WINDOW), 0, size);
		if (indexOf(head.subarray(0, 1024), '%PDF-') !== -1) return await insideLocation(read(SPAN), size, depth);
		if (start.startsWith('PK\x03\x04') || start.startsWith('PK\x05\x06')) return await zipLocation(read(WINDOW), size, depth);
		if (start.startsWith('8BPS')) return await psdLocation(read(WINDOW));
		if (start.startsWith('glTF')) return await glbLocation(source, size, depth);
		// Word, Excel and PowerPoint before 2007.
		if (start.startsWith('\xd0\xcf\x11\xe0')) return foundOnly(await insideLocation(read(SPAN), size, depth));
		if (/^RIFF[^]{4}(WAVE|AVI )/.test(start) || NOTES_AT_ENDS.some((mark) => start.startsWith(mark))) return await endsLocation(read(MOST_TEXT), size, depth);
		if (isText(head)) return /exif:gpslatitude/i.test(words(head)) ? LOCATION.found : LOCATION.none;
		// MP3 and AAC without a label at the front.
		if (head[0] === 0xff && head[1] >= 0xe0) return await endsLocation(read(MOST_TEXT), size, depth);
		return LOCATION.unsure;
	} catch {
		return LOCATION.unsure;
	}
}

/** One sentence for the people who look after a file. */
export function whatItSays(mime: string, location: Location | number): string {
	const [thing, place] = mime.startsWith('image/')
		? ['picture', 'the place where it was taken']
		: /^(audio|video)\//.test(mime)
			? ['recording', 'the place where it was made']
			: ['file', 'the place where it, or a picture in it, was made'];
	if (location === LOCATION.typed) return `Somebody typed a place into this ${thing}, such as a city or an address.`;
	return location === LOCATION.found ? `This ${thing} carries ${place}.` : `Storywell could not tell whether this ${thing} carries ${place}.`;
}

export const readerFor = (blob: Blob): ReadBytes => async (offset, length) =>
	new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer());
