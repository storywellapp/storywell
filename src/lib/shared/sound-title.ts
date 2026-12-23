/**
 * The title that somebody typed into an MP3, or nothing. Programs that copy
 * cassettes and discs write one, and it says more than "track03.mp3".
 *
 * There are two ways it is written. The newer one, ID3v2, is a list of labeled
 * parts at the start of the file, and the older one, ID3v1, is the last 128
 * bytes. A file can be damaged or made to mislead, so every length in it is
 * checked, only so much is read, and anything odd means "no title".
 *
 * https://id3.org/id3v2.4.0-structure and https://id3.org/ID3v1
 */
import type { ReadBytes } from './photo.ts';

/** As long as the title of an item may be. */
const MOST_LETTERS = 300;
/** Cover pictures sit in the same list. They are stepped over, and never read. */
const MOST_PARTS = 200;
/** Enough for a title of that length in any alphabet. */
const MOST_BYTES = 4096;
/** A list written the oldest way has to be read in one piece, and this is as much of it as is read. */
const MOST_OF_A_LIST = 256 * 1024;

const ascii = (bytes: Uint8Array, from: number, length: number) => String.fromCharCode(...bytes.subarray(from, from + length));
const whole = (bytes: Uint8Array, at: number, count: number) => {
	let value = 0;
	for (let i = 0; i < count; i++) value = value * 256 + (bytes[at + i] ?? 0);
	return value;
};
/** Lengths written with seven bits to a byte, or null when they are not. */
const sevens = (bytes: Uint8Array, at: number) => {
	let value = 0;
	for (let i = 0; i < 4; i++) {
		if (!(bytes[at + i] < 128)) return null;
		value = value * 128 + bytes[at + i];
	}
	return value;
};

/** Takes out the empty bytes that some programs put after every 255. */
function joined(bytes: Uint8Array): Uint8Array {
	const out = new Uint8Array(bytes.length);
	let length = 0;
	for (let i = 0; i < bytes.length; i++) {
		if (bytes[i] === 0 && i > 0 && bytes[i - 1] === 0xff) continue;
		out[length++] = bytes[i];
	}
	return out.subarray(0, length);
}

/** One line of ordinary letters. Marks that turn the direction of writing around are dropped too. */
function tidy(text: string): string {
	const line = text
		.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff\ufffd]/g, '')
		.replace(/[\p{Cc}\s]+/gu, ' ')
		.trim();
	return /[\p{L}\p{N}]/u.test(line) ? [...line].slice(0, MOST_LETTERS).join('').trim() : '';
}

/** The first byte says which alphabet the rest is in. Several titles have an empty letter between them, and the first counts. */
function words(bytes: Uint8Array): string {
	let kind = ['windows-1252', 'utf-16le', 'utf-16be', 'utf-8'][bytes[0]];
	if (!kind) return '';
	let from = 1;
	if (bytes[0] === 1 && bytes[1] === 0xfe && bytes[2] === 0xff) kind = 'utf-16be';
	if (bytes[0] === 1 && ((bytes[1] === 0xfe && bytes[2] === 0xff) || (bytes[1] === 0xff && bytes[2] === 0xfe))) from = 3;
	return tidy(new TextDecoder(kind).decode(bytes.subarray(from)).split('\0')[0]);
}

async function newer(read: ReadBytes, size: number): Promise<string> {
	const head = (await read(0, 10)).slice();
	if (head.length < 10 || ascii(head, 0, 3) !== 'ID3') return '';
	const version = head[3];
	const flags = head[5];
	const length = sevens(head, 6);
	if (length === null || version < 2 || version > 4 || (version === 2 && flags & 0x40)) return '';

	let end = Math.min(size, 10 + length);
	let from = read;
	let at = 10;
	if (flags & 0x80 && version < 4) {
		const list = joined((await read(10, Math.min(end - 10, MOST_OF_A_LIST))).slice());
		from = async (offset, count) => list.subarray(offset, offset + count);
		at = 0;
		end = list.length;
	}
	if (flags & 0x40) {
		const more = (await from(at, 4)).slice();
		const skip = version === 4 ? sevens(more, 0) : whole(more, 0, 4) + 4;
		if (more.length < 4 || skip === null || skip < 4) return '';
		at += skip;
	}

	const [name, label] = version === 2 ? ['TT2', 6] : ['TIT2', 10];
	for (let turn = 0; turn < MOST_PARTS && at + label < end; turn++) {
		const part = (await from(at, label)).slice();
		if (part.length < label || !/^[A-Z0-9]+$/.test(ascii(part, 0, name.length))) return '';
		// One well-known program wrote plain lengths where the newest kind asks for sevens.
		const long = version === 2 ? whole(part, 3, 3) : version === 4 ? (sevens(part, 4) ?? whole(part, 4, 4)) : whole(part, 4, 4);
		if (long === 0 || at + label + long > end) return '';
		if (ascii(part, 0, name.length) === name) {
			const how = version === 2 ? 0 : part[9];
			// Packed or locked.
			if (version === 3 ? how & 0xc0 : how & 0x0c) return '';
			const before = version === 3 ? (how & 0x20 ? 1 : 0) : (how & 0x40 ? 1 : 0) + (how & 0x01 ? 4 : 0);
			const data = (await from(at + label + before, Math.min(Math.max(0, long - before), MOST_BYTES))).slice();
			return words(version === 4 && (how & 0x02 || flags & 0x80) ? joined(data) : data);
		}
		at += label + long;
	}
	return '';
}

async function older(read: ReadBytes, size: number): Promise<string> {
	if (size < 128) return '';
	const tail = (await read(size - 128, 33)).slice();
	return ascii(tail, 0, 3) === 'TAG' ? tidy(new TextDecoder('windows-1252').decode(tail.subarray(3)).split('\0')[0]) : '';
}

export async function soundTitle(read: ReadBytes, size: number): Promise<string> {
	try {
		return (await newer(read, size)) || (await older(read, size));
	} catch {
		return '';
	}
}
