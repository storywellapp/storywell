/**
 * Reads the size of a picture or the length of a recording from the file
 * itself, a small piece at a time. Null means the file does not say, and then
 * nothing is claimed about it.
 */

export type Reader = (offset: number, length: number) => Promise<Uint8Array>;

const BLOCK = 64 * 1024;
const MOST_READS = 40;
/** A file can be padded so that walking through it takes a step for every byte. */
const MOST_STEPS = 5000;

/** Keeps the last block, so that walking through a header costs few reads. */
function buffered(read: Reader): Reader {
	let start = 0;
	let block: Uint8Array = new Uint8Array(0);
	let reads = 0;
	let steps = 0;
	return async (offset, length) => {
		if (++steps > MOST_STEPS) return new Uint8Array(0);
		if (offset < start || offset + length > start + block.length) {
			if (++reads > MOST_READS) return new Uint8Array(0);
			block = await read(offset, Math.max(length, BLOCK));
			start = offset;
		}
		return block.subarray(offset - start, offset - start + length);
	};
}

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const ascii = (bytes: Uint8Array, from = 0, to = bytes.length) => String.fromCharCode(...bytes.subarray(from, to));

export interface Size {
	width: number;
	height: number;
}

const size = (width: number, height: number): Size | null => (width > 0 && height > 0 ? { width, height } : null);

export async function pictureSize(source: Reader): Promise<Size | null> {
	const read = buffered(source);
	const head = await read(0, 32);
	if (head.length < 32) return null;
	const data = view(head);
	if (data.getUint32(0) === 0x89504e47) return size(data.getUint32(16), data.getUint32(20));
	if (ascii(head, 0, 4) === 'GIF8') return size(data.getUint16(6, true), data.getUint16(8, true));
	if (ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 12) === 'WEBP') {
		const form = ascii(head, 12, 16);
		if (form === 'VP8 ') return size(data.getUint16(26, true) & 0x3fff, data.getUint16(28, true) & 0x3fff);
		if (form === 'VP8L') {
			const bits = data.getUint32(21, true);
			return size((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1);
		}
		if (form === 'VP8X') return size((data.getUint32(24, true) & 0xffffff) + 1, (data.getUint32(26, true) >>> 8) + 1);
		return null;
	}
	if (data.getUint16(0) === 0xffd8) return jpegSize(read);
	if (ascii(head, 4, 8) === 'ftyp') {
		// AVIF writes its size in a box named ispe, near the start.
		const front = await read(0, 4096);
		const at = ascii(front).indexOf('ispe');
		if (at !== -1 && at + 16 <= front.length) return size(view(front).getUint32(at + 8), view(front).getUint32(at + 12));
	}
	return null;
}

async function jpegSize(read: Reader): Promise<Size | null> {
	let at = 2;
	let sideways = false;
	for (;;) {
		const mark = await read(at, 10);
		if (mark.length < 10 || mark[0] !== 0xff) return null;
		if (mark[1] === 0xff) {
			at++;
			continue;
		}
		const length = (mark[2] << 8) | mark[3];
		if (length < 2 || mark[1] === 0xda) return null;
		if (mark[1] === 0xe1) sideways ||= (await exifOrientation(await read(at + 4, length - 2))) >= 5;
		// Every start-of-frame marker holds the size. C4, C8 and CC mean other things.
		if (mark[1] >= 0xc0 && mark[1] <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark[1])) {
			const height = (mark[5] << 8) | mark[6];
			const width = (mark[7] << 8) | mark[8];
			// Browsers turn a photograph the way the camera says it was held.
			return sideways ? size(height, width) : size(width, height);
		}
		at += 2 + length;
	}
}

async function exifOrientation(segment: Uint8Array): Promise<number> {
	if (segment.length < 14 || ascii(segment, 0, 4) !== 'Exif') return 1;
	const tiff = view(segment.subarray(6));
	const little = tiff.getUint16(0) === 0x4949;
	const first = tiff.getUint32(4, little);
	if (first + 2 > tiff.byteLength) return 1;
	const count = tiff.getUint16(first, little);
	for (let i = 0; i < count; i++) {
		const entry = first + 2 + i * 12;
		if (entry + 12 > tiff.byteLength) return 1;
		if (tiff.getUint16(entry, little) === 0x0112) return tiff.getUint16(entry + 8, little);
	}
	return 1;
}

export interface Length extends Partial<Size> {
	seconds: number;
}

const length = (seconds: number, shape: Size | null = null): Length | null =>
	Number.isFinite(seconds) && seconds > 0 ? { seconds: Math.round(seconds * 1000) / 1000, ...shape } : null;

