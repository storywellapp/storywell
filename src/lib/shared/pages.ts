import type { ReadBytes } from './photo.ts';

/**
 * One item can be made of several scans: twelve photographs of one letter, or a
 * PDF and its envelope. Pages are numbered straight through all of its files, so
 * "page 7" means the same thing in search, in a citation and on the item page.
 */

/** The long side of the copies made for the web, in pixels. */
export const WEB_SIZE = 2000;

export interface PagedFile {
	id: string;
	pages: number | null;
}

export interface NumberedPage {
	/** Counted through the whole item, from 1. */
	number: number;
	fileId: string;
	/** Counted within its own file, from 1. */
	page: number;
}

const length = (file: PagedFile) => Math.max(1, file.pages ?? 1);

/** How many pages come before each file. `files` must be in their order. */
export function pagesBefore(files: PagedFile[]): Map<string, number> {
	const before = new Map<string, number>();
	let count = 0;
	for (const file of files) {
		before.set(file.id, count);
		count += length(file);
	}
	return before;
}

export function numberPages(files: PagedFile[]): NumberedPage[] {
	const out: NumberedPage[] = [];
	for (const file of files) {
		for (let page = 1; page <= length(file); page++) out.push({ number: out.length + 1, fileId: file.id, page });
	}
	return out;
}

/** Scanners number their files, so "page 2" must come before "page 10". */
export const byFileName = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });

/** What a page says about where its words came from. */
export function wordsNote(source: string, checked: boolean): string {
	if (source === 'machine' && !checked) return 'These words were read by software and may contain mistakes. The original is the record.';
	if (source === 'machine') return 'These words were read by software, and a steward has checked them against the original.';
	if (source === 'typed') return 'These words were typed out by a person looking at the original.';
	return 'These words were taken from the original file, so they can contain errors. The original is the record.';
}

/**
 * How many pages a TIFF holds. Some scanners put a whole ledger into one file.
 * Small copies and masks that software keeps beside a page are not counted.
 * Anything that is not a TIFF holds one.
 */
export async function tiffPages(read: ReadBytes): Promise<number> {
	const view = async (offset: number, length: number) => {
		const bytes = await read(offset, length);
		return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	};
	let pages = 0;
	try {
		const head = await view(0, 8);
		const little = head.getUint16(0) === 0x4949;
		if ((!little && head.getUint16(0) !== 0x4d4d) || head.getUint16(2, little) !== 42) return 1;
		let offset = head.getUint32(4, little);
		for (let turn = 0; offset && turn < 2000; turn++) {
			const count = (await view(offset, 2)).getUint16(0, little);
			const entries = await view(offset + 2, count * 12 + 4);
			let beside = false;
			for (let i = 0; i < count; i++) {
				if (entries.getUint16(i * 12, little) === 254) beside = (entries.getUint32(i * 12 + 8, little) & 5) !== 0;
			}
			if (!beside) pages++;
			offset = entries.getUint32(count * 12, little);
		}
	} catch {
		// The file breaks off. What was counted so far stands.
	}
	return Math.max(1, pages);
}
