/**
 * Reads a long recording a minute at a time.
 *
 * A browser can only decode a whole file at once, and two hours of sound decoded
 * is several gigabytes, which closes the tab. So this finds its way around the
 * file and hands back a small file of its own for any stretch: a complete WAV,
 * AAC, WebM or MP3 that the browser can decode by itself. Nothing is re-encoded.
 */

export interface Bytes {
	size: number;
	read(from: number, to: number): Promise<Uint8Array>;
}

export interface Stretch {
	/** A small file the browser can decode. */
	data: Uint8Array;
	/** Where its first sound falls in the recording. */
	start_ms: number;
	/**
	 * How long it should be, when that is known exactly. A decoder may drop a
	 * little at the start, so sound is lined up from the end.
	 */
	length_ms: number | null;
}

export interface Sound {
	kind: 'wav' | 'aac' | 'webm' | 'mp3';
	duration_ms: number;
	slice(from_ms: number, to_ms: number): Promise<Stretch>;
}

const text = (bytes: Uint8Array, at: number, length = 4) => String.fromCharCode(...bytes.subarray(at, at + length));
const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function join(parts: Uint8Array[]): Uint8Array {
	const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
	let at = 0;
	for (const part of parts) {
		out.set(part, at);
		at += part.length;
	}
	return out;
}

/** Opens a recording, or returns null when its format is not one of these. */
export async function openSound(bytes: Bytes): Promise<Sound | null> {
	const head = await bytes.read(0, Math.min(bytes.size, 16));
	if (head.length < 16) return null;
	try {
		if (['RIFF', 'RF64'].includes(text(head, 0)) && text(head, 8) === 'WAVE') return await openWav(bytes);
		if (text(head, 4) === 'ftyp') return await openMp4(bytes);
		if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return await openWebm(bytes);
		if (text(head, 0, 3) === 'ID3' || (head[0] === 0xff && (head[1] & 0xe6) === 0xe2)) return await openMp3(bytes);
	} catch {
		// A damaged or unusual file is left to the browser.
	}
	return null;
}

// -------------------------------------------------------------------- WAV

async function openWav(bytes: Bytes): Promise<Sound | null> {
	let at = 12;
	let format: Uint8Array | null = null;
	let data = 0;
	let length = 0;
	while (at + 8 <= bytes.size) {
		const head = await bytes.read(at, at + 8);
		const size = view(head).getUint32(4, true);
		if (text(head, 0) === 'fmt ') format = await bytes.read(at + 8, at + 8 + size);
		if (text(head, 0) === 'data') {
			data = at + 8;
			// Recorders that lost power leave the length empty or too long.
			length = size === 0 || size === 0xffffffff || data + size > bytes.size ? bytes.size - data : size;
			break;
		}
		at += 8 + size + (size % 2);
	}
	if (!format || !data) return null;
	const perSecond = view(format).getUint32(8, true);
	const block = view(format).getUint16(12, true);
	if (!perSecond || !block) return null;
	const fmt = format;
	return {
		kind: 'wav',
		duration_ms: Math.floor((length / perSecond) * 1000),
		async slice(from_ms, to_ms) {
			const place = (ms: number) => Math.min(length - (length % block), Math.round(((ms / 1000) * perSecond) / block) * block);
			const [from, to] = [place(from_ms), place(to_ms)];
			const body = await bytes.read(data + from, data + to);
			const head = new Uint8Array(28 + fmt.length);
			const out = view(head);
			[...'RIFF'].forEach((c, i) => (head[i] = c.charCodeAt(0)));
			out.setUint32(4, 20 + fmt.length + body.length, true);
			[...'WAVEfmt '].forEach((c, i) => (head[8 + i] = c.charCodeAt(0)));
			out.setUint32(16, fmt.length, true);
			head.set(fmt, 20);
			[...'data'].forEach((c, i) => (head[20 + fmt.length + i] = c.charCodeAt(0)));
			out.setUint32(24 + fmt.length, body.length, true);
			return { data: join([head, body]), start_ms: (from / perSecond) * 1000, length_ms: (body.length / perSecond) * 1000 };
		}
	};
}

// -------------------------------------------------- MP4, M4A and QuickTime

interface Box {
	type: string;
	from: number;
	to: number;
}

