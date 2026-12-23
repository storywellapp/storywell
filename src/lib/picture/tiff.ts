/**
 * Reads the first page of a TIFF, the format most scanners save and most browsers
 * cannot show. It goes strip by strip and keeps only a smaller copy, so a large
 * scan needs little more memory than its own file.
 *
 * It reads black and white, gray, palette, RGB and CMYK, up to 16 bits a color,
 * in strips or tiles, plain or packed as a fax, with LZW, Deflate, PackBits or
 * JPEG. Anything else throws, and then the file is kept without a web copy.
 */
import { unzlibSync } from 'fflate';
import { unpackFax } from './fax.ts';
import { toWebColors } from './profile.ts';
import { Smaller, turned, type Small } from './smaller.ts';

/** Opens a JPEG, four bytes to a dot. The browser does this part. */
export type OpenJpeg = (bytes: Uint8Array<ArrayBuffer>) => Promise<{ width: number; height: number; data: Uint8ClampedArray }>;

/** About 30,000 by 40,000. Larger ones would keep a computer busy for minutes. */
const MOST_DOTS = 1_200_000_000;
const SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
const FAX = [2, 3, 4];
const JPEG = [6, 7];

const cannot = (what: string) => new Error(`This TIFF cannot be read here: ${what}`);

export async function readTiff(bytes: Uint8Array<ArrayBuffer>, longSide: number, openJpeg: OpenJpeg): Promise<Small> {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const little = view.getUint16(0) === 0x4949;
	const entries = new Map<number, { type: number; count: number; at: number }>();
	const first = view.getUint32(4, little);
	for (let i = 0; i < view.getUint16(first, little); i++) {
		const entry = first + 2 + i * 12;
		const type = view.getUint16(entry + 2, little);
		const count = view.getUint32(entry + 4, little);
		entries.set(view.getUint16(entry, little), { type, count, at: SIZES[type] * count > 4 ? view.getUint32(entry + 8, little) : entry + 8 });
	}
	const numbers = (tag: number): number[] => {
		const entry = entries.get(tag);
		if (!entry || ![1, 3, 4].includes(entry.type) || entry.count > bytes.length) return [];
		const size = SIZES[entry.type];
		return Array.from({ length: entry.count }, (_, i) => {
			const at = entry.at + i * size;
			return size === 1 ? view.getUint8(at) : size === 2 ? view.getUint16(at, little) : view.getUint32(at, little);
		});
	};
	const number = (tag: number, otherwise = 0) => numbers(tag)[0] ?? otherwise;
	const block = (tag: number) => {
		const entry = entries.get(tag);
		return entry ? bytes.subarray(entry.at, entry.at + entry.count) : new Uint8Array(0);
	};

	const width = number(256);
	const height = number(257);
	if (!width || !height || width * height > MOST_DOTS) throw cannot('its size');
	const packing = number(259, 1);
	const jpeg = JPEG.includes(packing);
	// A camera's raw file begins with a small copy of the photograph, which is not the photograph.
	if (jpeg && number(254) & 1) throw cannot('a small copy');
	const samples = number(277, 1);
	const bits = number(258, 1);
	const kind = number(262, FAX.includes(packing) ? 0 : 1);
	if (number(339, 1) !== 1 || bits > 16 || numbers(258).some((each) => each !== bits)) throw cannot('how it writes numbers');
	if (kind === 5 && (number(332, 1) !== 1 || jpeg)) throw cannot('its inks');

	// The old way of keeping a JPEG in a TIFF: only a file that holds it in one piece can be read.
	const piece = packing === 6 ? number(513) : 0;
	if (packing === 6 && !piece) throw cannot('its JPEG');
	const tiled = entries.has(322) && !piece;
	const across = tiled ? number(322) : width;
	const down = tiled ? number(323) : piece ? height : Math.min(height, number(278, height));
	const offsets = numbers(tiled ? 324 : 273);
	const lengths = numbers(tiled ? 325 : 279);
	if (!across || !down) throw cannot('its tiles');
	const inRow = Math.ceil(width / across);
	const inColumn = Math.ceil(height / down);
	/** Some scanners keep all the red first, then all the green, then all the blue. */
	const planes = number(284, 1) === 2 ? samples : 1;
	const backwards = number(266, 1) === 2 && !jpeg;
	const compares = (number(292) & 1) === 1;
	const difference = number(317, 1) === 2;
	if (![1, 2].includes(number(317, 1)) || (difference && bits !== 8 && bits !== 16)) throw cannot('its predictor');

	/** The colors of a dot that lie together in one strip. */
	const together = samples / planes;
	const rowBytes = Math.ceil((across * together * bits) / 8);
	/** How many dots of a fax made sense. */
	let readable = 0;
	const unpacked = (index: number, rows: number): Uint8Array => {
		const start = offsets[index];
		if (start === undefined || start >= bytes.length) throw cannot('part of it is missing');
		let from = bytes.subarray(start, start + (lengths[index] ?? (offsets[index + 1] ?? bytes.length) - start));
		if (backwards) from = from.map((byte) => (((byte * 0x0802) & 0x22110) | ((byte * 0x8020) & 0x88440)) * 0x10101 >> 16);
		if (packing === 1) return from;
		if (packing === 5) return unpackLzw(from, rowBytes * rows);
		if (packing === 8 || packing === 32946) return unzlibSync(from);
		if (packing === 32773) return unpackBits(from, rowBytes * rows);
		if (FAX.includes(packing) && bits === 1 && together === 1) {
			const page = unpackFax(from, { packing, compares, width: across, height: rows });
			readable += Math.min(page.rows, rows) * across;
			return page.data;
		}
		throw cannot(`packed in way ${packing}`);
	};

	/** The JPEG parts of a file share one set of tables, kept apart from them. This gives what a plain strip would hold. */
	const fromJpeg = async (index: number, rows: number): Promise<Uint8Array> => {
		const stream = piece ? bytes.subarray(piece, piece + number(514, bytes.length)) : bytes.subarray(offsets[index], offsets[index] + lengths[index]);
		const tables = piece ? new Uint8Array(0) : block(347);
		// Says whether three colors are red, green and blue (0) or brightness and two tints (1).
		const note = samples === 3 ? [0xff, 0xee, 0, 14, 0x41, 0x64, 0x6f, 0x62, 0x65, 0, 100, 0, 0, 0, 0, kind === 2 ? 0 : 1] : [];
		const opened = await openJpeg(joined([[0xff, 0xd8], note, tables.subarray(2, Math.max(2, tables.length - 2)), stream.subarray(2)]));
		const out = new Uint8Array(across * rows * samples);
		for (let y = 0; y < Math.min(rows, opened.height); y++) {
			for (let x = 0; x < Math.min(across, opened.width); x++) {
				for (let s = 0; s < samples; s++) out[(y * across + x) * samples + s] = opened.data[(y * opened.width + x) * 4 + s];
			}
		}
		return out;
	};
	if (jpeg && (bits !== 8 || planes > 1 || (samples !== 1 && samples !== 3))) throw cannot('its JPEG');

	const rgb = painter();
	const line = new Uint8Array(width * samples);
	const smaller = new Smaller(width, height, longSide);
	for (let top = 0, band = 0; top < height; top += down, band++) {
		const rows = Math.min(down, height - top);
		const parts: Uint8Array[] = [];
		for (let plane = 0; plane < planes; plane++) {
			for (let i = 0; i < inRow; i++) {
				const index = (plane * inColumn + band) * inRow + i;
				const part = await (jpeg ? fromJpeg : unpacked)(index, tiled ? down : rows);
				if (difference && !jpeg) undoDifference(part, rowBytes, together, bits, little);
				parts.push(part);
			}
		}
		for (let y = 0; y < rows; y++) {
			parts.forEach((part, i) => spread(part, y * rowBytes, (i % inRow) * across, Math.floor(i / inRow)));
			smaller.add(rgb());
		}
	}
	if (FAX.includes(packing) && readable < (width * height) / 2) throw cannot('it is damaged');

	if (samples >= 3 || kind === 3) toWebColors(smaller.small.pixels, block(34675));
	return turned(smaller.small, number(274, 1));

	/** Puts one row of one part in its place in the line, eight bits to a color. */
	function spread(part: Uint8Array, at: number, x: number, plane: number) {
		const count = Math.min(across, width - x) * together;
		const start = x * samples + plane;
		// The colors of a dot lie side by side in the line, wherever they came from.
		const step = planes > 1 ? samples : 1;
		if (bits === 8) {
			for (let i = 0; i < count; i++) line[start + i * step] = part[at + i];
		} else if (bits === 16) {
			const high = little ? 1 : 0;
			for (let i = 0; i < count; i++) line[start + i * step] = part[at + i * 2 + high];
		} else {
			const most = (1 << bits) - 1;
			const scale = kind === 3 ? 1 : 255 / most;
			for (let i = 0; i < count; i++) {
				const bit = i * bits;
				const byte = at + (bit >> 3);
				const value = (((part[byte] << 16) | (part[byte + 1] << 8) | part[byte + 2]) >> (24 - bits - (bit & 7))) & most;
				line[start + i * step] = value * scale;
			}
		}
	}

	/** Makes red, green and blue of the line, whatever it holds. */
	function painter(): () => Uint8ClampedArray {
		const row = new Uint8ClampedArray(width * 3);
		const least = kind === 2 || kind === 6 ? 3 : kind === 5 ? 4 : 1;
		if (samples < least || (kind === 6 && !jpeg)) throw cannot('its colors');
		// See-through where the file says so: onto white, like paper.
		const clear = numbers(338)[0] === 1 && samples > least;
		const each = (paint: (from: number, to: number) => void) => () => {
			for (let x = 0; x < width; x++) {
				paint(x * samples, x * 3);
				if (clear) for (let i = 0; i < 3; i++) row[x * 3 + i] += 255 - line[x * samples + least];
			}
			return row;
		};
		if (kind === 0 || kind === 1) {
			const flip = kind === 0 ? 255 : 0;
			return each((from, to) => (row[to] = row[to + 1] = row[to + 2] = line[from] ^ flip));
		}
		if (kind === 2 || kind === 6) {
			return each((from, to) => {
				row[to] = line[from];
				row[to + 1] = line[from + 1];
				row[to + 2] = line[from + 2];
			});
		}
		if (kind === 3 && bits <= 8) {
			const map = numbers(320);
			const colors = 1 << bits;
			if (map.length < colors * 3) throw cannot('its palette');
			// Some programs write 0 to 255 where the standard says 0 to 65535.
			const scale = map.some((value) => value > 255) ? 257 : 1;
			return each((from, to) => {
				for (let i = 0; i < 3; i++) row[to + i] = map[line[from] + i * colors] / scale;
			});
		}
		if (kind === 5) return each((from, to) => inkToWeb(line, from, row, to));
		throw cannot(`colors of kind ${kind}`);
	}
}

