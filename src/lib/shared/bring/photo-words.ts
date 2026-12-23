/**
 * Reads what people and cameras wrote into a picture: title, caption, who made
 * it, when, copyright and keywords, from IPTC, XMP and EXIF. It never reads
 * where a picture was taken, in any of the ways that can be written, so a place
 * cannot reach a record this way. The same limits hold as in photo.ts: a file
 * made to be read for ever is given up on, and gives nothing.
 *
 * IPTC: https://www.iptc.org/std/photometadata/specification/
 * EXIF: https://www.cipa.jp/std/documents/e/DC-X008-Translation-2019-E.pdf
 */
import type { ReadBytes } from '../photo.ts';
import { elements, everyElement, localName, parseXml, tidyLines, wordsIn, type XmlNode } from './xml.ts';

export interface PhotoWords {
	title: string;
	caption: string;
	creator: string;
	/** A date somebody typed. */
	date: string;
	/** The moment a camera wrote. A scanner writes the day of the scan, so that is never taken. */
	taken: string;
	rights: string;
	keywords: string[];
}

export const NO_WORDS: PhotoWords = { title: '', caption: '', creator: '', date: '', taken: '', rights: '', keywords: [] };

const MOST = 1024 * 1024;
const MOST_KEYWORDS = 100;

/** What cameras and programs write when nobody has written anything. */
const NOT_WORDS = /^(olympus digital camera|minolta digital camera|konica minolta digital camera|digital camera|samsung( camera pictures)?|sony dsc|dcim.*|created with gimp|file written by adobe photoshop.*|untitled|default|image description|exif_jpeg_picture|screenshot|n\/a|none|null|charset=\S*|lead technologies.*|picasa|unknown|user comments?|owner name|artist|photographer|\W*)$/i;
const meant = (words: string, most: number) => {
	const clean = tidyLines(words.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')).slice(0, most);
	return NOT_WORDS.test(clean) ? '' : clean;
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** 18930314, 1893-03 and 1893:03:14 10:00:00 as people write them. Parts that are nought were not known. */
export function plainDate(words: string): string {
	const parts = words.trim().match(/^(\d{4})(?:[-:/]?(\d{2})(?:[-:/]?(\d{2})(?!\d))?)?/);
	if (!parts || Number(parts[1]) < 1000) return '';
	const month = MONTHS[Number(parts[2]) - 1];
	const day = Number(parts[3]);
	if (!month) return parts[1];
	return day >= 1 && day <= 31 ? `${month} ${day}, ${parts[1]}` : `${month} ${parts[1]}`;
}

const latin = (bytes: Uint8Array) => {
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch {
		return new TextDecoder('windows-1252').decode(bytes);
	}
};
const ascii = (bytes: Uint8Array, from: number, length: number) => String.fromCharCode(...bytes.subarray(from, from + length));

/** The first of these to say something wins, so the most careful source is read first. */
function merge(into: PhotoWords, more: Partial<PhotoWords>) {
	for (const key of ['title', 'caption', 'creator', 'date', 'taken', 'rights'] as const) into[key] ||= more[key] ?? '';
	for (const word of more.keywords ?? []) if (word && into.keywords.length < MOST_KEYWORDS && !into.keywords.some((one) => one.toLowerCase() === word.toLowerCase())) into.keywords.push(word);
}

export function fromXmp(text: string): Partial<PhotoWords> {
	const start = text.search(/<(?:\w+:)?(?:xmpmeta|RDF)\b/);
	const end = Math.max(text.lastIndexOf('</x:xmpmeta>') + 12, text.lastIndexOf('</rdf:RDF>') + 10);
	if (start === -1 || end <= start) return {};
	let root: XmlNode;
	try {
		root = parseXml(text.slice(start, end));
	} catch {
		return {};
	}
	const found: Partial<PhotoWords> = { keywords: [] };
	const items = (node: XmlNode) => {
		const list = [...everyElement(node)].filter((one) => one.name === 'li');
		return (list.length ? list : [node]).map((one) => wordsIn(one)).filter(Boolean);
	};
	for (const about of everyElement(root)) {
		if (about.name !== 'Description') continue;
		const values: [string, string[]][] = elements(about).map((child) => [child.name, items(child)]);
		for (const key in about.attributes) if (key.includes(':') && !key.startsWith('xmlns')) values.push([localName(key), [about.attributes[key]]]);
		for (const [name, words] of values) {
			if (name === 'title') found.title ||= meant(words[0] ?? '', 300);
			else if (name === 'Headline') found.title ||= meant(words[0] ?? '', 300);
			else if (name === 'description') found.caption ||= meant(words[0] ?? '', 20_000);
			else if (name === 'creator') found.creator ||= meant(words.join('; '), 300);
			else if (name === 'rights') found.rights ||= meant(words[0] ?? '', 1000);
			else if (name === 'DateCreated') found.date ||= plainDate(words[0] ?? '');
			else if (name === 'subject') found.keywords = words.map((word) => meant(word, 200)).filter(Boolean).slice(0, MOST_KEYWORDS);
		}
	}
	return found;
}

/** IPTC, the way newspapers have labelled pictures since the 1990s: short parts one after the other. */
function fromIptc(bytes: Uint8Array): Partial<PhotoWords> {
	const found: Partial<PhotoWords> = { keywords: [] };
	const names: string[] = [];
	let headline = '';
	for (let at = 0; at + 5 <= bytes.length && bytes[at] === 0x1c; ) {
		const length = (bytes[at + 3] << 8) | bytes[at + 4];
		if (length > 32767 || at + 5 + length > bytes.length) break;
		if (bytes[at + 1] === 2) {
			const words = latin(bytes.subarray(at + 5, at + 5 + length));
			const kind = bytes[at + 2];
			if (kind === 5) found.title ||= meant(words, 300);
			else if (kind === 105) headline ||= meant(words, 300);
			else if (kind === 120) found.caption ||= meant(words, 20_000);
			else if (kind === 80 && names.length < 20) names.push(meant(words, 300));
			else if (kind === 116) found.rights ||= meant(words, 1000);
			else if (kind === 55) found.date ||= plainDate(words);
			else if (kind === 25 && found.keywords!.length < MOST_KEYWORDS) found.keywords!.push(meant(words, 200));
		}
		at += 5 + length;
	}
	found.title ||= headline;
	found.creator = names.filter(Boolean).join('; ');
	return found;
}

/** The blocks Photoshop keeps about a picture. One holds the IPTC words, and in its own files another holds XMP. */
function fromPhotoshop(bytes: Uint8Array): Partial<PhotoWords>[] {
	const found: Partial<PhotoWords>[] = [];
	for (let at = 0; at + 12 <= bytes.length && ascii(bytes, at, 4) === '8BIM'; ) {
		const id = (bytes[at + 4] << 8) | bytes[at + 5];
		const named = bytes[at + 6] + 1;
		const start = at + 6 + named + (named % 2);
		const length = ((bytes[start] << 24) | (bytes[start + 1] << 16) | (bytes[start + 2] << 8) | bytes[start + 3]) >>> 0;
		const data = bytes.subarray(start + 4, start + 4 + Math.min(length, MOST));
		if (id === 0x0404) found.push(fromIptc(data));
		if (id === 0x0424) found.unshift(fromXmp(latin(data)));
		at = start + 4 + length + (length % 2);
	}
	return found;
}

/** EXIF in any kind of picture is a small TIFF file, and a TIFF file is one too. */
async function fromTiff(read: ReadBytes, base: number): Promise<Partial<PhotoWords>[]> {
	const head = await read(base, 8);
	if (head.length < 8) return [];
	const little = head[0] === 0x49;
	const u16 = (bytes: Uint8Array, at: number) => (little ? bytes[at] | (bytes[at + 1] << 8) : (bytes[at] << 8) | bytes[at + 1]);
	const u32 = (bytes: Uint8Array, at: number) => (little ? u16(bytes, at) + u16(bytes, at + 2) * 65536 : u16(bytes, at) * 65536 + u16(bytes, at + 2));
	if (u16(head, 2) !== 42) return [];
	const own: Partial<PhotoWords> = { keywords: [] };
	const others: Partial<PhotoWords>[] = [];
	let camera = false;
	let taken = '';
	const directory = async (offset: number, deep: number) => {
		const count = u16(await read(base + offset, 2), 0);
		if (!count || count > 4096) return;
		const list = (await read(base + offset + 2, count * 12)).slice();
		for (let at = 0; at + 12 <= list.length; at += 12) {
			const tag = u16(list, at);
			const type = u16(list, at + 2);
			const size = u32(list, at + 4) * ([1, 1, 1, 2, 4, 8, 1, 1][type] ?? 4);
			const data = async () => (size <= 4 ? list.subarray(at + 8, at + 8 + size) : (await read(base + u32(list, at + 8), Math.min(size, MOST))).slice());
			const words = async () => latin(await data()).split('\0')[0];
			const wide = async () => new TextDecoder('utf-16le').decode(await data()).split('\0')[0];
			if (tag === 270) own.caption ||= meant(await words(), 20_000);
			else if (tag === 315) own.creator ||= meant(await words(), 300);
			else if (tag === 33432) own.rights ||= meant((await words()).trim(), 1000);
			else if (tag === 0x9c9b) own.title ||= meant(await wide(), 300);
			else if (tag === 0x9c9d) own.creator ||= meant(await wide(), 300);
			else if (tag === 0x9c9e) own.keywords!.push(...(await wide()).split(';').slice(0, MOST_KEYWORDS).map((word) => meant(word, 200)).filter(Boolean));
			else if (tag === 700) others.unshift(fromXmp(latin(await data())));
			else if (tag === 33723) others.push(fromIptc(await data()));
			else if (tag === 34377) others.push(...fromPhotoshop(await data()));
			else if (tag === 36867) taken = plainDate(await words());
			// How long the shutter was open and how wide the lens was. A scanner has neither.
			else if (tag === 33434 || tag === 33437) camera = true;
			else if (tag === 34665 && deep === 0) await directory(u32(list, at + 8), 1);
		}
	};
	await directory(u32(head, 4), 0);
	if (camera) own.taken = taken;
	return [...others, own];
}

async function fromJpeg(read: ReadBytes, size: number): Promise<Partial<PhotoWords>[]> {
	const found: { xmp: Partial<PhotoWords>[]; iptc: Partial<PhotoWords>[]; exif: Partial<PhotoWords>[] } = { xmp: [], iptc: [], exif: [] };
	for (let at = 2, parts = 0; at < size && parts < 500; parts++) {
		const head = await read(at, 4);
		if (head.length < 4 || head[0] !== 0xff || head[1] === 0xda || head[1] === 0xd9) break;
		const length = (head[2] << 8) | head[3];
		if (length < 2) break;
		if (head[1] === 0xe1 || head[1] === 0xed) {
			const data = (await read(at + 4, length - 2)).slice();
			if (ascii(data, 0, 6) === 'Exif\0\0') found.exif.push(...(await fromTiff(read, at + 10)));
			else if (ascii(data, 0, 28) === 'http://ns.adobe.com/xap/1.0/') found.xmp.push(fromXmp(latin(data.subarray(29))));
			else if (ascii(data, 0, 13) === 'Photoshop 3.0') found.iptc.push(...fromPhotoshop(data.subarray(14)));
		}
		at += 2 + length;
	}
	return [...found.xmp, ...found.iptc, ...found.exif];
}

async function fromPng(read: ReadBytes, size: number): Promise<Partial<PhotoWords>[]> {
	const found: Partial<PhotoWords>[] = [];
	const own: Partial<PhotoWords> = {};
	for (let at = 8, parts = 0; at + 8 <= size && parts < 2000; parts++) {
		const head = await read(at, 8);
		const length = ((head[0] << 24) | (head[1] << 16) | (head[2] << 8) | head[3]) >>> 0;
		const kind = ascii(head, 4, 4);
		if (kind === 'IEND') break;
		if (kind === 'eXIf') found.push(...(await fromTiff(read, at + 8)));
		else if (kind === 'iTXt' || kind === 'tEXt') {
			const data = (await read(at + 8, Math.min(length, MOST))).slice();
			const named = data.indexOf(0);
			const name = ascii(data, 0, Math.min(named, 80));
			let from = named + 1;
			if (kind === 'iTXt') {
				// A mark for packed text, how it is packed, a language, and the name in that language.
				if (data[from]) from = -1;
				else from = data.indexOf(0, data.indexOf(0, from + 2) + 1) + 1;
			}
			if (named > 0 && from > 0) {
				const words = latin(data.subarray(from));
				if (name === 'XML:com.adobe.xmp') found.unshift(fromXmp(words));
				else if (name === 'Title') own.title = meant(words, 300);
				else if (name === 'Description') own.caption = meant(words, 20_000);
				else if (name === 'Author') own.creator = meant(words, 300);
				else if (name === 'Copyright') own.rights = meant(words, 1000);
			}
		}
		at += 12 + length;
	}
	return [...found, own];
}

async function fromWebp(read: ReadBytes, size: number): Promise<Partial<PhotoWords>[]> {
	const found: Partial<PhotoWords>[] = [];
	for (let at = 12, parts = 0; at + 8 <= size && parts < 2000; parts++) {
		const head = await read(at, 8);
		const kind = ascii(head, 0, 4);
		const length = (head[4] | (head[5] << 8) | (head[6] << 16) | (head[7] << 24)) >>> 0;
		if (kind === 'EXIF') found.push(...(await fromTiff(read, at + 8 + (ascii(await read(at + 8, 6), 0, 6) === 'Exif\0\0' ? 6 : 0))));
		if (kind === 'XMP ') found.unshift(fromXmp(latin((await read(at + 8, Math.min(length, MOST))).slice())));
		at += 8 + length + (length % 2);
	}
	return found;
}

/** iPhone pictures keep the same two blocks somewhere near the start. */
async function fromHeif(read: ReadBytes, size: number): Promise<Partial<PhotoWords>[]> {
	const start = (await read(0, Math.min(size, 4 * MOST))).slice();
	const text = ascii1(start);
	const found: Partial<PhotoWords>[] = [];
	const xmp = text.indexOf('<x:xmpmeta');
	if (xmp !== -1) found.push(fromXmp(latin(start.subarray(xmp, xmp + MOST))));
	for (let at = text.indexOf('Exif\0\0'), tries = 0; at !== -1 && tries < 10; at = text.indexOf('Exif\0\0', at + 6), tries++) {
		if (/^(II\*\0|MM\0\*)/.test(text.slice(at + 6, at + 10))) found.push(...(await fromTiff(read, at + 6)));
	}
	return found;
}
const ascii1 = (bytes: Uint8Array) => {
	const parts: string[] = [];
	for (let at = 0; at < bytes.length; at += 8192) parts.push(String.fromCharCode(...bytes.subarray(at, at + 8192)));
	return parts.join('');
};

/** Counts what is asked for, so that a file whose parts point at each other cannot be read for ever. */
function counted(source: ReadBytes): ReadBytes {
	let asks = 0;
	let given = 0;
	return async (offset, length) => {
		given += length;
		if (++asks > 20_000 || given > 64 * MOST) throw new Error('This file takes too long to read.');
		return offset >= 0 && length > 0 ? source(offset, length) : new Uint8Array(0);
	};
}

/** What is written inside one picture. Anything that cannot be read gives nothing, and never an error. */
export async function readPhotoWords(source: ReadBytes, size: number): Promise<PhotoWords> {
	const words: PhotoWords = { ...NO_WORDS, keywords: [] };
	try {
		const read = counted(source);
		const head = (await read(0, Math.min(size, 32))).slice();
		const start = ascii(head, 0, 16);
		let found: Partial<PhotoWords>[] = [];
		if (head[0] === 0xff && head[1] === 0xd8) found = await fromJpeg(read, size);
		else if (start.startsWith('\x89PNG')) found = await fromPng(read, size);
		else if (start.startsWith('RIFF') && start.slice(8, 12) === 'WEBP') found = await fromWebp(read, size);
		// Many cameras' own raw files are TIFF files underneath.
		else if (start.startsWith('II*\0') || start.startsWith('MM\0*')) found = await fromTiff(read, 0);
		else if (/^(hei|hev|mif|msf|avi[fs])/.test(start.slice(8, 12)) && start.slice(4, 8) === 'ftyp') found = await fromHeif(read, size);
		else if (start.startsWith('8BPS')) {
			const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
			const colours = view((await read(26, 4)).slice()).getUint32(0);
			const length = view((await read(30 + colours, 4)).slice()).getUint32(0);
			found = fromPhotoshop((await read(34 + colours, Math.min(length, 8 * MOST))).slice());
		}
		for (const one of found) merge(words, one);
	} catch {
		// Half-read words are still what somebody wrote.
	}
	return words;
}

/** The notes that Lightroom keeps beside a raw file (.xmp), or that Google Photos puts beside every picture (.json). */
export function readSidecar(name: string, text: string): Partial<PhotoWords> {
	if (/\.xmp$/i.test(name)) return fromXmp(text);
	try {
		const { description, title } = JSON.parse(text) as { description?: unknown; title?: unknown };
		return typeof title === 'string' && typeof description === 'string' ? { caption: meant(description, 20_000) } : {};
	} catch {
		return {};
	}
}