function boxes(bytes: Uint8Array, from: number, to: number): Box[] {
	const out: Box[] = [];
	const data = view(bytes);
	while (from + 8 <= to) {
		let size = data.getUint32(from);
		let head = 8;
		if (size === 1) {
			size = data.getUint32(from + 8) * 2 ** 32 + data.getUint32(from + 12);
			head = 16;
		}
		if (size === 0) size = to - from;
		if (size < head) break;
		out.push({ type: text(bytes, from + 4), from: from + head, to: Math.min(to, from + size) });
		from += size;
	}
	return out;
}

/** Follows a path such as mdia/minf/stbl and returns the last box. */
function within(bytes: Uint8Array, box: Box, path: string): Box | null {
	let here: Box | undefined = box;
	for (const type of path.split('/')) {
		here = boxes(bytes, here.from, here.to).find((child) => child.type === type);
		if (!here) return null;
	}
	return here;
}

const AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

async function openMp4(bytes: Bytes): Promise<Sound | null> {
	let at = 0;
	let moov: Uint8Array | null = null;
	while (at + 16 <= bytes.size && !moov) {
		const head = await bytes.read(at, at + 16);
		let size = view(head).getUint32(0);
		if (size === 1) size = view(head).getUint32(8) * 2 ** 32 + view(head).getUint32(12);
		if (size === 0) size = bytes.size - at;
		if (size < 8) return null;
		if (text(head, 4) === 'moov') moov = await bytes.read(at + 8, at + size);
		at += size;
	}
	if (!moov) return null;
	const file = moov;
	const data = view(file);
	const track = boxes(file, 0, file.length)
		.filter((box) => box.type === 'trak')
		.find((box) => {
			const handler = within(file, box, 'mdia/hdlr');
			return handler && text(file, handler.from + 8) === 'soun';
		});
	const media = track && within(file, track, 'mdia/mdhd');
	const table = track && within(file, track, 'mdia/minf/stbl');
	if (!track || !media || !table) return null;
	const timescale = data.getUint32(media.from + (file[media.from] === 1 ? 20 : 12));
	const part = (type: string) => boxes(file, table.from, table.to).find((box) => box.type === type);
	const [described, sizes, spread, times] = [part('stsd'), part('stsz'), part('stsc'), part('stts')];
	const places = part('stco') ?? part('co64');
	if (!described || !sizes || !spread || !times || !places || !timescale) return null;

	// The AAC settings sit in a small tagged structure inside the description.
	let config = -1;
	for (let i = described.from; i < described.to - 8; i++) {
		if (text(file, i) !== 'esds') continue;
		for (let j = i + 8; j < described.to - 4; j++) {
			if (file[j] !== 0x05) continue;
			let k = j + 1;
			while (file[k] & 0x80 && k < j + 4) k++;
			if (file[k] >= 2 && file[k] <= 64) {
				config = k + 1;
				break;
			}
		}
		break;
	}
	if (config < 0) return null;
	const profile = file[config] >> 3;
	const rateIndex = ((file[config] & 7) << 1) | (file[config + 1] >> 7);
	const channels = (file[config + 1] >> 3) & 15;
	// 2 is ordinary AAC. 5 and 29 are the high-efficiency kinds, which an ordinary header still opens.
	if (![2, 5, 29].includes(profile) || rateIndex >= AAC_RATES.length || channels < 1 || channels > 7) return null;

	const count = data.getUint32(sizes.from + 8);
	if (!count) return null;
	const fixed = data.getUint32(sizes.from + 4);
	const size = (i: number) => fixed || data.getUint32(sizes.from + 12 + i * 4);
	const wide = places.type === 'co64';
	const chunks = data.getUint32(places.from + 4);
	const chunkAt = (i: number) => (wide ? data.getUint32(places.from + 8 + i * 8) * 2 ** 32 + data.getUint32(places.from + 12 + i * 8) : data.getUint32(places.from + 8 + i * 4));
	const offsets = new Float64Array(count);
	const runs = data.getUint32(spread.from + 4);
	let sample = 0;
	for (let run = 0; run < runs; run++) {
		const first = data.getUint32(spread.from + 8 + run * 12) - 1;
		const each = data.getUint32(spread.from + 12 + run * 12);
		const last = run + 1 < runs ? data.getUint32(spread.from + 8 + (run + 1) * 12) - 1 : chunks;
		for (let chunk = first; chunk < last && sample < count; chunk++) {
			let offset = chunkAt(chunk);
			for (let i = 0; i < each && sample < count; i++) {
				offsets[sample] = offset;
				offset += size(sample);
				sample++;
			}
		}
	}
	if (sample < count) return null;
	const starts = new Float64Array(count + 1);
	let ticks = 0;
	let n = 0;
	for (let i = 0; i < data.getUint32(times.from + 4); i++) {
		const repeat = data.getUint32(times.from + 8 + i * 8);
		const delta = data.getUint32(times.from + 12 + i * 8);
		for (let j = 0; j < repeat && n < count; j++) {
			starts[n++] = ticks;
			ticks += delta;
		}
	}
	while (n <= count) starts[n++] = ticks;
	// Encoders put a little silence first, and an edit list tells players to skip it.
	const edits = within(file, track, 'edts/elst');
	const lead = edits && data.getUint32(edits.from + 4) === 1 && file[edits.from] === 0 ? Math.max(0, data.getInt32(edits.from + 12)) : 0;
	const ms = (tick: number) => ((tick - lead) / timescale) * 1000;
	const frameAt = (at_ms: number) => {
		const tick = (at_ms / 1000) * timescale + lead;
		let low = 0;
		let high = count;
		while (low < high) {
			const middle = (low + high) >> 1;
			if (starts[middle] <= tick) low = middle + 1;
			else high = middle;
		}
		return Math.max(0, low - 1);
	};
	// The header can only name ordinary AAC. Decoders find the high-efficiency part by themselves.
	const object = 2;
	return {
		kind: 'aac',
		duration_ms: Math.floor(ms(ticks)),
		async slice(from_ms, to_ms) {
			// Each frame of AAC leans on the one before, so begin two early.
			const first = Math.max(0, frameAt(from_ms) - 2);
			const last = Math.min(count, frameAt(to_ms) + 2);
			let low = Infinity;
			let high = 0;
			for (let i = first; i < last; i++) {
				low = Math.min(low, offsets[i]);
				high = Math.max(high, offsets[i] + size(i));
			}
			const raw = await bytes.read(low, high);
			const parts: Uint8Array[] = [];
			for (let i = first; i < last; i++) {
				const length = size(i) + 7;
				parts.push(
					new Uint8Array([
						0xff,
						0xf1,
						((object - 1) << 6) | (rateIndex << 2) | (channels >> 2),
						((channels & 3) << 6) | (length >> 11),
						(length >> 3) & 0xff,
						((length & 7) << 5) | 0x1f,
						0xfc
					]),
					raw.subarray(offsets[i] - low, offsets[i] - low + size(i))
				);
			}
			return { data: join(parts), start_ms: ms(starts[first]), length_ms: ((starts[last] - starts[first]) / timescale) * 1000 };
		}
	};
}

