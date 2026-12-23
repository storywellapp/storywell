/**
 * Search by meaning, the arithmetic. A model turns a text into a list of numbers,
 * and texts about the same thing get lists that point the same way. Only the
 * first 256 numbers are kept, one byte each. The model is made for being cut
 * short like this.
 */
export const NUMBERS = 256;
/** Letters of one page, one record or one minute of talk that are read. */
export const LONGEST_TEXT = 3000;
/** Rows whose codes are packed together. The same number is in migrations/0013_meaning.sql. */
export const PACK = 1024;

export type Scope = 'record' | 'file' | 'cue' | 'picture';

/** The forms the model was trained with. Change them, and everything has to be read again. */
export const asQuestion = (words: string) => `task: search result | query: ${words}`;
export const asText = (title: string, words: string) => `title: ${title.trim() || 'none'} | text: ${words.trim().slice(0, LONGEST_TEXT)}`;

/** The first 256 numbers, each as a whole number from -127 to 127. */
export function toBytes(values: ArrayLike<number>): Int8Array {
	let most = 0;
	for (let i = 0; i < NUMBERS; i++) most = Math.max(most, Math.abs(values[i]));
	if (values.length < NUMBERS || !Number.isFinite(most) || most === 0) throw new Error('These are not the numbers of a text.');
	return Int8Array.from({ length: NUMBERS }, (_, i) => Math.round((values[i] / most) * 127));
}

const hexOf = (bytes: Uint8Array) => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('hex');
export const toHex = (bytes: Int8Array) => hexOf(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
export function fromHex(hex: string): Int8Array {
	const bytes = Buffer.from(hex, 'hex');
	return new Int8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

/** One bit for each number: above zero or not. */
export function codeOf(bytes: Int8Array): string {
	const code = new Uint8Array(NUMBERS / 8);
	for (let i = 0; i < NUMBERS; i++) if (bytes[i] > 0) code[i >> 3] |= 1 << (i & 7);
	return hexOf(code);
}

/** How alike two texts are, up to 1. */
export function closeness(a: Int8Array, b: Int8Array): number {
	let both = 0;
	let one = 0;
	let other = 0;
	for (let i = 0; i < NUMBERS; i++) {
		both += a[i] * b[i];
		one += a[i] * a[i];
		other += b[i] * b[i];
	}
	return one && other ? both / Math.sqrt(one * other) : 0;
}

function bitsSet(word: number): number {
	word -= (word >>> 1) & 0x55555555;
	word = (word & 0x33333333) + ((word >>> 2) & 0x33333333);
	return Math.imul((word + (word >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

export interface Order {
	/** Row numbers, the most alike first. */
	ids: Uint32Array;
	/** How many bits a text usually has in common with this question, and how much that varies. */
	usual: number;
	spread: number;
}

/**
 * Puts every row in order by how many bits of its code differ from the question's.
 * Each pack is a run of 72 letters: the row's number, then its code. Eight steps
 * a row, so 20,000 rows take about a millisecond.
 */
export function putInOrder(packs: string[], question: Int8Array): Order {
	const words = new Uint32Array(Uint8Array.from(Buffer.from(codeOf(question), 'hex')).buffer);
	const rows = packs.reduce((sum, codes) => sum + Math.floor(codes.length / 72), 0);
	const found = new Uint32Array(rows);
	const apart = new Uint16Array(rows);
	const counts = new Uint32Array(NUMBERS + 2);
	let row = 0;
	let sum = 0;
	let squares = 0;
	for (const codes of packs) {
		const bytes = Uint8Array.from(Buffer.from(codes, 'hex'));
		const all = new Uint32Array(bytes.buffer, 0, bytes.length >> 2);
		for (let at = 0; at + 9 <= all.length; at += 9) {
			let differ = 0;
			for (let i = 0; i < 8; i++) differ += bitsSet(all[at + 1 + i] ^ words[i]);
			const start = at * 4;
			found[row] = ((bytes[start] << 24) | (bytes[start + 1] << 16) | (bytes[start + 2] << 8) | bytes[start + 3]) >>> 0;
			apart[row++] = differ;
			counts[differ + 1]++;
			sum += differ;
			squares += differ * differ;
		}
	}
	for (let i = 1; i < counts.length; i++) counts[i] += counts[i - 1];
	const ids = new Uint32Array(rows);
	for (let i = 0; i < rows; i++) ids[counts[apart[i]]++] = found[i];
	const usual = rows ? sum / rows : 0;
	return { ids, usual, spread: rows ? Math.sqrt(Math.max(0, squares / rows - usual * usual)) : 0 };
}
