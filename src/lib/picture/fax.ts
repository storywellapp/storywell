/**
 * Unpacks black-and-white pages the way fax machines pack them, which is how
 * most office scanners save papers. Written from the published standards: ITU-T
 * T.4 (Group 3, along the row or by comparing with the row above) and T.6
 * (Group 4, always by comparing).
 */

/** How long each run of one color is, and the bits that say so: 0 to 63, then 64, 128 and on to 1728. */
const WHITE =
	'00110101 000111 0111 1000 1011 1100 1110 1111 10011 10100 00111 01000 001000 000011 110100 110101 101010 101011 0100111 0001100 0001000 0010111 0000011 0000100 0101000 0101011 0010011 0100100 0011000 00000010 00000011 00011010 ' +
	'00011011 00010010 00010011 00010100 00010101 00010110 00010111 00101000 00101001 00101010 00101011 00101100 00101101 00000100 00000101 00001010 00001011 01010010 01010011 01010100 01010101 00100100 00100101 01011000 01011001 01011010 01011011 01001010 01001011 00110010 00110011 00110100 ' +
	'11011 10010 010111 0110111 00110110 00110111 01100100 01100101 01101000 01100111 011001100 011001101 011010010 011010011 011010100 011010101 011010110 011010111 011011000 011011001 011011010 011011011 010011000 010011001 010011010 011000 010011011';
const BLACK =
	'0000110111 010 11 10 011 0011 0010 00011 000101 000100 0000100 0000101 0000111 00000100 00000111 000011000 0000010111 0000011000 0000001000 00001100111 00001101000 00001101100 00000110111 00000101000 00000010111 00000011000 000011001010 000011001011 000011001100 000011001101 000001101000 000001101001 ' +
	'000001101010 000001101011 000011010010 000011010011 000011010100 000011010101 000011010110 000011010111 000001101100 000001101101 000011011010 000011011011 000001010100 000001010101 000001010110 000001010111 000001100100 000001100101 000001010010 000001010011 000000100100 000000110111 000000111000 000000100111 000000101000 000001011000 000001011001 000000101011 000000101100 000001011010 000001100110 000001100111 ' +
	'0000001111 000011001000 000011001001 000001011011 000000110011 000000110100 000000110101 0000001101100 0000001101101 0000001001010 0000001001011 0000001001100 0000001001101 0000001110010 0000001110011 0000001110100 0000001110101 0000001110110 0000001110111 0000001010010 0000001010011 0000001010100 0000001010101 0000001011010 0000001011011 0000001100100 0000001100101';
/** 1792 to 2560, the same for both colors. */
const LONG = '00000001000 00000001100 00000001101 000000010010 000000010011 000000010100 000000010101 000000010110 000000010111 000000011100 000000011101 000000011110 000000011111';

const LONGEST = 13;

/** What the next 13 bits begin with: the run in the high bits and the length of its code in the low four. 0 is no code at all. */
function table(codes: string) {
	const out = new Uint16Array(1 << LONGEST);
	`${codes} ${LONG}`.split(' ').forEach((code, index) => {
		const run = index < 64 ? index : (index - 63) * 64;
		const from = parseInt(code, 2) << (LONGEST - code.length);
		out.fill((run << 4) | code.length, from, from + (1 << (LONGEST - code.length)));
	});
	return out;
}
let tables: Uint16Array[] | undefined;

export interface FaxOptions {
	/** The number TIFF gives it: 2 for rows without marks between them, 3 for Group 3, 4 for Group 4. */
	packing: number;
	/** Group 3 whose rows may be told apart from the row above. */
	compares?: boolean;
	width: number;
	height: number;
}

/**
 * Gives one bit for each dot, 1 for black, each row starting on a new byte.
 * `rows` is how many could be read. A damaged page keeps the rows before the damage.
 */