// -------------------------------------------------------------------- WebM

/** Reads one EBML number. Ids keep their marker bit and sizes lose it. */
function vint(bytes: Uint8Array, at: number, keep: boolean): { value: number; length: number; unknown: boolean } {
	const first = bytes[at];
	let length = 1;
	while (length <= 8 && !(first & (0x80 >> (length - 1)))) length++;
	if (length > 8) throw new Error('Not WebM');
	const mask = (0x80 >> (length - 1)) - 1;
	let value = keep ? first : first & mask;
	let ones = (first & mask) === mask;
	for (let i = 1; i < length; i++) {
		value = value * 256 + bytes[at + i];
		if (bytes[at + i] !== 0xff) ones = false;
	}
	return { value, length, unknown: !keep && ones };
}

const SEGMENT = 0x18538067;
const CLUSTER = 0x1f43b675;
const INFO = 0x1549a966;

/** What browsers record. Its clusters stand alone, so a stretch is the opening plus a few of them. */
async function openWebm(source: Bytes): Promise<Sound | null> {
	const bytes = await source.read(0, source.size);
	const data = view(bytes);
	let scale = 1000000;
	let headTo = 0;
	const clusters: { at: number; ms: number }[] = [];
	let last = 0;
	let at = 0;
	while (at + 2 < bytes.length) {
		const id = vint(bytes, at, true);
		const size = vint(bytes, at + id.length, false);
		const body = at + id.length + size.length;
		if (id.value === CLUSTER) {
			if (!headTo) headTo = at;
			clusters.push({ at, ms: 0 });
			at = body;
			continue;
		}
		if (id.value === SEGMENT || id.value === INFO) {
			at = body;
			continue;
		}
		if (size.unknown) return null;
		if (id.value === 0x2ad7b1) {
			scale = 0;
			for (let i = 0; i < size.value; i++) scale = scale * 256 + bytes[body + i];
		} else if (id.value === 0xe7 && clusters.length) {
			let time = 0;
			for (let i = 0; i < size.value; i++) time = time * 256 + bytes[body + i];
			clusters[clusters.length - 1].ms = (time * scale) / 1000000;
		} else if ((id.value === 0xa3 || id.value === 0xa0) && clusters.length) {
			let block = body;
			if (id.value === 0xa0) {
				const inner = vint(bytes, block, true);
				if (inner.value !== 0xa1) {
					at = body + size.value;
					continue;
				}
				block += inner.length + vint(bytes, block + inner.length, false).length;
			}
			const track = vint(bytes, block, false);
			last = Math.max(last, clusters[clusters.length - 1].ms + (data.getInt16(block + track.length) * scale) / 1000000);
		}
		at = body + size.value;
	}
	if (!clusters.length || !headTo) return null;
	const head = bytes.slice(0, headTo);
	return {
		kind: 'webm',
		duration_ms: Math.floor(last + 20),
		async slice(from_ms, to_ms) {
			let first = clusters.findLastIndex((cluster) => cluster.ms <= from_ms);
			if (first < 0) first = 0;
			let end = clusters.findIndex((cluster) => cluster.ms >= to_ms);
			if (end < 0) end = clusters.length;
			const until = end < clusters.length ? clusters[end].at : bytes.length;
			return { data: join([head, bytes.subarray(clusters[first].at, until)]), start_ms: clusters[first].ms, length_ms: null };
		}
	};
}