function joined(parts: ArrayLike<number>[]) {
	const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
	let end = 0;
	for (const part of parts) {
		out.set(part, end);
		end += part.length;
	}
	return out;
}

/**
 * What cyan, magenta, yellow and black look like on coated paper, as a formula.
 * It comes from PDF.js by Mozilla (Apache License 2.0), which fitted it to the
 * usual American printing profile.
 */
function inkToWeb(from: Uint8Array, at: number, out: Uint8ClampedArray, to: number) {
	const c = from[at] / 255;
	const m = from[at + 1] / 255;
	const y = from[at + 2] / 255;
	const k = from[at + 3] / 255;
	out[to] =
		255 +
		c * (-4.387332384609988 * c + 54.48615194189176 * m + 18.82290502165302 * y + 212.25662451639585 * k - 285.2331026137004) +
		m * (1.7149763477362134 * m - 5.6096736904047315 * y - 17.873870861415444 * k - 5.497006427196366) +
		y * (-2.5217340131683033 * y - 21.248923337353073 * k + 17.5119270841813) +
		k * (-21.86122147463605 * k - 189.48180835922747);
	out[to + 1] =
		255 +
		c * (8.841041422036149 * c + 60.118027045597366 * m + 6.871425592049007 * y + 31.159100130055922 * k - 79.2970844816548) +
		m * (-15.310361306967817 * m + 17.575251261109482 * y + 131.35250912493976 * k - 190.9453302588951) +
		y * (4.444339102852739 * y + 9.8632861493405 * k - 24.86741582555878) +
		k * (-20.737325471181034 * k - 187.80453709719578);
	out[to + 2] =
		255 +
		c * (0.8842522430003296 * c + 8.078677503112928 * m + 30.89978309703729 * y - 0.23883238689178934 * k - 14.183576799673286) +
		m * (10.49593273432072 * m + 63.02378494754052 * y + 50.606957656360734 * k - 112.23884253719248) +
		y * (0.03296041114873217 * y + 115.60384449646641 * k - 193.58209356861505) +
		k * (-22.33816807309886 * k - 180.12613974708367);
}

