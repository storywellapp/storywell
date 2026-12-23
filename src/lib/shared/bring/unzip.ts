/**
 * Opens a ZIP without unpacking all of it. The list of what is inside comes
 * first, and each file is unpacked only when it is needed, and only up to the
 * size the ZIP gave for it. Used for workbooks, Word files and folders of
 * pictures. Nothing here is written to a disk, and names are cleaned of paths
 * that try to climb out of a folder.
 */
import { readerFor } from '../photo.ts';

export interface PackedFile {
	/** Folders and name, with plain slashes. */
	path: string;
	size: number;
	packed: number;
	method: number;
	/** Where its own header begins. */
	offset: number;
	locked: boolean;
}

export const MOST_FILES = 20_000;
const LONGEST_LIST = 32 * 1024 * 1024;
const BIG = 0xffffffff;

const NOT_A_ZIP = 'This ZIP file is damaged or was cut short. Make it again, and choose the new file.';

/** No drive letters, no starting slash, and no steps up. */
export const cleanPath = (path: string) =>
	path
		.replace(/[\u0000-\u001f\u007f]/g, '')
		.replaceAll('\\', '/')
		.replace(/^[a-z]:/i, '')
		.split('/')
		.filter((part) => part && part !== '.' && part !== '..')
		.join('/');

function nameOf(bytes: Uint8Array): string {
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch {
		return new TextDecoder('windows-1252').decode(bytes);
	}
}

export async function listZip(source: Blob): Promise<PackedFile[]> {
	const read = readerFor(source);
	const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const from = Math.max(0, source.size - 65557);
	const tail = viewOf(await read(from, 65557));
	let end = tail.byteLength - 22;
	while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
	if (end < 0) throw new Error(NOT_A_ZIP);
	let count = tail.getUint16(end + 10, true);
	let size = tail.getUint32(end + 12, true);
	let at = tail.getUint32(end + 16, true);
	if ((count === 0xffff || size === BIG || at === BIG) && end >= 20 && tail.getUint32(end - 20, true) === 0x07064b50) {
		const wide = viewOf(await read(Number(tail.getBigUint64(end - 12, true)), 56));
		if (wide.byteLength < 56 || wide.getUint32(0, true) !== 0x06064b50) throw new Error(NOT_A_ZIP);
		count = Number(wide.getBigUint64(32, true));
		size = Number(wide.getBigUint64(40, true));
		at = Number(wide.getBigUint64(48, true));
	}
	if (count > MOST_FILES) throw new Error(`This ZIP file holds more than ${MOST_FILES.toLocaleString('en-US')} files. Make it into smaller ones.`);
	if (size > LONGEST_LIST || at + size > source.size) throw new Error(NOT_A_ZIP);

	const bytes = await read(at, size);
	const list = viewOf(bytes);
	const files: PackedFile[] = [];
	const met = new Set<string>();
	for (let i = 0, spot = 0; i < count; i++) {
		if (spot + 46 > bytes.length || list.getUint32(spot, true) !== 0x02014b50) throw new Error(NOT_A_ZIP);
		const named = list.getUint16(spot + 28, true);
		const extra = list.getUint16(spot + 30, true);
		const next = spot + 46 + named + extra + list.getUint16(spot + 32, true);
		if (next > bytes.length) throw new Error(NOT_A_ZIP);
		let full = list.getUint32(spot + 24, true);
		let packed = list.getUint32(spot + 20, true);
		let offset = list.getUint32(spot + 42, true);
		// Sizes past 4 GB are written again, in the part kept for extras.
		for (let part = spot + 46 + named; part + 4 <= spot + 46 + named + extra; ) {
			const length = list.getUint16(part + 2, true);
			if (list.getUint16(part, true) === 1) {
				let value = part + 4;
				const wide = () => {
					if (value + 8 > part + 4 + length) throw new Error(NOT_A_ZIP);
					value += 8;
					return Number(list.getBigUint64(value - 8, true));
				};
				if (full === BIG) full = wide();
				if (packed === BIG) packed = wide();
				if (offset === BIG) offset = wide();
			}
			part += 4 + length;
		}
		const written = nameOf(bytes.subarray(spot + 46, spot + 46 + named));
		const path = cleanPath(written);
		if (path && !/[\\/]$/.test(written) && !met.has(path)) {
			met.add(path);
			files.push({ path, size: full, packed, method: list.getUint16(spot + 10, true), offset, locked: (list.getUint16(spot + 8, true) & 1) === 1 });
		}
		spot = next;
	}
	return files;
}

/** One file out of a ZIP. It is stopped the moment it grows past what the ZIP said, or past `most`. */
export async function unzipOne(source: Blob, file: PackedFile, most: number): Promise<Blob> {
	const name = file.path.split('/').pop();
	if (file.locked) throw new Error(`“${name}” has a password on it. Make the ZIP file again without a password.`);
	if (file.size > most) throw new Error(`“${name}” is too large to open from a ZIP file. Unzip it first, and choose the files themselves.`);
	const head = new DataView((await readerFor(source)(file.offset, 30)).slice().buffer);
	if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) throw new Error(NOT_A_ZIP);
	const start = file.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
	const data = source.slice(start, start + file.packed);
	if (data.size !== file.packed) throw new Error(NOT_A_ZIP);
	if (file.method === 0) return data;
	if (file.method !== 8) throw new Error(`“${name}” is packed in a way that cannot be opened here. Unzip it first, and choose the files themselves.`);
	const reader = data.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
	const parts: Uint8Array<ArrayBuffer>[] = [];
	let size = 0;
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.length;
			if (size > file.size) throw new Error('grew');
			parts.push(value as Uint8Array<ArrayBuffer>);
		}
	} catch {
		await reader.cancel().catch(() => {});
		throw new Error(NOT_A_ZIP);
	}
	if (size !== file.size) throw new Error(NOT_A_ZIP);
	return new Blob(parts);
}