/** How long a recording runs, and the shape of the picture if it is a video. */
export async function recordingLength(source: Reader, bytes: number): Promise<Length | null> {
	const read = buffered(source);
	const head = await read(0, Math.min(64, bytes));
	if (head.length < 44) return null;
	if (ascii(head, 4, 8) === 'ftyp') return mp4Length(read, bytes);
	if (ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 12) === 'WAVE') return wavLength(read, bytes);
	if (ascii(head, 0, 4) === 'fLaC') {
		const data = view(head);
		const rate = data.getUint32(18) >>> 12;
		const samples = (data.getUint8(21) & 0x0f) * 2 ** 32 + data.getUint32(22);
		return rate ? length(samples / rate) : null;
	}
	if (ascii(head, 0, 4) === 'OggS') return oggLength(source, read, bytes);
	if (view(head).getUint32(0) === 0x1a45dfa3) return webmLength(source, read, bytes);
	if (ascii(head, 0, 3) === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)) return mp3Length(read, bytes);
	return null;
}

async function* boxes(read: Reader, from: number, to: number) {
	let at = from;
	while (at + 8 <= to) {
		const head = await read(at, 16);
		if (head.length < 8) return;
		const data = view(head);
		let span = data.getUint32(0);
		let skip = 8;
		if (span === 1 && head.length === 16) {
			span = data.getUint32(8) * 2 ** 32 + data.getUint32(12);
			skip = 16;
		}
		if (span === 0) span = to - at;
		if (span < skip) return;
		yield { type: ascii(head, 4, 8), start: at + skip, end: at + span };
		at += span;
	}
}

async function mp4Length(read: Reader, bytes: number): Promise<Length | null> {
	let seconds = 0;
	let shape: Size | null = null;
	for await (const box of boxes(read, 0, bytes)) {
		if (box.type !== 'moov') continue;
		for await (const part of boxes(read, box.start, box.end)) {
			if (part.type === 'mvhd') {
				const data = view(await read(part.start, 32));
				if (data.byteLength < 32) return null;
				seconds = data.getUint8(0) === 1 ? (data.getUint32(24) * 2 ** 32 + data.getUint32(28)) / data.getUint32(20) : data.getUint32(16) / data.getUint32(12);
			} else if (part.type === 'trak' && !shape) {
				for await (const track of boxes(read, part.start, part.end)) {
					if (track.type !== 'tkhd') continue;
					const raw = await read(track.end - 44, 44);
					if (raw.length < 44) break;
					const data = view(raw);
					const width = data.getUint32(36) >>> 16;
					const height = data.getUint32(40) >>> 16;
					// A phone held upright stores a sideways picture and a turn.
					shape = data.getInt32(0) === 0 && data.getInt32(4) !== 0 ? size(height, width) : size(width, height);
					break;
				}
			}
		}
		return length(seconds, shape);
	}
	return null;
}

async function wavLength(read: Reader, bytes: number): Promise<Length | null> {
	let at = 12;
	let rate = 0;
	while (at + 8 <= bytes) {
		const head = await read(at, 24);
		if (head.length < 8) return null;
		const data = view(head);
		const span = data.getUint32(4, true);
		const name = ascii(head, 0, 4);
		if (name === 'fmt ' && head.length >= 24) rate = data.getUint32(16, true);
		if (name === 'data') return rate ? length(Math.min(span, bytes - at - 8) / rate) : null;
		at += 8 + span + (span % 2);
	}
	return null;
}

const MP3_RATES = {
	1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
	2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
};

function mp3Frame(head: Uint8Array) {
	if (head.length < 4 || head[0] !== 0xff || (head[1] & 0xe0) !== 0xe0 || (head[1] & 0x06) !== 0x02) return null;
	const version = (head[1] >> 3) & 3;
	const bitrate = MP3_RATES[version === 3 ? 1 : 2][head[2] >> 4];
	const base = [44100, 48000, 32000][(head[2] >> 2) & 3];
	if (version === 1 || !bitrate || !base) return null;
	const rate = version === 3 ? base : version === 2 ? base / 2 : base / 4;
	const samples = version === 3 ? 1152 : 576;
	const mono = head[3] >> 6 === 3;
	const side = version === 3 ? (mono ? 17 : 32) : mono ? 9 : 17;
	return { bitrate, rate, samples, side, bytes: Math.floor((samples / 8) * ((bitrate * 1000) / rate)) + ((head[2] >> 1) & 1) };
}

