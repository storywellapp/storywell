/**
 * Reads dBase and FoxPro tables, which older catalog programs write. The table
 * is one file, and its long texts are kept in a second file beside it, ending
 * in .dbt or .fpt. The layout has been public since the 1980s:
 * https://www.dbase.com/Knowledgebase/INT/db7_file_fmt.htm
 */
import type { Table } from './tables.ts';

const MOST_CELLS = 5_000_000;
const LONGEST_TEXT = 1024 * 1024;

const DOS_437 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0';
const DOS_850 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´\u00ad±‗¾¶§÷¸°¨·¹³²■\u00a0';

function lettersFor(mark: number): (bytes: Uint8Array) => string {
	const dos = [0x01, 0x64].includes(mark) ? DOS_437 : [0x02, 0x66].includes(mark) ? DOS_850 : null;
	if (dos) return (bytes) => Array.from(bytes, (byte) => (byte < 128 ? String.fromCharCode(byte) : dos[byte - 128])).join('');
	const central = mark === 0xc8 ? new TextDecoder('windows-1250') : new TextDecoder('windows-1252');
	const strict = new TextDecoder('utf-8', { fatal: true });
	// Newer programs write UTF-8 without saying so. Windows text with an accent is almost never good UTF-8 by chance.
	return (bytes) => {
		try {
			return strict.decode(bytes);
		} catch {
			return central.decode(bytes);
		}
	};
}

export const isDbf = (bytes: Uint8Array) =>
	bytes.length > 65 && [0x02, 0x03, 0x04, 0x05, 0x30, 0x31, 0x32, 0x43, 0x83, 0x8b, 0x8e, 0xcb, 0xf5, 0xfb].includes(bytes[0]) && bytes[2] >= 1 && bytes[2] <= 12 && bytes[3] >= 1 && bytes[3] <= 31;

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** Finds a long text by its number in the file beside the table. */
function memoReader(memo: Uint8Array | null, foxpro: boolean, letters: (bytes: Uint8Array) => string): (block: number) => string {
	if (!memo || memo.length < 512) return () => '';
	const view = viewOf(memo);
	const size = foxpro ? view.getUint16(6) || 64 : view.getUint16(20, true) || 512;
	return (block) => {
		const at = block * size;
		if (!(block > 0) || at + 8 > memo.length) return '';
		if (foxpro) {
			// 1 is text. 0 is a picture, which is not words.
			if (view.getUint32(at) !== 1) return '';
			return letters(memo.subarray(at + 8, at + 8 + Math.min(LONGEST_TEXT, view.getUint32(at + 4))));
		}
		if (view.getUint32(at, true) === 0x0008ffff) return letters(memo.subarray(at + 8, at + Math.max(8, Math.min(LONGEST_TEXT, view.getUint32(at + 4, true)))));
		const stop = memo.subarray(at, at + LONGEST_TEXT).indexOf(0x1a);
		return letters(memo.subarray(at, stop === -1 ? Math.min(memo.length, at + LONGEST_TEXT) : at + stop));
	};
}

export interface DbfTable extends Table {
	removed: number;
	/** Columns whose words are in the second file, which was not there. */
	missing: string[];
}

export function readDbf(bytes: Uint8Array, name: string, memo: { bytes: Uint8Array; foxpro: boolean } | null): DbfTable {
	const damaged = new Error('This database file is damaged or was cut short. Export it again, and choose the new file.');
	const view = viewOf(bytes);
	const count = view.getUint32(4, true);
	const start = view.getUint16(8, true);
	const width = view.getUint16(10, true);
	if (start < 65 || start > bytes.length || width < 2) throw damaged;
	const letters = lettersFor(bytes[29]);
	const fields: { name: string; type: string; at: number; length: number }[] = [];
	let at = 1;
	for (let spot = 32; spot + 32 <= start && bytes[spot] !== 0x0d; spot += 32) {
		const end = bytes.subarray(spot, spot + 11).indexOf(0);
		const type = String.fromCharCode(bytes[spot + 11]);
		// Long columns of letters keep the rest of their length in the place meant for decimals.
		const length = bytes[spot + 16] + (type === 'C' ? bytes[spot + 17] * 256 : 0);
		fields.push({ name: letters(bytes.subarray(spot, spot + (end === -1 ? 11 : end))).trim(), type, at, length });
		at += length;
	}
	if (fields.length === 0 || at > width) throw damaged;
	const held = Math.min(count, Math.floor((bytes.length - start) / width));
	// Fewer rows than the file promises means the end is gone.
	if (held < count) throw damaged;
	if (held * fields.length > MOST_CELLS) throw new Error('This database file holds more than can be read at once. Export it in smaller parts.');
	const long = memoReader(memo?.bytes ?? null, memo?.foxpro ?? false, letters);
	const missing = new Set<string>();
	const records: string[][] = [fields.map((field) => field.name)];
	let removed = 0;
	for (let row = 0; row < held; row++) {
		const from = start + row * width;
		// A star marks a record that somebody deleted and the program has not cleared away yet.
		if (bytes[from] === 0x2a) {
			removed++;
			continue;
		}
		records.push(
			fields.map((field) => {
				const part = bytes.subarray(from + field.at, from + field.at + field.length);
				if (field.type === 'I' && field.length === 4) return String(view.getInt32(from + field.at, true));
				if (field.type === 'Y' && field.length === 8) return String(Number(view.getBigInt64(from + field.at, true)) / 10000);
				if (field.type === 'B' && field.length === 8) return String(view.getFloat64(from + field.at, true));
				if (field.type === 'T' && field.length === 8) {
					const day = view.getUint32(from + field.at, true);
					return day > 1_721_425 && day < 5_373_485 ? new Date((day - 2_440_588) * 86_400_000).toISOString().slice(0, 10) : '';
				}
				if (field.type === 'M' || field.type === 'G' || field.type === 'P') {
					const block = field.length === 4 ? view.getUint32(from + field.at, true) : Number(letters(part).trim()) || 0;
					if (block && field.type === 'M' && !memo) missing.add(field.name);
					return field.type === 'M' ? long(block) : '';
				}
				if (field.type === '0') return '';
				const words = letters(part).replace(/\0+$/, '').trim();
				if (field.type === 'D') return /^\d{8}$/.test(words) ? `${words.slice(0, 4)}-${words.slice(4, 6)}-${words.slice(6)}` : '';
				if (field.type === 'L') return /^[ty]$/i.test(words) ? 'Yes' : /^[fn]$/i.test(words) ? 'No' : '';
				// A column of numbers that nobody filled in is often written as nought.
				return (field.type === 'N' || field.type === 'F') && Number(words) === 0 ? '' : words;
			})
		);
	}
	return { name, records, removed, missing: [...missing] };
}