export function unpackFax(from: Uint8Array, { packing, compares = false, width, height }: FaxOptions): { data: Uint8Array; rows: number } {
	const [white, black] = (tables ??= [table(WHITE), table(BLACK)]);
	const rowBytes = Math.ceil(width / 8);
	const data = new Uint8Array(rowBytes * height);
	const end = from.length * 8;
	let at = 0;

	const peek = (bits: number) => {
		const byte = at >> 3;
		return (((from[byte] << 16) | (from[byte + 1] << 8) | from[byte + 2]) >> (24 - bits - (at & 7))) & ((1 << bits) - 1);
	};
	/** The length of the next run, or -1 when the bits make no sense. */
	const run = (color: number) => {
		const codes = color ? black : white;
		for (let total = 0; ; ) {
			const found = codes[peek(LONGEST)];
			if (!found) return -1;
			at += found & 15;
			total += found >> 4;
			if (found >> 4 < 64) return total;
			if (total > width) return -1;
		}
	};
	/** Goes past the mark between two rows: at least eleven zeros and a one. */
	const mark = () => {
		if (at >= end || peek(11)) return false;
		while (at < end && !peek(1)) at++;
		at++;
		return at <= end;
	};

	// Where the color changes along a row. Rows start white, so black begins at the even ones.
	let above = new Int32Array(width + 6).fill(width);
	let here = new Int32Array(width + 6);

	const alongTheRow = () => {
		let changes = 0;
		for (let x = 0; x < width; ) {
			const length = run(changes & 1);
			if (length < 0) return -1;
			x = Math.min(width, x + length);
			here[changes++] = x;
			// Only a broken row says "nothing" twice over.
			if (changes > width + 2) return -1;
		}
		return changes;
	};

	const byComparing = () => {
		let changes = 0;
		let x = -1;
		let color = 0;
		let b = 0;
		while (x < width) {
			while (above[b] <= x && above[b] < width) b += 2;
			let step: number;
			if (peek(1)) (step = 0), (at += 1);
			else {
				const bits = peek(7);
				if (bits >> 4 === 3) (step = 1), (at += 3);
				else if (bits >> 4 === 2) (step = -1), (at += 3);
				else if (bits >> 4 === 1) {
					at += 3;
					const first = run(color);
					const second = first < 0 ? -1 : run(color ^ 1);
					if (second < 0 || changes > width) return -1;
					here[changes++] = x = Math.min(width, Math.max(0, x) + first);
					here[changes++] = x = Math.min(width, x + second);
					continue;
				} else if (bits >> 3 === 1) {
					at += 4;
					x = above[b + 1];
					continue;
				} else if (bits >> 1 === 3) (step = 2), (at += 6);
				else if (bits >> 1 === 2) (step = -2), (at += 6);
				else if (bits === 3) (step = 3), (at += 7);
				else if (bits === 2) (step = -3), (at += 7);
				else return -1;
			}
			const next = Math.min(width, above[b] + step);
			if (next < x || next < 0 || changes > width) return -1;
			here[changes++] = x = next;
			color ^= 1;
			b = b > 0 ? b - 1 : 1;
		}
		return changes;
	};

	let rows = 0;
	for (; rows < height && at < end; rows++) {
		let compared = packing === 4;
		if (packing === 2) at = (at + 7) & ~7;
		if (packing === 3 && mark()) {
			if (compares) (compared = !peek(1)), at++;
			// Two marks with nothing between them end the page.
			if (!peek(11) && peek(12) === 1) break;
		}
		let changes = compared ? byComparing() : alongTheRow();
		if (changes < 0 || at > end + 7) {
			if (packing !== 3) break;
			// Group 3 was made for bad telephone lines: repeat the row above and go on at the next mark.
			while (at < end && peek(12) !== 1) at++;
			if (at >= end) break;
			data.copyWithin(rows * rowBytes, (rows - 1) * rowBytes, rows * rowBytes);
			continue;
		}
		here.fill(width, changes, Math.min(here.length, changes + 4));
		for (let i = 0; i < changes; i += 2) blacken(data, rows * rowBytes * 8 + here[i], rows * rowBytes * 8 + here[i + 1]);
		[above, here] = [here, above];
	}
	return { data, rows };
}

/** Sets the bits from `start` up to `stop`. */
function blacken(data: Uint8Array, start: number, stop: number) {
	if (start >= stop) return;
	const first = Math.floor(start / 8);
	const last = Math.floor(stop / 8);
	const head = 0xff >> (start % 8);
	const tail = 0xff & ~(0xff >> (stop % 8));
	if (first === last) data[first] |= head & tail;
	else {
		data[first] |= head;
		data.fill(0xff, first + 1, last);
		if (tail) data[last] |= tail;
	}
}