// --------------------------------------------------------------------- MP3

const MP3_KBPS = {
	1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
	2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
} as const;
const MP3_RATES = [44100, 48000, 32000];

async function openMp3(source: Bytes): Promise<Sound | null> {
	const bytes = await source.read(0, source.size);
	let at = 0;
	if (text(bytes, 0, 3) === 'ID3') at = 10 + ((bytes[6] & 127) << 21) + ((bytes[7] & 127) << 14) + ((bytes[8] & 127) << 7) + (bytes[9] & 127);
	const offsets: number[] = [];
	let rate = 0;
	let perFrame = 0;
	while (at + 4 <= bytes.length) {
		const version = (bytes[at + 1] >> 3) & 3;
		const layer = (bytes[at + 1] >> 1) & 3;
		const kbps = bytes[at + 2] >> 4;
		const rateAt = (bytes[at + 2] >> 2) & 3;
		if (bytes[at] !== 0xff || (bytes[at + 1] & 0xe0) !== 0xe0 || version === 1 || layer !== 1 || kbps === 0 || kbps === 15 || rateAt === 3) {
			// Between frames, look ahead for the next one. Tags at the end land here too.
			at++;
			continue;
		}
		const first = version === 3;
		const hz = MP3_RATES[rateAt] / (first ? 1 : version === 2 ? 2 : 4);
		if (rate && hz !== rate) {
			at++;
			continue;
		}
		const size = Math.floor(((first ? 144 : 72) * MP3_KBPS[first ? 1 : 2][kbps] * 1000) / hz) + ((bytes[at + 2] >> 1) & 1);
		// The first frame may hold only facts about the file, and no sound.
		if (!offsets.length && !rate && /Xing|Info/.test(text(bytes, at + 4, 40))) {
			rate = hz;
			perFrame = first ? 1152 : 576;
			at += size;
			continue;
		}
		rate = hz;
		perFrame = first ? 1152 : 576;
		offsets.push(at);
		at += size;
	}
	if (offsets.length < 2) return null;
	const each = (perFrame / rate) * 1000;
	return {
		kind: 'mp3',
		duration_ms: Math.floor(offsets.length * each),
		async slice(from_ms, to_ms) {
			// A frame can borrow bits from the few before it.
			const first = Math.max(0, Math.floor(from_ms / each) - 4);
			const last = Math.min(offsets.length, Math.ceil(to_ms / each) + 1);
			return {
				data: bytes.slice(offsets[first], last < offsets.length ? offsets[last] : bytes.length),
				start_ms: first * each,
				length_ms: (last - first) * each
			};
		}
	};
}