async function mp3Length(read: Reader, bytes: number): Promise<Length | null> {
	let at = 0;
	const tag = await read(0, 10);
	if (ascii(tag, 0, 3) === 'ID3') at = 10 + ((tag[6] << 21) | (tag[7] << 14) | (tag[8] << 7) | tag[9]);
	const frame = mp3Frame(await read(at, 4));
	if (!frame) return null;
	const note = await read(at + 4 + frame.side, 12);
	if (['Xing', 'Info'].includes(ascii(note, 0, 4)) && note[7] & 1) return length((view(note).getUint32(8) * frame.samples) / frame.rate);
	// Without a note of its length, only a steady bitrate gives a true answer.
	let next = at;
	for (let i = 0; i < 24; i++) {
		const other = mp3Frame(await read(next, 4));
		if (!other || other.bitrate !== frame.bitrate) return null;
		next += other.bytes;
	}
	return length(((bytes - at) * 8) / (frame.bitrate * 1000));
}

async function oggLength(source: Reader, read: Reader, bytes: number): Promise<Length | null> {
	const head = await read(0, 64);
	const opus = ascii(head, 28, 36) === 'OpusHead';
	const rate = opus ? 48000 : ascii(head, 29, 35) === 'vorbis' ? view(head).getUint32(40, true) : 0;
	const early = opus ? view(head).getUint16(38, true) : 0;
	const from = Math.max(0, bytes - 2 * BLOCK);
	const tail = await source(from, bytes - from);
	for (let at = tail.length - 27; at >= 0; at--) {
		if (tail[at] !== 0x4f || ascii(tail, at, at + 4) !== 'OggS') continue;
		const samples = view(tail).getUint32(at + 6, true) + view(tail).getUint32(at + 10, true) * 2 ** 32;
		return rate ? length((samples - early) / rate) : null;
	}
	return null;
}

function vint(bytes: Uint8Array, at: number, keepMark = false) {
	const first = bytes[at];
	if (!first) return null;
	const span = Math.clz32(first) - 23;
	let value = keepMark ? first : first & (0xff >> span);
	for (let i = 1; i < span; i++) value = value * 256 + bytes[at + i];
	return { value, span, open: !keepMark && value === 2 ** (7 * span) - 1 };
}

/** Browsers that record WebM leave the length out, so it is read from the last piece of sound. */
async function webmLength(source: Reader, read: Reader, bytes: number): Promise<Length | null> {
	const head = await read(0, Math.min(BLOCK, bytes));
	const find = (...pattern: number[]) => {
		for (let at = 0; at + pattern.length + 9 < Math.min(head.length, 4096); at++) if (pattern.every((byte, i) => head[at + i] === byte)) return at + pattern.length;
		return -1;
	};
	// A video writes its width and height side by side, two bytes each.
	const wide = find(0xb0, 0x82);
	const shape = wide !== -1 && head[wide + 2] === 0xba && head[wide + 3] === 0x82 ? size(view(head).getUint16(wide), view(head).getUint16(wide + 4)) : null;
	const scaleAt = find(0x2a, 0xd7, 0xb1);
	const scale = scaleAt === -1 ? 1e6 : [...head.subarray(scaleAt + 1, scaleAt + 1 + (head[scaleAt] & 0x7f))].reduce((sum, byte) => sum * 256 + byte, 0);
	const said = find(0x44, 0x89);
	if (said !== -1 && (head[said] === 0x84 || head[said] === 0x88)) {
		const ticks = head[said] === 0x84 ? view(head).getFloat32(said + 1) : view(head).getFloat64(said + 1);
		if (ticks > 0) return length((ticks * scale) / 1e9, shape);
	}
	const from = Math.max(0, bytes - 16 * BLOCK);
	const tail = await source(from, bytes - from);
	for (let at = tail.length - 8; at >= 0; at--) {
		if (tail[at] !== 0x1f || tail[at + 1] !== 0x43 || tail[at + 2] !== 0xb6 || tail[at + 3] !== 0x75) continue;
		let next = at + 4 + (vint(tail, at + 4)?.span ?? 1);
		let start = 0;
		let last = 0;
		while (next < tail.length) {
			const id = vint(tail, next, true);
			const span = id && vint(tail, next + id.span);
			if (!id || !span || span.open) break;
			const body = next + id.span + span.span;
			if (id.value === 0xe7) start = tail.subarray(body, body + span.value).reduce((sum, byte) => sum * 256 + byte, 0);
			if (id.value === 0xa3 && body + 4 <= tail.length) last = view(tail).getInt16(body + 1);
			next = body + span.value;
		}
		return length(((start + last) * scale) / 1e9, shape);
	}
	return null;
}