/** LZW as TIFF writes it. Each new word is the last one and the letter after it, which already stand side by side in what has been unpacked. */
function unpackLzw(from: Uint8Array, size: number): Uint8Array {
	const CLEAR = 256;
	const END = 257;
	const out = new Uint8Array(size);
	const starts = new Uint32Array(4097);
	const lengths = new Uint32Array(4097);
	let next = END + 1;
	let wide = 9;
	let at = 0;
	let last = 0;
	let lastLength = 0;
	for (let bit = 0; at < size && bit + wide <= from.length * 8; ) {
		const byte = bit >> 3;
		const code = (((from[byte] << 16) | (from[byte + 1] << 8) | from[byte + 2]) >> (24 - wide - (bit & 7))) & ((1 << wide) - 1);
		bit += wide;
		if (code === END) break;
		if (code === CLEAR) {
			next = END + 1;
			wide = 9;
			lastLength = 0;
			continue;
		}
		if (lastLength && next <= 4096) {
			starts[next] = last;
			lengths[next++] = lastLength + 1;
		}
		const here = at;
		if (code < CLEAR) out[at++] = code;
		else {
			if (code >= next) throw cannot('it is damaged');
			for (let letter = starts[code], left = lengths[code]; left > 0; left--) out[at++] = out[letter++];
		}
		last = here;
		lastLength = at - here;
		wide = next >= 2047 ? 12 : next >= 1023 ? 11 : next >= 511 ? 10 : 9;
	}
	return out;
}

function unpackBits(from: Uint8Array, size: number): Uint8Array {
	const out = new Uint8Array(size);
	for (let at = 0, to = 0; at < from.length && to < size; ) {
		const head = from[at++];
		if (head < 128) {
			out.set(from.subarray(at, at + Math.min(head + 1, size - to)), to);
			at += head + 1;
			to += head + 1;
		} else if (head > 128) {
			out.fill(from[at++], to, to + 257 - head);
			to += 257 - head;
		}
	}
	return out;
}

/** Undoes a trick that packs better: each number was written as the difference from the one before it. */
function undoDifference(part: Uint8Array, rowBytes: number, together: number, bits: number, little: boolean) {
	const step = together * (bits / 8);
	for (let row = 0; row < part.length; row += rowBytes) {
		const end = Math.min(part.length, row + rowBytes);
		if (bits === 8) for (let at = row + step; at < end; at++) part[at] += part[at - step];
		else {
			const [low, high] = little ? [0, 1] : [1, 0];
			for (let at = row + step; at + 1 < end; at += 2) {
				const sum = part[at + low] + part[at - step + low];
				part[at + high] += part[at - step + high] + (sum >> 8);
				part[at + low] = sum;
			}
		}
	}
}
